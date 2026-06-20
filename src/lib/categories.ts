import type { TaskCategory } from "@/lib/types";

export const CATEGORY_META: Record<
  TaskCategory,
  { label: string; description: string; color: string; energyProfile: "alta" | "media" | "baixa" }
> = {
  TAREFA: {
    label: "Tarefas",
    description: "Atividades gerais sem prazo judicial",
    color: "bg-cat-tarefa",
    energyProfile: "baixa",
  },
  PRAZO: {
    label: "Prazos",
    description: "Prazos judiciais e análises (alta concentração)",
    color: "bg-cat-prazo",
    energyProfile: "alta",
  },
  AUDIENCIA: {
    label: "Audiências",
    description: "Audiências com horário marcado",
    color: "bg-cat-audiencia",
    energyProfile: "media",
  },
  EVENTO: {
    label: "Eventos",
    description: "Atendimentos e compromissos com horário",
    color: "bg-cat-evento",
    energyProfile: "media",
  },
};

export const CATEGORIES_ORDER: TaskCategory[] = [
  "PRAZO",
  "AUDIENCIA",
  "TAREFA",
  "EVENTO",
];

export const WEEKDAY_LABELS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];
