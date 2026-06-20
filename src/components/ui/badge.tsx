import * as React from "react";
import { cn } from "@/lib/utils";
import { CATEGORY_META } from "@/lib/categories";
import type { TaskCategory, TaskStatus } from "@/lib/types";

export function CategoryBadge({ category, className }: { category: TaskCategory; className?: string }) {
  const meta = CATEGORY_META[category];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-white",
        meta.color,
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-white/80" />
      {meta.label}
    </span>
  );
}

const STATUS_META: Record<TaskStatus, { label: string; className: string }> = {
  PENDENTE: { label: "Pendente", className: "bg-muted text-foreground" },
  EM_ANDAMENTO: { label: "Em andamento", className: "bg-primary/15 text-primary" },
  AGUARDANDO: { label: "Aguardando", className: "bg-cat-prazo/15 text-cat-prazo" },
  CONCLUIDA: { label: "Concluída", className: "bg-cat-tarefa/15 text-cat-tarefa" },
};

export function StatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        meta.className,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}

export const STATUS_LABELS = STATUS_META;
