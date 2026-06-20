import type { TaskCategory } from "@/lib/types";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type SchedulerConfig = {
  workStart: string;
  workEnd: string;
  lunchStart: string;
  lunchEnd: string;
  bufferMinutes: number;
  breaks: { startTime: string; durationMinutes: number }[];
  weekdayRules: {
    weekday: number;
    enabled: boolean;
    customStart: string | null;
    customEnd: string | null;
    forbiddenCategories: TaskCategory[];
  }[];
};

export type SchedulableTask = {
  id: string;
  name: string;
  category: TaskCategory;
  estimatedMinutes: number;
  deadline: Date | null;
  fixedSlot: boolean;
  fixedDay: boolean;
  dayAssigned: Date | null;
  startTime: string | null;
  // Marca análises (espécie isAnalysis): preferem manhã mesmo sendo PRAZO.
  isAnalysis?: boolean;
  // Segmentos já persistidos (fracionamento). Usados no modo incremental para
  // preservar a alocação atual de uma tarefa fracionada com precisão.
  segments?: { dateISO: string; startTime: string; minutes: number }[];
};

// Exceções por DATA específica (ex.: dia reservado/bloqueado pelo usuário).
// Sobrepõem as regras de dia da semana.
export type DayOverride = {
  dateISO: string; // YYYY-MM-DD (local)
  available: boolean; // false = dia inteiro reservado/indisponível
  customStart: string | null;
  customEnd: string | null;
};

export type SchedulerInput = {
  config: SchedulerConfig;
  tasks: SchedulableTask[];
  startDate: Date;
  numDays: number;
  dayOverrides?: DayOverride[];
  // incremental = mantém todas as tarefas já alocadas (dayAssigned) no lugar e
  // distribui apenas as que ainda não têm dia — encaixando nos horários livres.
  incremental?: boolean;
  // Dia atual. Quando informado, o motor NÃO distribui tarefas flexíveis em dias
  // já passados (anteriores a today); tarefas atrasadas vão para o primeiro dia
  // útil >= today. Tarefas "manter no dia"/fixas continuam onde estão, mesmo no
  // passado. Sem today, o comportamento antigo é mantido.
  today?: Date;
  // Minutos desde a meia-noite da hora ATUAL (no fuso do usuário). Quando
  // informado junto com today, as janelas do dia de hoje começam a partir desse
  // horário — não dá para distribuir tarefas em horas que já passaram.
  nowMinutes?: number;
  // Reservas de FAIXA DE HORÁRIO por dia (ex.: 14:00 por 120min). São recortadas
  // das janelas do dia — o resto do dia continua disponível.
  dayBlocks?: { dateISO: string; startTime: string; durationMinutes: number }[];
};

// Uma alocação = um PEDAÇO (segmento) de uma tarefa num dia/horário. Tarefas que
// cabem inteiras têm 1 segmento; as fracionadas têm vários (a numeração part/parts
// é calculada na persistência, agrupando por tarefa).
export type Assignment = {
  taskId: string;
  date: Date;
  startTime: string;
  minutes: number;
};

// Pedaço mínimo ao fracionar (exceto o resto final, que pode ser menor).
const MIN_SEGMENT_MINUTES = 60;

export type Unscheduled = {
  taskId: string;
  reason: "deadline" | "categoria-proibida" | "sem-capacidade" | "sem-janela";
};

export type DayDiagnostic = {
  date: Date;
  weekday: number;
  enabled: boolean;
  capacityMinutes: number;
  allocatedMinutes: number;
  forbiddenCategories: TaskCategory[];
};

