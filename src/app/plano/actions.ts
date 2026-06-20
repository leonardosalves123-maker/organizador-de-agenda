"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import {
  scheduleTasks,
  type DayDiagnostic,
  type DayOverride,
  type Unscheduled,
} from "@/lib/scheduler";
import { holidaysMap } from "@/lib/holidays";
import { buildPreviewDiagnostics } from "@/lib/plan-preview";
import { assertCanAdvance } from "@/lib/month-close";
import { nowInZone } from "@/lib/tz";
import { parseForbidden, type TaskCategory } from "@/lib/types";

export type GenerateResult =
  | {
      ok: true;
      assigned: number;
      unscheduled: Unscheduled[];
      diagnostics: DayDiagnostic[];
    }
  | { ok: false; message: string };

function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Os prazos são gravados como meia-noite UTC ("2026-06-08T00:00:00Z"), mas o
// motor monta a grade de dias e o "hoje" em horário LOCAL do servidor. Em fusos
// negativos (ex.: UTC−3) a meia-noite UTC cai no dia ANTERIOR em horário local,
// deslocando o prazo um dia e fazendo a tarefa ser jogada para o último dia útil
// anterior (dias pretéritos). Para eliminar essa ambiguidade, convertemos o prazo
// para uma data cujo DIA-CALENDÁRIO local é o mesmo dia-calendário UTC do prazo —
// assim a comparação prazo × grade × hoje fica consistente em qualquer fuso.
function deadlineToLocalDay(d: Date | null): Date | null {
  if (!d) return null;
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

// Núcleo reutilizável: roda o motor e persiste as alocações para um usuário.
async function regeneratePlan(
  userId: string,
  startDateISO: string,
  numDays: number,
  incremental = false,
): Promise<GenerateResult> {
  const config = await prisma.userConfig.findUnique({
    where: { userId },
    include: { breaks: true, weekdayRules: true },
  });
  if (!config) {
    return {
      ok: false,
      message: "Configure os parâmetros pessoais em /configuracoes antes de gerar o plano.",
    };
  }

  const [tasks, dayConfigs, dayBlocks] = await Promise.all([
    prisma.task.findMany({
      where: { userId, status: { in: ["PENDENTE", "EM_ANDAMENTO"] } },
      include: {
        taskType: { select: { isAnalysis: true } },
        segments: { select: { date: true, startTime: true, minutes: true } },
      },
    }),
    prisma.dayConfig.findMany({ where: { userId } }),
    prisma.dayBlock.findMany({ where: { userId } }),
  ]);

  const startDate = new Date(startDateISO + "T00:00:00");
  // "Agora" no fuso do usuário: define hoje e a partir de que horário ainda dá
  // para distribuir tarefas no dia corrente (o servidor roda em UTC).
  const now = nowInZone(config.timezone);

  // Estende o horizonte para cobrir o PRAZO mais distante das pendentes — assim
  // todo compromisso tem seu dia de prazo na grade e o motor consegue alocá-lo
  // (regra de ouro: nada fica "sem alocação"). Cap defensivo de 400 dias.
  const startMid = new Date(startDate);
  startMid.setHours(0, 0, 0, 0);
  let maxDeadlineDays = 0;
  for (const t of tasks) {
    const dl = deadlineToLocalDay(t.deadline);
    if (!dl) continue;
    const diff = Math.ceil((dl.getTime() - startMid.getTime()) / 86400000) + 2;
    if (diff > maxDeadlineDays) maxDeadlineDays = diff;
  }
  const effNumDays = Math.max(1, Math.min(400, Math.max(numDays, maxDeadlineDays)));

  // Feriados nacionais (bloqueio automático) para os anos do horizonte.
  const years = new Set<number>();
  for (let i = 0; i < effNumDays; i++) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    years.add(d.getFullYear());
  }
  const holidays = holidaysMap([...years]);
  const holidayOverrides: DayOverride[] = [...holidays.keys()].map((dateISO) => ({
    dateISO,
    available: false,
    customStart: null,
    customEnd: null,
  }));

  // Reservas explícitas do usuário sobrepõem os feriados (vêm depois).
  const userOverrides: DayOverride[] = dayConfigs.map((d) => ({
    dateISO: isoLocal(d.date),
    available: d.available,
    customStart: d.customStart,
    customEnd: d.customEnd,
  }));
  const dayOverrides: DayOverride[] = [...holidayOverrides, ...userOverrides];
  const result = scheduleTasks({
    config: {
      workStart: config.workStart,
      workEnd: config.workEnd,
      lunchStart: config.lunchStart,
      lunchEnd: config.lunchEnd,
      bufferMinutes: config.bufferMinutes,
      breaks: config.breaks.map((b) => ({
        startTime: b.startTime,
        durationMinutes: b.durationMinutes,
      })),
      weekdayRules: config.weekdayRules.map((r) => ({
        weekday: r.weekday,
        enabled: r.enabled,
        customStart: r.customStart,
        customEnd: r.customEnd,
        forbiddenCategories: parseForbidden(r.forbiddenCategories),
      })),
    },
    tasks: tasks.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category as TaskCategory,
      estimatedMinutes: t.estimatedMinutes,
      deadline: deadlineToLocalDay(t.deadline),
      fixedSlot: t.fixedSlot,
      fixedDay: t.fixedDay,
      // Normaliza o dia ancorado para o mesmo dia-calendário (idem ao prazo):
      // tarefas ancoradas (audiência/"manter no dia") gravam dayAssigned como
      // meia-noite UTC; sem isso, em fusos negativos elas cairiam um dia antes.
      // Para tarefas flexíveis (dayAssigned já é meia-noite local) é no-op.
      dayAssigned: deadlineToLocalDay(t.dayAssigned),
      startTime: t.startTime,
      isAnalysis: t.taskType?.isAnalysis ?? false,
      segments: t.segments.map((s) => ({
        dateISO: isoLocal(s.date),
        startTime: s.startTime,
        minutes: s.minutes,
      })),
    })),
    startDate,
    numDays: effNumDays,
    dayOverrides,
    dayBlocks: dayBlocks.map((b) => ({
      dateISO: isoLocal(b.date),
      startTime: b.startTime,
      durationMinutes: b.durationMinutes,
    })),
    incremental,
    today: now.today,
    nowMinutes: now.minutes,
  });

  // Agrupa os segmentos (alocações) por tarefa.
  const byTask = new Map<string, typeof result.assignments>();
  for (const a of result.assignments) {
    const arr = byTask.get(a.taskId) ?? [];
    arr.push(a);
    byTask.set(a.taskId, arr);
  }

  // No modo normal, limpa as atribuições das não-fixas e TODOS os segmentos
  // (recria do zero). No incremental, mantém o plano atual.
  if (!incremental) {
    await prisma.task.updateMany({
      where: {
        userId,
        fixedSlot: false,
        fixedDay: false,
        status: { in: ["PENDENTE", "EM_ANDAMENTO"] },
      },
      data: { dayAssigned: null, startTime: null },
    });
    await prisma.taskSegment.deleteMany({ where: { task: { userId } } });
  }

  const origById = new Map(tasks.map((t) => [t.id, t]));
  for (const [taskId, segs] of byTask) {
    // No incremental, preserva as tarefas que JÁ têm segmentos persistidos (não
    // mexe na alocação delas). Tarefas sem segmentos — novas, ou que acabaram de
    // ser "soltas" para reposicionamento de mínima alteração — são recalculadas.
    if (incremental && (origById.get(taskId)?.segments?.length ?? 0) > 0) continue;
    if (incremental) await prisma.taskSegment.deleteMany({ where: { taskId } });
    segs.sort((x, y) => x.date.getTime() - y.date.getTime() || x.startTime.localeCompare(y.startTime));
    const parts = segs.length;
    await prisma.taskSegment.createMany({
      data: segs.map((s, i) => ({
        taskId,
        date: s.date,
        startTime: s.startTime,
        minutes: s.minutes,
        part: i + 1,
        parts,
      })),
    });
    // dayAssigned/startTime = 1º segmento (compat. com /tarefas, /calendário, dedup).
    await prisma.task.update({
      where: { id: taskId },
      data: { dayAssigned: segs[0].date, startTime: segs[0].startTime },
    });
  }

  revalidatePath("/plano");
  revalidatePath("/tarefas");

  return {
    ok: true,
    assigned: result.assignments.length,
    unscheduled: result.unscheduled,
    diagnostics: result.diagnostics,
  };
}

