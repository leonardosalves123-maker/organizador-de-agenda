// Fechamento de mês: helpers reutilizáveis pela página /fechamento e pela
// trava (lockUnfinishedMonths) aplicada nas ações de criar tarefa / gerar plano.
//
// Um "mês" é a chave "YYYY-MM". Uma atividade pertence ao mês da sua DATA EFETIVA
// (dayAssigned ?? deadline) — a mesma regra do calendário. O mês é considerado
// "fechado" quando existe um registro MonthClosure (userId, month).

import { prisma } from "./db";

export type MonthSummary = {
  month: string; // "YYYY-MM"
  total: number;
  concluidas: number;
  pendentes: number; // não concluídas (inclui atrasadas)
  atrasadas: number; // prazo vencido e não concluída
  closed: boolean;
  closedAt: Date | null;
};

export function monthKey(d: Date): string {
  // Usa partes UTC: deadline/dayAssigned são gravados à meia-noite UTC.
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Início (inclusivo) e fim (exclusivo) do mês "YYYY-MM" em UTC.
function monthRange(month: string): { start: Date; end: Date } | null {
  const m = month.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month0 = Number(m[2]) - 1;
  return {
    start: new Date(Date.UTC(year, month0, 1)),
    end: new Date(Date.UTC(year, month0 + 1, 1)),
  };
}

// Compara meses "YYYY-MM" lexicograficamente (formato ordenável).
export function prevMonthKey(month: string): string {
  const m = month.match(/^(\d{4})-(\d{2})$/);
  if (!m) return month;
  const year = Number(m[1]);
  const month0 = Number(m[2]) - 1;
  const d = new Date(Date.UTC(year, month0 - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Resumo de um mês para o usuário: total/concluídas/pendentes/atrasadas, por data
// efetiva (dayAssigned ?? deadline). "now" define o que está atrasado.
export async function getMonthSummary(
  userId: string,
  month: string,
  now: Date = new Date(),
): Promise<MonthSummary> {
  const range = monthRange(month);
  const empty: MonthSummary = {
    month,
    total: 0,
    concluidas: 0,
    pendentes: 0,
    atrasadas: 0,
    closed: false,
    closedAt: null,
  };
  if (!range) return empty;

  const [tasks, closure] = await Promise.all([
    prisma.task.findMany({
      where: {
        userId,
        OR: [
          { dayAssigned: { gte: range.start, lt: range.end } },
          { AND: [{ dayAssigned: null }, { deadline: { gte: range.start, lt: range.end } }] },
        ],
      },
      select: { status: true, deadline: true, dayAssigned: true },
    }),
    prisma.monthClosure.findUnique({ where: { userId_month: { userId, month } } }),
  ]);

  let concluidas = 0;
  let pendentes = 0;
  let atrasadas = 0;
  for (const t of tasks) {
    if (t.status === "CONCLUIDA") {
      concluidas++;
    } else {
      pendentes++;
      if (t.deadline && t.deadline.getTime() < now.getTime()) atrasadas++;
    }
  }
  return {
    month,
    total: tasks.length,
    concluidas,
    pendentes,
    atrasadas,
    closed: !!closure,
    closedAt: closure?.closedAt ?? null,
  };
}

export async function isMonthClosed(userId: string, month: string): Promise<boolean> {
  const c = await prisma.monthClosure.findUnique({ where: { userId_month: { userId, month } } });
  return !!c;
}

// Quando a trava está ligada e existe um mês ANTERIOR ao corrente que ainda não
// foi fechado E tem pendências, o usuário fica bloqueado de avançar. Retorna o
// mês bloqueante (string) ou null se pode avançar.
export async function blockingMonth(
  userId: string,
  now: Date = new Date(),
): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { lockUnfinishedMonths: true },
  });
  if (!user?.lockUnfinishedMonths) return null;

  const current = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  // Verifica o mês imediatamente anterior ao corrente (suficiente para o fluxo
  // mensal: fechou o anterior → libera o atual).
  const prev = prevMonthKey(current);
  const summary = await getMonthSummary(userId, prev, now);
  if (!summary.closed && summary.pendentes > 0) return prev;
  return null;
}

// Lança um erro quando o usuário está travado por um mês anterior em aberto.
// Usado em createTask/bulkCreateTasks/generatePlan.
export async function assertCanAdvance(userId: string, now: Date = new Date()): Promise<void> {
  const blocking = await blockingMonth(userId, now);
  if (blocking) {
    throw new Error(
      `Mês ${blocking} está em aberto com tarefas pendentes e a trava de fechamento está ativa. ` +
        `Conclua as tarefas e feche o mês em /fechamento antes de avançar.`,
    );
  }
}
