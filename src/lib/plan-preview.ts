import type { Task, UserConfig, Break, WeekdayRule, TaskCategory } from "@/lib/types";
import { parseForbidden } from "@/lib/types";

type ConfigWithRelations = UserConfig & { breaks: Break[]; weekdayRules: WeekdayRule[] };

export type PreviewDiagnostic = {
  date: Date;
  weekday: number;
  enabled: boolean;
  capacityMinutes: number;
  allocatedMinutes: number;
  forbiddenCategories: TaskCategory[];
  blockedReason: string | null;
};

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function dayCapacityMinutes(
  config: ConfigWithRelations,
  rule: WeekdayRule | undefined,
): number {
  if (rule && !rule.enabled) return 0;
  const start = toMin(rule?.customStart || config.workStart);
  const end = toMin(rule?.customEnd || config.workEnd);
  if (end <= start) return 0;
  const lunch = Math.max(0, toMin(config.lunchEnd) - toMin(config.lunchStart));
  const breaks = config.breaks.reduce((s, b) => s + b.durationMinutes, 0);
  return Math.max(0, end - start - lunch - breaks - config.bufferMinutes);
}

function isoUTC(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export type OverloadAlert = {
  deadlineISO: string;
  demandMinutes: number;
  capacityMinutes: number;
  deficitMinutes: number;
  workDays: number;
  extraPerDayMinutes: number;
};

// Detecta sobrecarga: para cada dia do horizonte, compara a DEMANDA acumulada
// (tarefas com prazo até aquele dia) com a CAPACIDADE acumulada disponível.
// Se a demanda supera a capacidade, mesmo diluindo até o prazo, há déficit —
// e calcula quantas horas/dia a mais seriam necessárias. Retorna o pior caso.
export function analyzeOverload(
  diagnostics: PreviewDiagnostic[],
  tasks: { deadline: Date | null; estimatedMinutes: number; status: string }[],
): OverloadAlert | null {
  const active = tasks.filter((t) => t.status !== "CONCLUIDA" && t.deadline);
  let cumCapacity = 0;
  let workDays = 0;
  let worst: OverloadAlert | null = null;

  for (const d of diagnostics) {
    cumCapacity += d.capacityMinutes;
    if (d.capacityMinutes > 0) workDays++;
    const iso = isoUTC(d.date);
    const demand = active
      .filter((t) => isoUTC(t.deadline as Date) <= iso)
      .reduce((s, t) => s + t.estimatedMinutes, 0);
    const deficit = demand - cumCapacity;
    if (deficit > 0 && (!worst || deficit > worst.deficitMinutes)) {
      worst = {
        deadlineISO: iso,
        demandMinutes: demand,
        capacityMinutes: cumCapacity,
        deficitMinutes: deficit,
        workDays,
        extraPerDayMinutes: workDays > 0 ? Math.ceil(deficit / workDays) : deficit,
      };
    }
  }
  return worst;
}

export function buildPreviewDiagnostics(input: {
  config: ConfigWithRelations;
  // Minutos alocados por dia (soma dos SEGMENTOS), iso UTC -> minutos.
  allocatedByISO: Map<string, number>;
  startDate: Date;
  numDays: number;
  blocked?: Map<string, string>; // iso -> motivo (feriado/reserva)
  // Dias liberados para trabalho mesmo sem expediente (feriado/fim de semana/
  // dia desabilitado). Sobrepõem a regra e o bloqueio para esse dia.
  workable?: Map<string, { customStart: string | null; customEnd: string | null }>;
  // Faixas de horário reservadas por dia (reserva parcial) — reduzem a capacidade.
  dayBlocks?: Map<string, { startTime: string; durationMinutes: number }[]>;
}): PreviewDiagnostic[] {
  const rulesByWeekday = new Map(input.config.weekdayRules.map((r) => [r.weekday, r]));
  const blocked = input.blocked ?? new Map<string, string>();
  const workable = input.workable ?? new Map<string, { customStart: string | null; customEnd: string | null }>();
  const dayBlocks = input.dayBlocks ?? new Map<string, { startTime: string; durationMinutes: number }[]>();
  const out: PreviewDiagnostic[] = [];
  for (let i = 0; i < input.numDays; i++) {
    const date = addDays(input.startDate, i);
    const weekday = date.getDay();
    const rule = rulesByWeekday.get(weekday);
    const iso = isoUTC(date);
    const work = workable.get(iso);
    const reason = work ? null : (blocked.get(iso) ?? null);
    const allocated = input.allocatedByISO.get(iso) ?? 0;

    let enabled: boolean;
    let capacityMinutes: number;
    let dayStartMin = 0;
    let dayEndMin = 0;
    if (work) {
      // Dia liberado: habilitado com o horário do override (força enabled).
      enabled = true;
      capacityMinutes = dayCapacityMinutes(input.config, {
        weekday,
        enabled: true,
        customStart: work.customStart,
        customEnd: work.customEnd,
        forbiddenCategories: rule?.forbiddenCategories ?? "",
      } as WeekdayRule);
      dayStartMin = toMin(work.customStart || input.config.workStart);
      dayEndMin = toMin(work.customEnd || input.config.workEnd);
    } else {
      enabled = reason ? false : (rule?.enabled ?? true);
      capacityMinutes = reason || (rule && !rule.enabled) ? 0 : dayCapacityMinutes(input.config, rule);
      dayStartMin = toMin(rule?.customStart || input.config.workStart);
      dayEndMin = toMin(rule?.customEnd || input.config.workEnd);
    }

    // Reserva parcial: desconta as faixas de horário que caem no expediente.
    if (enabled && capacityMinutes > 0) {
      let blockMin = 0;
      for (const b of dayBlocks.get(iso) ?? []) {
        const bs = toMin(b.startTime);
        const be = bs + b.durationMinutes;
        blockMin += Math.max(0, Math.min(be, dayEndMin) - Math.max(bs, dayStartMin));
      }
      capacityMinutes = Math.max(0, capacityMinutes - blockMin);
    }

    out.push({
      date,
      weekday,
      enabled,
      capacityMinutes,
      allocatedMinutes: allocated,
      forbiddenCategories: parseForbidden(rule?.forbiddenCategories),
      blockedReason: reason,
    });
  }
  return out;
}
