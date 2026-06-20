"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getActiveUser, getCurrentUser } from "@/lib/user";
import { getMonthSummary } from "@/lib/month-close";

export type CloseResult = { ok: boolean; message: string };

// Fecha um mês para o usuário ativo. Sem trava: fecha sempre (mesmo com
// pendências) — o resumo já alerta. Com trava (lockUnfinishedMonths): só fecha
// se não houver tarefas pendentes no mês.
export async function closeMonth(month: string): Promise<CloseResult> {
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, message: "Mês inválido." };
  const user = await getActiveUser();
  const me = await getCurrentUser();

  if (user.lockUnfinishedMonths) {
    const summary = await getMonthSummary(user.id, month);
    if (summary.pendentes > 0) {
      return {
        ok: false,
        message: `A trava de fechamento está ativa: conclua as ${summary.pendentes} tarefa(s) pendente(s) de ${month} antes de fechar.`,
      };
    }
  }

  await prisma.monthClosure.upsert({
    where: { userId_month: { userId: user.id, month } },
    create: { userId: user.id, month, closedBy: me.id },
    update: { closedBy: me.id, closedAt: new Date() },
  });
  revalidatePath("/fechamento");
  revalidatePath("/plano");
  revalidatePath("/tarefas");
  return { ok: true, message: `Mês ${month} fechado.` };
}

// Reabre um mês fechado (remove o registro de fechamento).
export async function reopenMonth(month: string): Promise<CloseResult> {
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, message: "Mês inválido." };
  const user = await getActiveUser();
  await prisma.monthClosure.deleteMany({ where: { userId: user.id, month } });
  revalidatePath("/fechamento");
  revalidatePath("/plano");
  revalidatePath("/tarefas");
  return { ok: true, message: `Mês ${month} reaberto.` };
}
