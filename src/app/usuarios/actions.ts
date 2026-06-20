"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { getCurrentUser, isUserAdmin, ACTING_COOKIE } from "@/lib/user";

async function requireAdmin() {
  const me = await getCurrentUser();
  if (!isUserAdmin(me)) throw new Error("Acesso restrito ao administrador.");
  return me;
}

// Isolamento: confirma que o usuário-alvo pertence ao MESMO escritório do admin.
async function assertSameOrgUser(userId: string, orgId: string | null): Promise<boolean> {
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { orgId: true } });
  return !!target && target.orgId === orgId;
}
async function assertSameOrgTeam(teamId: string, orgId: string | null): Promise<boolean> {
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { orgId: true } });
  return !!team && team.orgId === orgId;
}

export type AdminFormState = { ok: boolean; message: string } | null;

const createSchema = z.object({
  name: z.string().min(2, "Nome muito curto").max(100),
  email: z.string().email("E-mail inválido"),
  password: z.string().min(6, "Senha deve ter no mínimo 6 caracteres").max(72),
  isAdmin: z.boolean(),
});

export async function adminCreateUser(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const me = await requireAdmin();
  const parsed = createSchema.safeParse({
    name: String(formData.get("name") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    password: String(formData.get("password") ?? ""),
    isAdmin: formData.get("isAdmin") === "on",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) return { ok: false, message: "Já existe um usuário com esse e-mail." };

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  // Novo usuário entra no MESMO escritório do admin que o criou.
  await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      isAdmin: parsed.data.isAdmin,
      orgId: me.orgId,
    },
  });
  revalidatePath("/usuarios");
  return { ok: true, message: `Usuário "${parsed.data.name}" criado.` };
}

export async function adminResetPassword(id: string, formData: FormData): Promise<AdminFormState> {
  const me = await requireAdmin();
  if (!(await assertSameOrgUser(id, me.orgId))) return { ok: false, message: "Usuário fora do seu escritório." };
  const password = String(formData.get("password") ?? "");
  if (password.length < 6) return { ok: false, message: "Senha deve ter no mínimo 6 caracteres." };
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.update({ where: { id }, data: { passwordHash } });
  revalidatePath("/usuarios");
  return { ok: true, message: "Senha redefinida." };
}

export async function adminDeleteUser(id: string) {
  const me = await requireAdmin();
  if (id === me.id) return; // não exclui a si mesmo
  if (!(await assertSameOrgUser(id, me.orgId))) return; // só do próprio escritório
  await prisma.user.delete({ where: { id } });
  revalidatePath("/usuarios");
}

export async function adminToggleAdmin(id: string, makeAdmin: boolean) {
  const me = await requireAdmin();
  if (id === me.id) return; // não altera o próprio status aqui
  if (!(await assertSameOrgUser(id, me.orgId))) return;
  await prisma.user.update({ where: { id }, data: { isAdmin: makeAdmin } });
  revalidatePath("/usuarios");
}

// Liga/desliga a trava de fechamento de mês de UM usuário (só admin). Quando
// ligada, o usuário não pode avançar (criar tarefas / gerar plano em mês novo)
// com um mês anterior em aberto e com pendências.
export async function adminSetMonthLock(userId: string, locked: boolean) {
  const me = await requireAdmin();
  if (!(await assertSameOrgUser(userId, me.orgId))) return;
  await prisma.user.update({ where: { id: userId }, data: { lockUnfinishedMonths: locked } });
  revalidatePath("/usuarios");
}

// Concede/revoga a permissão de VER os relatórios comparativos de produção do
// setor (dashboard) a UM usuário do escritório — sem torná-lo administrador.
export async function adminSetReportAccess(userId: string, canView: boolean) {
  const me = await requireAdmin();
  if (!(await assertSameOrgUser(userId, me.orgId))) return;
  await prisma.user.update({ where: { id: userId }, data: { canViewReports: canView } });
  revalidatePath("/usuarios");
}

// Aplica a trava de fechamento a todos os usuários DO ESCRITÓRIO (em lote).
export async function adminSetMonthLockAll(locked: boolean) {
  const me = await requireAdmin();
  await prisma.user.updateMany({ where: { orgId: me.orgId }, data: { lockUnfinishedMonths: locked } });
  revalidatePath("/usuarios");
}

// ---------------------------------------------------------------------------
// Equipes (grupos de colaboradores) — geridas pelo administrador.
// ---------------------------------------------------------------------------

export async function adminCreateTeam(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const me = await requireAdmin();
  const name = String(formData.get("teamName") ?? "").trim();
  if (name.length < 2) return { ok: false, message: "Nome da equipe muito curto." };
  if (name.length > 60) return { ok: false, message: "Nome da equipe muito longo." };
  // Unicidade do nome por ESCRITÓRIO (validada na aplicação).
  const existing = await prisma.team.findFirst({ where: { orgId: me.orgId, name } });
  if (existing) return { ok: false, message: "Já existe uma equipe com esse nome." };
  await prisma.team.create({ data: { name, orgId: me.orgId } });
  revalidatePath("/usuarios");
  revalidatePath("/dashboard");
  return { ok: true, message: `Equipe "${name}" criada.` };
}

export async function adminRenameTeam(id: string, name: string) {
  const me = await requireAdmin();
  if (!(await assertSameOrgTeam(id, me.orgId))) return;
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) return;
  await prisma.team.update({ where: { id }, data: { name: trimmed } });
  revalidatePath("/usuarios");
  revalidatePath("/dashboard");
}

export async function adminDeleteTeam(id: string) {
  const me = await requireAdmin();
  if (!(await assertSameOrgTeam(id, me.orgId))) return;
  // onDelete: SetNull em User.teamId solta os membros automaticamente.
  await prisma.team.delete({ where: { id } });
  revalidatePath("/usuarios");
  revalidatePath("/dashboard");
}

// Atribui (ou remove, com teamId vazio) um usuário a uma equipe (ambos do mesmo escritório).
export async function adminSetUserTeam(userId: string, teamId: string | null) {
  const me = await requireAdmin();
  if (!(await assertSameOrgUser(userId, me.orgId))) return;
  if (teamId && !(await assertSameOrgTeam(teamId, me.orgId))) return;
  await prisma.user.update({ where: { id: userId }, data: { teamId: teamId || null } });
  revalidatePath("/usuarios");
  revalidatePath("/dashboard");
}

// "Ver como" — define/limpa o usuário cuja agenda o admin está visualizando
// (somente alguém do MESMO escritório).
export async function setActingAs(userId: string) {
  const me = await requireAdmin();
  if (!(await assertSameOrgUser(userId, me.orgId))) return;
  cookies().set(ACTING_COOKIE, userId, { path: "/", httpOnly: true, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function clearActingAs() {
  await getCurrentUser();
  cookies().delete(ACTING_COOKIE);
  revalidatePath("/", "layout");
}
