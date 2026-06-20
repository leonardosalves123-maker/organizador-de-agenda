"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentUser, isSuperAdmin } from "@/lib/user";

// Todas as ações desta área exigem o SUPER-ADMIN (dono do app). É um papel à parte
// da administração de cada escritório.
async function requireSuperAdmin() {
  const me = await getCurrentUser();
  if (!isSuperAdmin(me)) throw new Error("Acesso restrito ao super-administrador.");
  return me;
}

// Suspende/reativa um escritório. Suspenso = ninguém daquele escritório consegue
// logar (exceto o super-admin). Base para controle de acesso/cobrança no futuro.
export async function setOrgActive(orgId: string, active: boolean) {
  await requireSuperAdmin();
  await prisma.organization.update({ where: { id: orgId }, data: { active } });
  revalidatePath("/escritorios");
}

export async function renameOrg(orgId: string, name: string) {
  await requireSuperAdmin();
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 120) return;
  await prisma.organization.update({ where: { id: orgId }, data: { name: trimmed } });
  revalidatePath("/escritorios");
}

// EXCLUI um escritório e TODOS os seus dados (usuários, tarefas, equipes, espécies)
// via cascata. Ação destrutiva e irreversível. Trava: confirma o nome digitado no
// cliente; aqui ainda exigimos `confirmName` igual ao nome do escritório. NÃO permite
// excluir o próprio escritório do super-admin (evita auto-exclusão e perda de acesso).
export async function deleteOrg(
  orgId: string,
  confirmName: string,
): Promise<{ ok: boolean; message?: string }> {
  const me = await requireSuperAdmin();
  if (me.orgId === orgId) {
    return { ok: false, message: "Você não pode excluir o seu próprio escritório." };
  }
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } });
  if (!org) return { ok: false, message: "Escritório não encontrado." };
  if ((confirmName ?? "").trim() !== org.name.trim()) {
    return { ok: false, message: "Confirmação inválida: o nome digitado não confere." };
  }
  await prisma.organization.delete({ where: { id: orgId } });
  revalidatePath("/escritorios");
  return { ok: true };
}
