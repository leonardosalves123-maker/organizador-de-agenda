import type { TaskCategory } from "@/lib/types";

export type ExportTask = {
  id: string;
  name: string;
  category: TaskCategory;
  startTime: string;
  estimatedMinutes: number;
  notes: string | null;
  deadline: Date | null;
  fixedSlot: boolean;
};

export type ExportDay = {
  date: Date;
  weekday: number;
  enabled: boolean;
  capacityMinutes: number;
  allocatedMinutes: number;
  forbiddenCategories: TaskCategory[];
  tasks: ExportTask[];
};

export type ExportUnassigned = {
  id: string;
  name: string;
  category: TaskCategory;
  estimatedMinutes: number;
  deadline: Date | null;
};

export type ExportData = {
  generatedAt: Date;
  userName: string;
  startDate: Date;
  numDays: number;
  days: ExportDay[];
  unassigned: ExportUnassigned[];
};

export const WEEKDAY_PT = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

export const CATEGORY_PT: Record<TaskCategory, string> = {
  TAREFA: "Tarefas",
  PRAZO: "Prazos",
  AUDIENCIA: "Audiências",
  EVENTO: "Eventos",
};

export function formatDate(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

export function addMinutes(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + mins;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
