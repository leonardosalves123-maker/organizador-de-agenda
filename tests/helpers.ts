import type { SchedulerConfig, SchedulableTask } from "@/lib/scheduler";

export function baseConfig(overrides: Partial<SchedulerConfig> = {}): SchedulerConfig {
  return {
    workStart: "08:00",
    workEnd: "18:00",
    lunchStart: "12:00",
    lunchEnd: "13:00",
    bufferMinutes: 0,
    breaks: [],
    weekdayRules: [0, 1, 2, 3, 4, 5, 6].map((w) => ({
      weekday: w,
      enabled: w >= 1 && w <= 5,
      customStart: null,
      customEnd: null,
      forbiddenCategories: [],
    })),
    ...overrides,
  };
}

export function task(overrides: Partial<SchedulableTask> & { id: string }): SchedulableTask {
  return {
    id: overrides.id,
    name: overrides.name ?? `Task ${overrides.id}`,
    category: overrides.category ?? "TAREFA",
    estimatedMinutes: overrides.estimatedMinutes ?? 60,
    deadline: overrides.deadline ?? null,
    fixedSlot: overrides.fixedSlot ?? false,
    fixedDay: overrides.fixedDay ?? false,
    dayAssigned: overrides.dayAssigned ?? null,
    startTime: overrides.startTime ?? null,
    isAnalysis: overrides.isAnalysis ?? false,
  };
}

// 2026-05-18 é uma segunda-feira (weekday 1)
export const MONDAY = new Date(2026, 4, 18); // mês é 0-indexed: 4 = maio
