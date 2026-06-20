// Tipos compartilhados — em SQLite os enums viram strings; aqui fazemos
// a tipagem forte no nível da aplicação.
//
// As validações de runtime acontecem nas server actions (via Zod) — confiamos
// que o banco só recebe valores válidos, então fazemos cast nos boundaries
// de leitura do Prisma para os tipos narrowed abaixo.

import type {
  Task as PrismaTask,
  WeekdayRule as PrismaWeekdayRule,
  UserConfig as PrismaUserConfig,
  Break as PrismaBreak,
  User as PrismaUser,
  DayConfig as PrismaDayConfig,
} from "@prisma/client";

// -----------------------------------------------------------------------------
// Enums (em string)
// -----------------------------------------------------------------------------

// Categorias de domínio (reorganização): Tarefas, Prazos, Audiências, Eventos.
//   - Análises são sempre PRAZO (espécie isAnalysis=true, agendada de manhã).
//   - EVENTO = atendimentos; AUDIENCIA = audiências. Ambos aceitam horário (startTime).
//   - O restante é TAREFA.
export const TASK_CATEGORIES = ["TAREFA", "PRAZO", "AUDIENCIA", "EVENTO"] as const;
export type TaskCategory = (typeof TASK_CATEGORIES)[number];

export const TASK_STATUSES = ["PENDENTE", "EM_ANDAMENTO", "AGUARDANDO", "CONCLUIDA"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export function isTaskCategory(v: unknown): v is TaskCategory {
  return typeof v === "string" && (TASK_CATEGORIES as readonly string[]).includes(v);
}

export function isTaskStatus(v: unknown): v is TaskStatus {
  return typeof v === "string" && (TASK_STATUSES as readonly string[]).includes(v);
}

// -----------------------------------------------------------------------------
// Modelos com tipos estreitados
// -----------------------------------------------------------------------------

export type Task = Omit<PrismaTask, "category" | "status"> & {
  category: TaskCategory;
  status: TaskStatus;
};

// WeekdayRule mantém forbiddenCategories como CSV no banco; expomos uma
// versão "rica" com array já parseado para uso na UI/lógica.
export type WeekdayRule = PrismaWeekdayRule;

export type WeekdayRuleParsed = Omit<PrismaWeekdayRule, "forbiddenCategories"> & {
  forbiddenCategories: TaskCategory[];
};

export type User = PrismaUser;
export type UserConfig = PrismaUserConfig;
export type Break = PrismaBreak;
export type DayConfig = PrismaDayConfig;

// -----------------------------------------------------------------------------
// Helpers de serialização de forbiddenCategories
// -----------------------------------------------------------------------------

export function parseForbidden(csv: string | null | undefined): TaskCategory[] {
  if (!csv) return [];
  return csv
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is TaskCategory => isTaskCategory(s));
}

export function serializeForbidden(cats: readonly TaskCategory[]): string {
  return cats.filter((c) => isTaskCategory(c)).join(",");
}

export function parseWeekdayRule(rule: PrismaWeekdayRule): WeekdayRuleParsed {
  return { ...rule, forbiddenCategories: parseForbidden(rule.forbiddenCategories) };
}
