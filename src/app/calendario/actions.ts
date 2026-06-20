"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { moveTaskToDay } from "@/app/plano/actions";

// Move uma tarefa para outro dia no calendário (arraste). Reaproveita o
// reposicionamento de MÍNIMA ALTERAÇÃO do plano: ancora a tarefa ao novo dia e
// recalcula em modo incremental — só ela se move, o restante fica parado.
export async function moveTaskToDate(taskId: string, dateISO: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return;
  await moveTaskToDay(taskId, dateISO, "", 0);
  revalidatePath("/calendario");
  revalidatePath("/plano");
  revalidatePath("/tarefas");
  revalidatePath("/dashboard");
}

// Define/limpa o horário de uma audiência ou evento na agenda. Ao definir,
// crava o horário (fixedSlot) e ancora ao dia informado; ao limpar, libera.
export async function setTaskTime(
  taskId: string,
  startTime: string | null,
  dateISO: string,
): Promise<void> {
  const user = await getActiveUser();
  const hasTime = !!startTime && /^\d{2}:\d{2}$/.test(startTime);
  if (hasTime) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateISO) ? new Date(dateISO + "T00:00:00") : undefined;
    await prisma.task.updateMany({
      where: { id: taskId, userId: user.id },
      data: { startTime, fixedSlot: true, ...(date ? { dayAssigned: date } : {}) },
    });
  } else {
    await prisma.task.updateMany({
      where: { id: taskId, userId: user.id },
      data: { startTime: null, fixedSlot: false },
    });
  }
  revalidatePath("/calendario");
  revalidatePath("/plano");
  revalidatePath("/tarefas");
}
