// Panorama de capacidade do MÊS corrente: quantas horas líquidas o usuário tem
// no mês (total) e quantas ainda RESTAM (de hoje até o fim do mês).
//
// IMPORTANTE — modelo de carga horária (escritório de advocacia): os colaboradores
// NÃO têm horário fixo, mas têm CARGA HORÁRIA. As horas do mês refletem sempre os
// DIAS ÚTEIS reais (dias da semana habilitados no expediente − feriados nacionais),
// e NÃO são reduzidas por reservas de dia/horário (DayConfig/DayBlock): reservar
// um dia para não receber tarefas apenas redistribui o trabalho — as horas são
// compensadas em outro dia, então a carga do mês permanece a mesma.
// Considera: regras por dia da semana (expediente/dias desabilitados/horários
// custom), almoço, intervalos, buffer e feriados nacionais.
// O dia de HOJE conta apenas as horas que ainda restam do expediente (a partir do
// horário atual), para não inflar o saldo com "horas falsas" já passadas.

export type MonthCapacityConfig = {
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
  }[];
};

export type MonthCapacityInput = {
  config: MonthCapacityConfig;
  // Feriados nacionais do ano (iso -> nome). Bloqueiam o dia (não é dia útil).
  holidays: Map<string, string>;
  // Dias não úteis definidos pelo usuário que DESCONTAM das horas (feriado
  // municipal, ponto facultativo, recesso). ISO "YYYY-MM-DD". Tratados como feriado.
  userHolidays?: Set<string>;
  // "Hoje" no fuso do usuário (meia-noite local) e minutos desde a meia-noite.
  today: Date;
  nowMinutes: number;
};

export type MonthCapacity = {
  month: string; // "YYYY-MM"
  totalWorkDays: number;
  totalWorkMinutes: number;
  remainingWorkDays: number;
  remainingWorkMinutes: number;
};

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Capacidade líquida (min) de um dia, dado expediente [start,end], cortes (almoço,
// intervalos, reservas de faixa) e buffer. Com `fromMin`, conta só a partir desse
// horário (usado no dia de hoje, descartando o que já passou).
function dayNet(
  startMin: number,
  endMin: number,
  cuts: { start: number; end: number }[],
  buffer: number,
  fromMin: number | null,
): number {
  const s = fromMin != null ? Math.max(startMin, fromMin) : startMin;
  if (s >= endMin) return 0;
  let net = endMin - s;
  for (const c of cuts) {
    const ov = Math.min(c.end, endMin) - Math.max(c.start, s);
    if (ov > 0) net -= ov;
  }
  net -= buffer;
  return Math.max(0, net);
}

export function computeMonthCapacity(input: MonthCapacityInput): MonthCapacity {
  const { config, today, nowMinutes, holidays } = input;
  const year = today.getFullYear();
  const month0 = today.getMonth();
  const daysInMonth = new Date(year, month0 + 1, 0).getDate();

  const rulesByWeekday = new Map(input.config.weekdayRules.map((r) => [r.weekday, r]));

  const todayMid = new Date(today);
  todayMid.setHours(0, 0, 0, 0);
  const todayISO = isoLocal(todayMid);

  let totalWorkDays = 0;
  let totalWorkMinutes = 0;
  let remainingWorkDays = 0;
  let remainingWorkMinutes = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month0, d);
    const iso = isoLocal(date);
    const weekday = date.getDay();
    const rule = rulesByWeekday.get(weekday);

    // Dia útil = dia da semana habilitado no expediente, E não-feriado (nacional
    // ou municipal/ponto facultativo definido pelo usuário). Reservas/folgas
    // compensadas NÃO entram aqui: a carga horária é fixa e é compensada em outro dia.
    const enabled =
      (rule?.enabled ?? true) && !holidays.has(iso) && !(input.userHolidays?.has(iso) ?? false);
    const startMin = toMin(rule?.customStart || config.workStart);
    const endMin = toMin(rule?.customEnd || config.workEnd);

    if (!enabled || endMin <= startMin) continue;

    // Cortes do dia: almoço + intervalos fixos (estes fazem parte do expediente).
    const cuts: { start: number; end: number }[] = [
      { start: toMin(config.lunchStart), end: toMin(config.lunchEnd) },
      ...config.breaks.map((b) => ({ start: toMin(b.startTime), end: toMin(b.startTime) + b.durationMinutes })),
    ];

    const fullCap = dayNet(startMin, endMin, cuts, config.bufferMinutes, null);
    if (fullCap <= 0) continue;

    totalWorkDays++;
    totalWorkMinutes += fullCap;

    // Parte que ainda RESTA: dias futuros contam cheios; hoje conta a partir de agora.
    if (date.getTime() >= todayMid.getTime()) {
      const remCap =
        iso === todayISO ? dayNet(startMin, endMin, cuts, config.bufferMinutes, nowMinutes) : fullCap;
      if (remCap > 0) {
        remainingWorkDays++;
        remainingWorkMinutes += remCap;
      }
    }
  }

  return {
    month: `${year}-${String(month0 + 1).padStart(2, "0")}`,
    totalWorkDays,
    totalWorkMinutes,
    remainingWorkDays,
    remainingWorkMinutes,
  };
}
