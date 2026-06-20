import { cookies } from "next/headers";
import { prisma } from "./db";
import { auth } from "./auth";

// Bootstrap de admin por e-mail (env), além do campo isAdmin no banco.
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

// Super-admin (dono do app): visão global de TODOS os escritórios. Definido por
// e-mail (env SUPERADMIN_EMAILS). É um papel ADICIONAL — o super-admin continua
// usando normalmente a própria agenda e administrando o próprio escritório.
const SUPERADMIN_EMAILS = (process.env.SUPERADMIN_EMAILS ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

export const ACTING_COOKIE = "actingAs";

export function isUserAdmin(user: { email: string; isAdmin: boolean }): boolean {
  return user.isAdmin || ADMIN_EMAILS.includes(user.email.toLowerCase());
}

export function isSuperAdmin(user: { email: string }): boolean {
  return SUPERADMIN_EMAILS.includes(user.email.toLowerCase());
}

export async function getCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Não autenticado. Faça login em /login.");
  }
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user) {
    throw new Error("Usuário da sessão não existe mais no banco.");
  }
  return user;
}

// Usuário cujos DADOS devem ser exibidos/editados. Se o admin estiver "vendo como"
// outro usuário (cookie actingAs), retorna esse usuário; senão, o próprio.
export async function getActiveUser() {
  const me = await getCurrentUser();
  if (!isUserAdmin(me)) return me;
  const actingAs = cookies().get(ACTING_COOKIE)?.value;
  if (!actingAs || actingAs === me.id) return me;
  const target = await prisma.user.findUnique({ where: { id: actingAs } });
  // Isolamento: só pode "ver como" alguém do MESMO escritório.
  if (!target || target.orgId !== me.orgId) return me;
  return target;
}

// Estado de impersonação para o cabeçalho/navegação.
export async function getImpersonation() {
  const me = await getCurrentUser();
  const admin = isUserAdmin(me);
  if (!admin) return { real: me, active: me, isImpersonating: false, isAdmin: false };
  const actingAs = cookies().get(ACTING_COOKIE)?.value;
  if (!actingAs || actingAs === me.id) {
    return { real: me, active: me, isImpersonating: false, isAdmin: true };
  }
  const target = await prisma.user.findUnique({ where: { id: actingAs } });
  // Isolamento: ignora impersonação fora do escritório.
  if (!target || target.orgId !== me.orgId) {
    return { real: me, active: me, isImpersonating: false, isAdmin: true };
  }
  return { real: me, active: target, isImpersonating: true, isAdmin: true };
}