export async function generatePlan(startDateISO: string, numDays: number): Promise<GenerateResult> {
  const user = await getActiveUser();
  try {
    await assertCanAdvance(user.id);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Avanço bloqueado pela trava de mês." };
  }
  return regeneratePlan(user.id, startDateISO, numDays);
}

// Recalcula o plano cobrindo o mês corrente + o seguinte. Por padrão roda em
// modo INCREMENTAL: congela tudo o que já está alocado e só posiciona o que
// ainda não tem dia/segmentos — ou seja, mínima alteração na agenda. Usado
// quando o usuário ajusta UMA tarefa (arraste/edição) e quer que o resto fique
// o mais parado possível. Deriva o usuário da sessão (não recebe id).
async function regenerateMonthFor(userId: string, incremental = true): Promise<void> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const startISO = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}-01`;
  await regeneratePlan(userId, startISO, 62, incremental);
}

export async function regenerateForMonth(): Promise<void> {
  const user = await getActiveUser();
  await regenerateMonthFor(user.id, true);
}

// Reposiciona UMA tarefa com mínima alteração: solta a tarefa (limpa seus
// segmentos e horário), opcionalmente ancora-a a um novo dia, e recalcula em
// modo incremental — todo o resto do plano permanece onde está. Se a tarefa
// couber no novo dia/horizonte sem conflito, nada mais muda.
async function reanchorTaskMinimal(
  userId: string,
  taskId: string,
  opts: { dayISO?: string | null; fixedDay?: boolean },
): Promise<void> {
  // Limpa os segmentos atuais da tarefa para o motor reposicioná-la do zero.
  await prisma.taskSegment.deleteMany({ where: { taskId, task: { userId } } });
  // Ao mover de dia, limpamos o horário; logo o "horário cravado" (fixedSlot) não
  // faz mais sentido — a tarefa passa a ser "manter no dia" (horário flexível).
  // Sem isso, uma tarefa fixedSlot sem horário some do plano (não casa no motor).
  const data: { dayAssigned?: Date | null; startTime: null; fixedSlot: boolean; fixedDay?: boolean } = {
    startTime: null,
    fixedSlot: false,
  };
  if (opts.dayISO !== undefined) {
    data.dayAssigned = opts.dayISO ? new Date(opts.dayISO + "T00:00:00") : null;
  }
  if (opts.fixedDay !== undefined) data.fixedDay = opts.fixedDay;
  await prisma.task.updateMany({ where: { id: taskId, userId }, data });
  await regenerateMonthFor(userId, true);
}

// Encaixa apenas as tarefas ainda sem dia nos horários livres, mantendo o
// restante do plano (incl. dias liberados/antecipados) exatamente como está.
export async function generatePlanIncremental(
  startDateISO: string,
  numDays: number,
): Promise<GenerateResult> {
  const user = await getActiveUser();
  return regeneratePlan(user.id, startDateISO, numDays, true);
}

// Marca um dia como NÃO ÚTIL / reservado o dia inteiro (a partir da aba Tarefas,
// sem precisar abrir o Plano). reducesHours=true → desconta das horas líquidas do
// mês (feriado municipal, ponto facultativo, recesso). reducesHours=false →
// folga/compromisso de dia inteiro compensado (não desconta). Em ambos, o dia fica
// bloqueado para distribuição de tarefas; recalcula o plano do mês.
export async function markNonWorkingDay(
  dateISO: string,
  reducesHours: boolean,
  reason: string,
): Promise<{ ok: boolean; message?: string }> {
  const user = await getActiveUser();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return { ok: false, message: "Data inválida." };
  const date = new Date(dateISO + "T00:00:00");
  await prisma.dayConfig.upsert({
    where: { userId_date: { userId: user.id, date } },
    create: { userId: user.id, date, available: false, reducesHours, notes: reason || null },
    update: { available: false, reducesHours, notes: reason || null },
  });
  await regenerateMonthFor(user.id, true);
  revalidatePath("/tarefas");
  revalidatePath("/plano");
  return { ok: true };
}

// Remove a marcação de dia não útil / reserva de dia inteiro e recalcula o plano.
export async function unmarkNonWorkingDay(dateISO: string): Promise<{ ok: boolean }> {
  const user = await getActiveUser();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return { ok: false };
  const date = new Date(dateISO + "T00:00:00");
  await prisma.dayConfig.deleteMany({ where: { userId: user.id, date } });
  await regenerateMonthFor(user.id, true);
  revalidatePath("/tarefas");
  revalidatePath("/plano");
  return { ok: true };
}

// Reserva um dia inteiro (indisponível) e recalcula o plano no mesmo horizonte.
export async function reserveDay(
  dateISO: string,
  reason: string,
  startDateISO: string,
  numDays: number,
): Promise<GenerateResult> {
  const user = await getActiveUser();
  const date = new Date(dateISO + "T00:00:00");
  await prisma.dayConfig.upsert({
    where: { userId_date: { userId: user.id, date } },
    create: { userId: user.id, date, available: false, notes: reason || null },
    update: { available: false, notes: reason || null },
  });
  return regeneratePlan(user.id, startDateISO, numDays);
}

// Libera um dia reservado e recalcula o plano.
export async function unreserveDay(
  dateISO: string,
  startDateISO: string,
  numDays: number,
): Promise<GenerateResult> {
  const user = await getActiveUser();
  const date = new Date(dateISO + "T00:00:00");
  await prisma.dayConfig.deleteMany({ where: { userId: user.id, date } });
  return regeneratePlan(user.id, startDateISO, numDays);
}

// Reserva uma FAIXA DE HORÁRIO de um dia (ex.: 14:00 por 120min). O resto do
// dia continua disponível — o motor só recorta esse intervalo.
export async function reserveHours(
  dateISO: string,
  startTime: string,
  durationMinutes: number,
  reason: string,
  startDateISO: string,
  numDays: number,
): Promise<GenerateResult> {
  const user = await getActiveUser();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !/^\d{2}:\d{2}$/.test(startTime)) {
    return { ok: false, message: "Data ou horário inválido." };
  }
  const dur = Math.round(durationMinutes);
  if (!Number.isFinite(dur) || dur < 5 || dur > 24 * 60) {
    return { ok: false, message: "Duração inválida (entre 5 min e 24h)." };
  }
  await prisma.dayBlock.create({
    data: {
      userId: user.id,
      date: new Date(dateISO + "T00:00:00"),
      startTime,
      durationMinutes: dur,
      notes: reason || null,
    },
  });
  return regeneratePlan(user.id, startDateISO, numDays);
}

// Reserva uma FAIXA DE HORÁRIO em LOTE: o mesmo horário (ex.: 14:00 por 60min)
// em vários dias de um intervalo, opcionalmente só em certos dias da semana
// (weekdays: 0=domingo … 6=sábado; vazio = todos os dias). Ideal para
// compromissos recorrentes (reunião semanal etc.) sem cadastrar um a um.
export async function reserveHoursRange(
  fromISO: string,
  toISO: string,
  weekdays: number[],
  startTime: string,
  durationMinutes: number,
  reason: string,
  startDateISO: string,
  numDays: number,
): Promise<GenerateResult> {
  const user = await getActiveUser();
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(fromISO) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(toISO) ||
    !/^\d{2}:\d{2}$/.test(startTime)
  ) {
    return { ok: false, message: "Datas ou horário inválido." };
  }
  const dur = Math.round(durationMinutes);
  if (!Number.isFinite(dur) || dur < 5 || dur > 24 * 60) {
    return { ok: false, message: "Duração inválida (entre 5 min e 24h)." };
  }
  const start = new Date(fromISO + "T00:00:00");
  const end = new Date(toISO + "T00:00:00");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return { ok: false, message: "Intervalo de datas inválido." };
  }
  const wd = new Set(weekdays.filter((d) => d >= 0 && d <= 6));
  const rows: { userId: string; date: Date; startTime: string; durationMinutes: number; notes: string | null }[] = [];
  let guard = 0;
  for (let d = new Date(start); d <= end && guard < 366; d.setDate(d.getDate() + 1)) {
    guard++;
    if (wd.size > 0 && !wd.has(d.getDay())) continue;
    rows.push({ userId: user.id, date: new Date(d), startTime, durationMinutes: dur, notes: reason || null });
  }
  if (!rows.length) {
    return { ok: false, message: "Nenhum dia no intervalo corresponde aos dias da semana escolhidos." };
  }
  await prisma.dayBlock.createMany({ data: rows });
  return regeneratePlan(user.id, startDateISO, numDays);
}

// Remove uma faixa de horário reservada e recalcula.
export async function unreserveHours(
  blockId: string,
  startDateISO: string,
  numDays: number,
): Promise<GenerateResult> {
  const user = await getActiveUser();
  await prisma.dayBlock.deleteMany({ where: { id: blockId, userId: user.id } });
  return regeneratePlan(user.id, startDateISO, numDays);
}

// Reserva um intervalo de dias (em lote) e recalcula.
export async function reserveDaysRange(
  fromISO: string,
  toISO: string,
  reason: string,
  startDateISO: string,
  numDays: number,
): Promise<GenerateResult> {
  const user = await getActiveUser();
  const start = new Date(fromISO + "T00:00:00");
  const end = new Date(toISO + "T00:00:00");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return { ok: false, message: "Intervalo de datas inválido." };
  }
  const dates: Date[] = [];
  for (let d = new Date(start); d <= end && dates.length < 366; d.setDate(d.getDate() + 1)) {
    dates.push(new Date(d));
  }
  for (const date of dates) {
    await prisma.dayConfig.upsert({
      where: { userId_date: { userId: user.id, date } },
      create: { userId: user.id, date, available: false, notes: reason || null },
      update: { available: false, notes: reason || null },
    });
  }
  return regeneratePlan(user.id, startDateISO, numDays);
}

// Marca um dia como trabalhável mesmo sem expediente (feriado, fim de semana ou
// dia desabilitado por regra). Grava o horário de trabalho do usuário no override
// para que o motor o habilite (override.customStart/End forçam enabled=true).
export async function setDayWorkable(
  dateISO: string,
  startDateISO: string,
  numDays: number,
): Promise<GenerateResult> {
  const user = await getActiveUser();
  const config = await prisma.userConfig.findUnique({
    where: { userId: user.id },
    select: { workStart: true, workEnd: true },
  });
  const date = new Date(dateISO + "T00:00:00");
  const data = {
    available: true,
    customStart: config?.workStart ?? "08:00",
    customEnd: config?.workEnd ?? "18:00",
    notes: "Trabalhar neste dia",
  };
  await prisma.dayConfig.upsert({
    where: { userId_date: { userId: user.id, date } },
    create: { userId: user.id, date, ...data },
    update: data,
  });
  return regeneratePlan(user.id, startDateISO, numDays);
}

// Arrasta uma tarefa para outro dia: ancora-a ao novo dia (fixedDay) e recalcula
// em modo INCREMENTAL — só esta tarefa se move; o restante do plano fica parado.
export async function moveTaskToDay(
  taskId: string,
  dateISO: string,
  _startDateISO: string,
  _numDays: number,
): Promise<{ ok: boolean }> {
  const user = await getActiveUser();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return { ok: false };
  await reanchorTaskMinimal(user.id, taskId, { dayISO: dateISO, fixedDay: true });
  revalidatePath("/plano");
  revalidatePath("/calendario");
  revalidatePath("/tarefas");
  return { ok: true };
}

// Reorganiza o plano após editar uma tarefa (duração, prazo ou horário). Mínima
// alteração: recoloca SÓ esta tarefa (com a nova duração / no novo prazo) e
// mantém o resto do plano parado se ainda couber. As flags indicam o que mudou
// para decidir se a tarefa precisa ser solta e reposicionada.
export async function reorganizeAfterEdit(
  taskId: string,
  opts: { estimateChanged?: boolean; deadlineChanged?: boolean } = {},
): Promise<void> {
  const user = await getActiveUser();
  const t = await prisma.task.findFirst({
    where: { id: taskId, userId: user.id },
    select: { fixedDay: true, fixedSlot: true, deadline: true, dayAssigned: true, startTime: true },
  });
  if (!t) return;

  // Horário cravado (audiência/sustentação): mantém o horário. Limpa os segmentos
  // para a NOVA duração valer e, se o prazo mudou, move para o dia do novo prazo.
  // (Não usa reanchorTaskMinimal, que apagaria o horário e o fixedSlot.)
  if (t.fixedSlot) {
    await prisma.taskSegment.deleteMany({ where: { taskId, task: { userId: user.id } } });
    if (opts.deadlineChanged && t.deadline) {
      const d = t.deadline;
      const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      await prisma.task.updateMany({ where: { id: taskId, userId: user.id }, data: { dayAssigned: day } });
    }
    await regenerateMonthFor(user.id, true);
    return;
  }

  // "Manter no dia": a data de cumprimento é o prazo → re-ancora a tarefa nele
  // (recolocando com a nova duração). O prazo é meia-noite UTC; extrai em UTC.
  if (t.fixedDay && t.deadline) {
    const d = t.deadline;
    const dayISO = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    await reanchorTaskMinimal(user.id, taskId, { dayISO, fixedDay: true });
    return;
  }

  // Tarefa flexível: se a duração ou o prazo mudaram (ou o dia atual viola o novo
  // prazo), solta para reposicionar com a nova duração respeitando o prazo.
  if (
    opts.estimateChanged ||
    opts.deadlineChanged ||
    (t.deadline && t.dayAssigned && t.dayAssigned.getTime() > t.deadline.getTime())
  ) {
    await reanchorTaskMinimal(user.id, taskId, { dayISO: null });
    return;
  }
  // Nada a re-ancorar: apenas encaixa pendentes sem dia, sem mexer no resto.
  await regenerateMonthFor(user.id, true);
}

export async function clearPlan() {
  const user = await getActiveUser();
  // Solta apenas as tarefas FLEXÍVEIS. As ancoradas — horário cravado (fixedSlot)
  // e "manter no dia" (fixedDay) — têm dia próprio (o do prazo), não um dia que o
  // plano escolheu; limpar o dayAssigned de uma fixedDay a deixaria órfã (fixedDay
  // + sem dia), estado em que o motor não a reinsere no plano. Por isso preserva
  // ambas, igual ao recálculo não-incremental.
  await prisma.task.updateMany({
    where: { userId: user.id, fixedSlot: false, fixedDay: false },
    data: { dayAssigned: null, startTime: null },
  });
  await prisma.taskSegment.deleteMany({
    where: { task: { userId: user.id, fixedSlot: false, fixedDay: false } },
  });
  revalidatePath("/plano");
  revalidatePath("/tarefas");
}

export async function togglePin(taskId: string, pinned: boolean) {
  const user = await getActiveUser();
  await prisma.task.updateMany({
    where: { id: taskId, userId: user.id },
    data: { fixedSlot: pinned },
  });
  revalidatePath("/plano");
}

export type CapacityUntilResult =
  | {
      ok: true;
      fromISO: string;
      untilISO: string;
      workDays: number;
      capacityMinutes: number; // capacidade líquida total no período
      committedMinutes: number; // já planejado (segmentos não concluídos)
      freeMinutes: number; // capacidade − planejado (pode ser negativo)
      demandMinutes: number; // tarefas ativas com prazo até a data (não concluídas)
      pendingUnplannedMinutes: number; // dessas, o que ainda não tem dia/plano
    }
  | { ok: false; message: string };

// Quantas horas há DISPONÍVEIS (livres) e quanta DEMANDA existe de hoje até uma
// data escolhida. Base do indicador "consigo cumprir a agenda até lá?".
export async function capacityUntil(untilISO: string): Promise<CapacityUntilResult> {
  const user = await getActiveUser();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(untilISO)) {
    return { ok: false, message: "Data inválida." };
  }
  const config = await prisma.userConfig.findUnique({
    where: { userId: user.id },
    include: { breaks: true, weekdayRules: true },
  });
  if (!config) return { ok: false, message: "Sem configuração de parâmetros pessoais." };

  const now = nowInZone(config.timezone);
  const startDate = now.today; // hoje (fuso do usuário), à meia-noite local
  const until = new Date(untilISO + "T00:00:00");
  if (until < startDate) {
    return { ok: false, message: "Escolha uma data a partir de hoje." };
  }
  const numDays = Math.min(
    400,
    Math.round((until.getTime() - startDate.getTime()) / 86400000) + 1, // inclusivo
  );
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + numDays);

  const [dayConfigs, dayBlocks, segments, demandTasks] = await Promise.all([
    prisma.dayConfig.findMany({ where: { userId: user.id } }),
    prisma.dayBlock.findMany({ where: { userId: user.id } }),
    prisma.taskSegment.findMany({
      where: {
        task: { userId: user.id, status: { in: ["PENDENTE", "EM_ANDAMENTO"] } },
        date: { gte: startDate, lt: endDate },
      },
      select: { date: true, minutes: true },
    }),
    prisma.task.findMany({
      where: {
        userId: user.id,
        status: { in: ["PENDENTE", "EM_ANDAMENTO"] },
        deadline: { gte: startDate, lt: endDate },
      },
      select: { estimatedMinutes: true, dayAssigned: true },
    }),
  ]);

  // Mapas de bloqueio/liberação/reserva-parcial (mesma lógica da página do plano).
  const isoLoc = (d: Date) => isoLocal(d);
  const years = new Set<number>();
  for (let i = 0; i < numDays; i++) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    years.add(d.getFullYear());
  }
  const holidayNames = holidaysMap([...years]);
  const blocked = new Map<string, string>();
  for (const [iso, name] of holidayNames) blocked.set(iso, `Feriado: ${name}`);
  const workable = new Map<string, { customStart: string | null; customEnd: string | null }>();
  for (const r of dayConfigs) {
    const iso = isoLoc(r.date);
    if (r.available) {
      blocked.delete(iso);
      workable.set(iso, { customStart: r.customStart, customEnd: r.customEnd });
    } else {
      blocked.set(iso, r.notes ? `Reservado: ${r.notes}` : "Reservado");
    }
  }
  const blocksByISO = new Map<string, { startTime: string; durationMinutes: number }[]>();
  for (const b of dayBlocks) {
    const iso = isoLoc(b.date);
    const arr = blocksByISO.get(iso) ?? [];
    arr.push({ startTime: b.startTime, durationMinutes: b.durationMinutes });
    blocksByISO.set(iso, arr);
  }
  const allocatedByISO = new Map<string, number>();
  for (const s of segments) {
    const iso = isoLoc(s.date);
    allocatedByISO.set(iso, (allocatedByISO.get(iso) ?? 0) + s.minutes);
  }

  const diagnostics = buildPreviewDiagnostics({
    config,
    allocatedByISO,
    startDate,
    numDays,
    blocked,
    workable,
    dayBlocks: blocksByISO,
  });

  let capacityMinutes = 0;
  let workDays = 0;
  for (const d of diagnostics) {
    capacityMinutes += d.capacityMinutes;
    if (d.capacityMinutes > 0) workDays++;
  }
  const committedMinutes = segments.reduce((s, x) => s + x.minutes, 0);
  const demandMinutes = demandTasks.reduce((s, t) => s + t.estimatedMinutes, 0);
  const pendingUnplannedMinutes = demandTasks
    .filter((t) => !t.dayAssigned)
    .reduce((s, t) => s + t.estimatedMinutes, 0);

  return {
    ok: true,
    fromISO: now.dateISO,
    untilISO,
    workDays,
    capacityMinutes,
    committedMinutes,
    freeMinutes: capacityMinutes - committedMinutes,
    demandMinutes,
    pendingUnplannedMinutes,
  };
}

// Define (ou limpa) a meta de horas de trabalho no mês. Base do saldo de
// horas livres exibido no plano. null = sem meta definida.
export async function setMonthlyHours(hours: number | null): Promise<{ ok: boolean }> {
  const user = await getActiveUser();
  const value =
    hours === null || Number.isNaN(hours) ? null : Math.max(0, Math.min(744, Math.round(hours)));
  await prisma.userConfig.upsert({
    where: { userId: user.id },
    update: { monthlyHours: value },
    create: { userId: user.id, monthlyHours: value },
  });
  revalidatePath("/plano");
  revalidatePath("/tarefas");
  return { ok: true };
}

// Define (ou limpa) a quantidade de dias úteis do mês informada pelo usuário.
// Multiplicada pela capacidade líquida diária, dá as horas líquidas do mês.
export async function setWorkingDays(days: number | null): Promise<{ ok: boolean }> {
  const user = await getActiveUser();
  const value =
    days === null || Number.isNaN(days) ? null : Math.max(0, Math.min(31, Math.round(days)));
  await prisma.userConfig.upsert({
    where: { userId: user.id },
    update: { workingDays: value },
    create: { userId: user.id, workingDays: value },
  });
  revalidatePath("/tarefas");
  revalidatePath("/plano");
  return { ok: true };
}