export type SchedulerResult = {
  assignments: Assignment[];
  unscheduled: Unscheduled[];
  diagnostics: DayDiagnostic[];
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function fromMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function atMidnight(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Construção de janelas (períodos contínuos disponíveis num dia)
// ---------------------------------------------------------------------------

type Window = { start: number; end: number; isMorning: boolean };

function buildWindows(
  config: SchedulerConfig,
  rule: SchedulerConfig["weekdayRules"][number] | undefined,
): Window[] {
  const enabled = rule?.enabled ?? true;
  if (!enabled) return [];

  const start = toMin(rule?.customStart || config.workStart);
  const end = toMin(rule?.customEnd || config.workEnd);
  if (end <= start) return [];

  const lunchStart = toMin(config.lunchStart);
  const lunchEnd = toMin(config.lunchEnd);

  const cuts: { start: number; end: number }[] = [];
  if (lunchStart < end && lunchEnd > start) {
    cuts.push({ start: Math.max(lunchStart, start), end: Math.min(lunchEnd, end) });
  }
  for (const b of config.breaks) {
    const bs = toMin(b.startTime);
    const be = bs + b.durationMinutes;
    if (bs < end && be > start) {
      cuts.push({ start: Math.max(bs, start), end: Math.min(be, end) });
    }
  }
  cuts.sort((a, b) => a.start - b.start);

  const windows: Window[] = [];
  let cursor = start;
  for (const cut of cuts) {
    if (cursor < cut.start) {
      windows.push({ start: cursor, end: cut.start, isMorning: cursor < lunchStart });
    }
    cursor = Math.max(cursor, cut.end);
  }
  if (cursor < end) {
    windows.push({ start: cursor, end, isMorning: cursor < lunchStart });
  }
  return windows;
}

// Remove um slot [s,e] das janelas (usado para reservar tarefas fixedSlot)
function reserveSlot(windows: Window[], slotStart: number, slotEnd: number): Window[] {
  const result: Window[] = [];
  for (const w of windows) {
    if (slotEnd <= w.start || slotStart >= w.end) {
      result.push(w);
      continue;
    }
    if (w.start < slotStart) {
      result.push({ start: w.start, end: slotStart, isMorning: w.isMorning });
    }
    if (w.end > slotEnd) {
      result.push({ start: slotEnd, end: w.end, isMorning: w.isMorning });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Ordenação de tarefas
// ---------------------------------------------------------------------------

const CATEGORY_PRIORITY: Record<TaskCategory, number> = {
  PRAZO: 0,
  AUDIENCIA: 1,
  TAREFA: 2,
  EVENTO: 3,
};

// Alta energia prefere manhã. Análises (espécie isAnalysis) preferem manhã
// mesmo sendo PRAZO; demais PRAZO/AUDIENCIA também. TAREFA/EVENTO vão à tarde.
function taskPrefersMorning(t: SchedulableTask): boolean {
  if (t.isAnalysis) return true;
  return t.category === "PRAZO" || t.category === "AUDIENCIA";
}

function compareTasks(a: SchedulableTask, b: SchedulableTask): number {
  const ad = a.deadline?.getTime() ?? Number.POSITIVE_INFINITY;
  const bd = b.deadline?.getTime() ?? Number.POSITIVE_INFINITY;
  if (ad !== bd) return ad - bd;
  if (CATEGORY_PRIORITY[a.category] !== CATEGORY_PRIORITY[b.category]) {
    return CATEGORY_PRIORITY[a.category] - CATEGORY_PRIORITY[b.category];
  }
  // Tarefas mais longas primeiro — first-fit-decreasing reduz fragmentação
  return b.estimatedMinutes - a.estimatedMinutes;
}

// ---------------------------------------------------------------------------
// Núcleo
// ---------------------------------------------------------------------------

type DayState = {
  date: Date;
  weekday: number;
  enabled: boolean;
  forbidden: Set<TaskCategory>;
  windows: Window[];
  capacityMinutes: number; // soma das janelas - buffer
  allocatedMinutes: number;
  endMin: number; // fim do expediente (min) — base do "horário extra" na sobrecarga
  overtimeCursor: number | null; // próximo horário livre além do expediente
};

export function scheduleTasks(input: SchedulerInput): SchedulerResult {
  const rulesByWeekday = new Map(input.config.weekdayRules.map((r) => [r.weekday, r]));
  const overridesByISO = new Map((input.dayOverrides ?? []).map((o) => [o.dateISO, o]));
  const blocksByISO = new Map<string, { startTime: string; durationMinutes: number }[]>();
  for (const b of input.dayBlocks ?? []) {
    const arr = blocksByISO.get(b.dateISO) ?? [];
    arr.push({ startTime: b.startTime, durationMinutes: b.durationMinutes });
    blocksByISO.set(b.dateISO, arr);
  }
  const start = atMidnight(input.startDate);
  const todayMid = input.today ? atMidnight(input.today) : null;

  const days: DayState[] = [];
  for (let i = 0; i < input.numDays; i++) {
    const date = addDays(start, i);
    const weekday = date.getDay();
    const rule = rulesByWeekday.get(weekday);
    const override = overridesByISO.get(isoLocal(date));

    let enabled = rule?.enabled ?? true;
    let effectiveRule = rule;
    if (override) {
      if (!override.available) {
        // Dia inteiro reservado: indisponível para distribuição automática.
        enabled = false;
      } else if (override.customStart || override.customEnd) {
        enabled = true;
        effectiveRule = {
          weekday,
          enabled: true,
          customStart: override.customStart ?? rule?.customStart ?? null,
          customEnd: override.customEnd ?? rule?.customEnd ?? null,
          forbiddenCategories: rule?.forbiddenCategories ?? [],
        };
      }
    }

    let windows = enabled ? buildWindows(input.config, effectiveRule) : [];
    // Recorta as faixas de horário reservadas deste dia (reserva parcial).
    if (enabled) {
      for (const b of blocksByISO.get(isoLocal(date)) ?? []) {
        const bs = toMin(b.startTime);
        windows = reserveSlot(windows, bs, bs + b.durationMinutes);
      }
      // No dia de HOJE, descarta as horas que já passaram: o motor só distribui
      // a partir do horário atual (nowMinutes). Dias futuros ficam inteiros.
      if (
        enabled &&
        todayMid &&
        input.nowMinutes != null &&
        sameDay(date, todayMid)
      ) {
        windows = reserveSlot(windows, 0, input.nowMinutes);
      }
    }
    const total = windows.reduce((s, w) => s + (w.end - w.start), 0);
    const capacity = Math.max(0, total - input.config.bufferMinutes);
    const endMin = enabled ? toMin(effectiveRule?.customEnd || input.config.workEnd) : 0;
    days.push({
      date,
      weekday,
      enabled,
      forbidden: new Set(rule?.forbiddenCategories ?? []),
      windows,
      capacityMinutes: capacity,
      allocatedMinutes: 0,
      endMin,
      overtimeCursor: null,
    });
  }

  const assignments: Assignment[] = [];
  const unscheduled: Unscheduled[] = [];
  // remaining = minutos ainda a alocar (na fase de sobrecarga). Para tarefas
  // parcialmente fracionadas, é só o que sobrou; senão, a tarefa inteira.
  const notPlaced: { task: SchedulableTask; reason: Unscheduled["reason"]; remaining: number }[] = [];
  const reservedIds = new Set<string>();

  // 1) Reserva slots de tarefas fixas (fixedSlot — ex.: audiências) e, no modo
  //    incremental, de TODAS as já alocadas (mantém o plano atual). Usa os
  //    SEGMENTOS persistidos quando há (tarefa fracionada); senão, o slot único.
  for (const t of input.tasks) {
    if (!t.fixedSlot && !input.incremental) continue;
    const segs =
      t.segments && t.segments.length
        ? t.segments
        : t.dayAssigned && t.startTime
          ? [{ dateISO: isoLocal(t.dayAssigned), startTime: t.startTime, minutes: t.estimatedMinutes }]
          : [];
    if (!segs.length) continue;
    for (const seg of segs) {
      const day = days.find((d) => isoLocal(d.date) === seg.dateISO);
      if (!day) continue;
      const slotStart = toMin(seg.startTime);
      day.windows = reserveSlot(day.windows, slotStart, slotStart + seg.minutes);
      day.allocatedMinutes += seg.minutes;
      assignments.push({ taskId: t.id, date: day.date, startTime: seg.startTime, minutes: seg.minutes });
    }
    reservedIds.add(t.id);
  }

  // 2) Ancora ao dia (dayAssigned) as tarefas "manter no dia" (fixedDay) e,
  //    defensivamente, as fixedSlot que NÃO puderam ser reservadas na fase 1
  //    (perderam o horário) — escolhendo o primeiro horário livre. Isso evita
  //    que uma tarefa com horário cravado mas sem horário definido suma do plano.
  for (const t of input.tasks) {
    if (reservedIds.has(t.id)) continue;
    if (!t.fixedDay && !t.fixedSlot) continue;
    // "Manter no dia" significa: fixar no dia próprio. Esse dia é o dayAssigned;
    // se ele tiver se perdido (fixedDay órfã, dayAssigned nulo), recai no dia do
    // PRAZO — a intenção do "manter no dia" é justamente cumprir na data do prazo.
    // Assim a tarefa volta ao plano ancorada (com segmento), e não some.
    const anchorDay = t.dayAssigned ?? (t.fixedDay ? t.deadline : null);
    if (!anchorDay) continue;
    const day = days.find((d) => sameDay(d.date, anchorDay));
    if (!day) continue; // fora do horizonte: mantém como está
    let placedMin: number | null = null;
    for (let i = 0; i < day.windows.length; i++) {
      const w = day.windows[i];
      if (w.end - w.start >= t.estimatedMinutes) {
        placedMin = w.start;
        day.windows[i] = { start: w.start + t.estimatedMinutes, end: w.end, isMorning: w.isMorning };
        break;
      }
    }
    // Mesmo sem janela suficiente, é obrigatório no dia: usa o início do expediente.
    if (placedMin === null) placedMin = day.windows[0]?.start ?? toMin(input.config.workStart);
    day.allocatedMinutes += t.estimatedMinutes;
    assignments.push({ taskId: t.id, date: day.date, startTime: fromMin(placedMin), minutes: t.estimatedMinutes });
    reservedIds.add(t.id);
  }

  // 3) Distribui as demais (não-fixas). No incremental, só as que ainda não têm dia.
  const queue = input.tasks
    .filter(
      (t) =>
        // fixedSlot já reservadas estão em reservedIds; as não reservadas (sem
        // horário) caem aqui para serem distribuídas em vez de sumir.
        // fixedDay já ancorada (por dayAssigned ou pelo prazo) está em reservedIds.
        // Só resta na fila a fixedDay SEM dia E SEM prazo — sem nenhuma data para
        // ancorar; é distribuída como flexível para não sumir do plano (regra de
        // ouro). O filtro reservedIds abaixo exclui as já ancoradas na fase 2.
        !(t.fixedDay && t.dayAssigned) &&
        !reservedIds.has(t.id) &&
        !(input.incremental && t.dayAssigned),
    )
    .sort(compareTasks);

  for (const task of queue) {
    let placed = false;
    let lastReason: Unscheduled["reason"] = "sem-capacidade";

    // Tarefa flexível ATRASADA (prazo já vencido antes de hoje): o prazo é
    // impossível de cumprir, então o motor não a trava no prazo — distribui o
    // quanto antes, de hoje em diante, onde houver capacidade. Sem `today`, o
    // comportamento antigo (travar pelo prazo) é mantido.
    const overdue =
      todayMid != null &&
      task.deadline != null &&
      atMidnight(task.deadline).getTime() < todayMid.getTime();

    // Janelas do dia ordenadas pela preferência de período (manhã/tarde).
    const prefersMorning = taskPrefersMorning(task);
    const sortedWindows = (day: DayState) =>
      day.windows
        .map((w, idx) => ({ w, idx }))
        .sort((a, b) => {
          if (a.w.isMorning !== b.w.isMorning)
            return prefersMorning ? (a.w.isMorning ? -1 : 1) : a.w.isMorning ? 1 : -1;
          return a.w.start - b.w.start;
        });
    const pastOrForbidden = (day: DayState) => {
      if (!day.enabled) return true;
      if (todayMid && day.date.getTime() < todayMid.getTime()) return true;
      if (day.forbidden.has(task.category)) {
        lastReason = "categoria-proibida";
        return true;
      }
      return false;
    };

    // PASSO 1: tenta colocar a tarefa INTEIRA numa única janela (sem fracionar).
    for (const day of days) {
      if (pastOrForbidden(day)) continue;
      if (!overdue && task.deadline && day.date.getTime() > atMidnight(task.deadline).getTime()) {
        lastReason = "deadline";
        break;
      }
      if (day.allocatedMinutes + task.estimatedMinutes > day.capacityMinutes) {
        lastReason = "sem-capacidade";
        continue;
      }
      for (const { w, idx } of sortedWindows(day)) {
        if (day.windows[idx].end - day.windows[idx].start >= task.estimatedMinutes) {
          const s = day.windows[idx].start;
          assignments.push({ taskId: task.id, date: day.date, startTime: fromMin(s), minutes: task.estimatedMinutes });
          day.windows[idx] = { start: s + task.estimatedMinutes, end: day.windows[idx].end, isMorning: w.isMorning };
          day.allocatedMinutes += task.estimatedMinutes;
          placed = true;
          break;
        }
      }
      if (placed) break;
      lastReason = "sem-janela";
    }
    if (placed) continue;

    // PASSO 2: não coube inteira → FRACIONA em pedaços (>= MIN_SEGMENT_MINUTES, com
    // o resto final podendo ser menor), preenchendo janelas ao longo dos dias.
    let remaining = task.estimatedMinutes;
    for (const day of days) {
      if (remaining <= 0) break;
      if (pastOrForbidden(day)) continue;
      if (!overdue && task.deadline && day.date.getTime() > atMidnight(task.deadline).getTime()) {
        lastReason = "deadline";
        break;
      }
      for (const { w, idx } of sortedWindows(day)) {
        if (remaining <= 0) break;
        // Respeita a capacidade líquida do dia (não usa o tempo do buffer).
        const capLeft = day.capacityMinutes - day.allocatedMinutes;
        if (capLeft <= 0) break;
        const free = day.windows[idx].end - day.windows[idx].start;
        if (free <= 0) continue;
        const chunk = Math.min(remaining, free, capLeft);
        // Não cria pedaço menor que o mínimo, exceto se for o resto final da tarefa.
        if (chunk < MIN_SEGMENT_MINUTES && chunk < remaining) continue;
        const s = day.windows[idx].start;
        assignments.push({ taskId: task.id, date: day.date, startTime: fromMin(s), minutes: chunk });
        day.windows[idx] = { start: s + chunk, end: day.windows[idx].end, isMorning: w.isMorning };
        day.allocatedMinutes += chunk;
        remaining -= chunk;
      }
    }
    if (remaining <= 0) continue; // fracionada e totalmente alocada

    // PASSO 3: ainda sobrou (não coube nem fracionando) → o restante vai p/ sobrecarga.
    notPlaced.push({ task, reason: lastReason, remaining });
  }

  // 4) SOBRECARGA — tarefas que não couberam por falta de tempo/janela/categoria
  //    são forçadas no dia do prazo (último dia possível para cumprimento),
  //    estourando a capacidade como hora extra — mesmo passando de 24h. A regra de
  //    ouro: NENHUM compromisso fica "sem alocação" enquanto houver ao menos um dia
  //    no horizonte. Normalmente respeita dia útil/categoria; só quando não há
  //    alternativa viável é que força no dia do prazo (refletindo o vencimento).
  for (const { task, reason, remaining } of notPlaced) {
    // feasibleAt: dia válido para a tarefa (inclui dias passados — uma atrasada
    // deve ficar no DIA DO SEU PRAZO, mesmo que já tenha passado).
    // feasibleFuture: idem, mas só de hoje em diante (para tarefas sem dia próprio).
    const feasibleAt = (d: DayState) => d.enabled && !d.forbidden.has(task.category);
    const feasibleFuture = (d: DayState) =>
      feasibleAt(d) && (!todayMid || d.date.getTime() >= todayMid.getTime());
    let target: DayState | null = null;
    if (task.deadline) {
      const deadlineMid = atMidnight(task.deadline).getTime();
      const overdue = todayMid != null && deadlineMid < todayMid.getTime();
      if (overdue) {
        // Atrasada (prazo já vencido): tarefa flexível NÃO volta para o passado —
        // é forçada no 1º dia útil viável de hoje em diante. Atendimentos/eventos
        // (fixedSlot) e "manter no dia" (fixedDay), que PODEM ficar no passado, já
        // foram ancorados nas fases 1-2 e nem chegam aqui.
        target = days.find(feasibleFuture) ?? null;
      } else {
        // 1) O próprio dia do prazo (>= hoje): mantém a tarefa no seu dia quando
        //    não foi possível antecipá-la.
        target = days.find((d) => feasibleAt(d) && sameDay(d.date, atMidnight(task.deadline as Date))) ?? null;
        // 2) Prazo anterior ao horizonte: 1º dia útil viável (>= hoje, senão qualquer um).
        if (!target && deadlineMid < (days[0]?.date.getTime() ?? Number.POSITIVE_INFINITY)) {
          target = days.find(feasibleFuture) ?? days.find(feasibleAt) ?? null;
        }
        // 3) Dia do prazo bloqueado/proibido: último dia útil viável até o prazo,
        //    porém NUNCA antes de hoje — uma tarefa não atrasada não pode cair em
        //    dia pretérito (do contrário ela "viajaria" para o passado).
        if (!target) {
          for (let i = days.length - 1; i >= 0; i--) {
            if (
              days[i].date.getTime() <= deadlineMid &&
              feasibleFuture(days[i])
            ) {
              target = days[i];
              break;
            }
          }
        }
        // 4) Sem alvo até aqui: 1º dia útil viável de hoje em diante.
        if (!target) target = days.find(feasibleFuture) ?? null;
      }
      // GARANTIA (regra de ouro): se nada acima serviu — dia do prazo desabilitado,
      // categoria proibida nele, ou sem dia útil viável — força no DIA DO PRAZO
      // (último dia possível), MESMO desabilitado/proibido e estourando 24h. Fora
      // do horizonte: 1º dia >= hoje; em último caso, o último dia do horizonte.
      if (!target) {
        target =
          days.find((d) => sameDay(d.date, atMidnight(task.deadline as Date))) ??
          (todayMid ? days.find((d) => d.date.getTime() >= todayMid.getTime()) : null) ??
          days[days.length - 1] ??
          null;
      }
    } else {
      // Sem prazo: o restante que não coube nem fracionando vai como hora extra no
      // ÚLTIMO dia útil viável do horizonte (não deixa pedaço órfão "sem alocação").
      for (let i = days.length - 1; i >= 0; i--) {
        if (feasibleFuture(days[i])) {
          target = days[i];
          break;
        }
      }
      // GARANTIA: sem dia útil viável, usa o último dia >= hoje, senão o último dia.
      if (!target) {
        for (let i = days.length - 1; i >= 0; i--) {
          if (!todayMid || days[i].date.getTime() >= todayMid.getTime()) {
            target = days[i];
            break;
          }
        }
        if (!target) target = days[days.length - 1] ?? null;
      }
    }
    if (!target) {
      // Só chega aqui se o horizonte estiver vazio (numDays = 0) — impossível na prática.
      unscheduled.push({ taskId: task.id, reason });
      continue;
    }
    // Empilha o RESTANTE como hora extra: começa no fim do expediente e vai somando.
    if (target.overtimeCursor === null) target.overtimeCursor = target.endMin;
    const startMin = target.overtimeCursor;
    target.overtimeCursor += remaining;
    target.allocatedMinutes += remaining;
    assignments.push({ taskId: task.id, date: target.date, startTime: fromMin(startMin), minutes: remaining });
  }

  return {
    assignments,
    unscheduled,
    diagnostics: days.map((d) => ({
      date: d.date,
      weekday: d.weekday,
      enabled: d.enabled,
      capacityMinutes: d.capacityMinutes,
      allocatedMinutes: d.allocatedMinutes,
      forbiddenCategories: Array.from(d.forbidden),
    })),
  };
}
