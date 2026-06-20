"use client";

import { useTransition } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Check, RotateCcw, Trash2, Clock, CalendarDays, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CategoryBadge, StatusBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { deleteTask, setTaskStatus } from "@/app/tarefas/actions";
import type { Task } from "@/lib/types";

function formatDeadline(d: Date | null) {
  if (!d) return null;
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(d);
}

function todayLocalISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function formatDuration(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

export function TaskRow({
  task,
  selected,
  onSelectChange,
}: {
  task: Task;
  selected?: boolean;
  onSelectChange?: (checked: boolean) => void;
}) {
  const [pending, start] = useTransition();
  const completed = task.status === "CONCLUIDA";

  // Volta para a tela/filtro de origem ao salvar/cancelar/excluir a edição
  // (ex.: a lista filtrada por "atrasadas"). Preserva a query atual como ?from=.
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const from = qs ? `${pathname}?${qs}` : pathname;
  const editHref = `/tarefas/${task.id}?from=${encodeURIComponent(from)}`;

  function toggle() {
    start(() => setTaskStatus(task.id, completed ? "PENDENTE" : "CONCLUIDA"));
  }

  function remove() {
    if (!confirm(`Excluir "${task.name}"?`)) return;
    start(() => deleteTask(task.id));
  }

  const deadline = formatDeadline(task.deadline);
  // Vencida = dia do prazo anterior a hoje (comparação por dia, em UTC).
  const overdue =
    task.deadline && task.deadline.toISOString().slice(0, 10) < todayLocalISO() && !completed;

  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-lg border border-border bg-background p-3 transition-opacity",
        completed && "opacity-60",
        selected && "border-primary ring-1 ring-primary/40 bg-primary/5",
      )}
    >
      {onSelectChange && (
        <input
          type="checkbox"
          checked={!!selected}
          onChange={(e) => onSelectChange(e.target.checked)}
          aria-label="Selecionar tarefa"
          className="mt-1 h-4 w-4 flex-shrink-0"
        />
      )}
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-label={completed ? "Marcar como pendente" : "Marcar como concluída"}
        className={cn(
          "mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md border transition-colors",
          completed
            ? "border-cat-rotina bg-cat-rotina text-white"
            : "border-border hover:border-foreground/50",
        )}
      >
        {completed && <Check className="h-3.5 w-3.5" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <Link
            href={editHref}
            className={cn(
              "font-medium leading-tight hover:underline truncate",
              completed && "line-through",
            )}
          >
            {task.name}
          </Link>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <CategoryBadge category={task.category} />
          <StatusBadge status={task.status} />
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatDuration(task.estimatedMinutes)}
          </span>
          {deadline && (
            <span className={cn("inline-flex items-center gap-1", overdue && "text-cat-urgente font-medium")}>
              <CalendarDays className="h-3 w-3" />
              {deadline}
              {overdue && " · vencida"}
            </span>
          )}
          {completed && task.completedAt && (
            <span className="inline-flex items-center gap-1 text-cat-rotina" title="Data de cumprimento">
              <CheckCircle2 className="h-3 w-3" />
              cumprida em {formatDeadline(task.completedAt)}
            </span>
          )}
          {task.notes && <span className="truncate max-w-[40ch] italic">— {task.notes}</span>}
        </div>
      </div>

      <div className="flex items-center gap-1">
        {completed && (
          <Button variant="ghost" size="icon" onClick={toggle} disabled={pending} title="Reabrir">
            <RotateCcw className="h-4 w-4" />
          </Button>
        )}
        <Button variant="ghost" size="icon" onClick={remove} disabled={pending} title="Excluir">
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
