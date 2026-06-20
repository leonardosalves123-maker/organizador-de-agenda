"use client";

import { useState, useTransition, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Pin, PinOff, Check, GripVertical, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { CategoryBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WEEKDAY_LABELS } from "@/lib/categories";
import { togglePin, moveTaskToDay, setDayWorkable, unreserveDay } from "@/app/plano/actions";
import { setTaskStatus } from "@/app/tarefas/actions";
import type { TaskCategory } from "@/lib/types";

const DRAG_KEY = "text/plain";

// Um segmento (pedaço) de uma tarefa alocado num dia. Tarefas inteiras = 1 pedaço.
export type PlanSegment = {
  id: string;
  taskId: string;
  name: string;
  category: string;
  startTime: string;
  minutes: number;
  part: number;
  parts: number;
  completed: boolean;
  fixedSlot: boolean;
  fixedDay: boolean;
};

function formatDuration(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

function addMinutes(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + mins;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export type PlanDayProps = {
  date: Date;
  dateISO: string;
  from: string;
  dias: number;
  weekday: number;
  enabled: boolean;
  blockedReason?: string | null;
  liberatedHoliday?: string | null;
  manuallyWorkable?: boolean; // dia liberado para trabalho mesmo sem expediente
  capacityMinutes: number;
  allocatedMinutes: number;
  // Minutos ainda NÃO concluídos no dia (o que falta dedicar). Diminui conforme
  // as tarefas são marcadas como concluídas.
  remainingMinutes: number;
  forbiddenCategories: string[];
  segments: PlanSegment[];
  workEnd?: string; // fim do expediente — tarefas a partir daqui são "hora extra"
  returnTo?: string; // para onde a edição de uma tarefa deve voltar (ex.: o plano)
};

function toMinutes(hhmm: string | null): number {
  if (!hhmm) return -1;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function PlanDayCard({
  date,
  dateISO,
  from,
  dias,
  weekday,
  enabled,
  blockedReason,
  liberatedHoliday,
  manuallyWorkable,
  capacityMinutes,
  allocatedMinutes,
  remainingMinutes,
  forbiddenCategories,
  segments,
  workEnd,
  returnTo,
}: PlanDayProps) {
  const router = useRouter();
  const [isOver, setIsOver] = useState(false);
  const [moving, startMove] = useTransition();
  // Mostra no máximo 6 compromissos por dia; "ver mais" expande o quadro.
  const [expanded, setExpanded] = useState(false);
  const overloaded = capacityMinutes > 0 && allocatedMinutes > capacityMinutes;
  const overMin = Math.max(0, allocatedMinutes - capacityMinutes);
  const workEndMin = toMinutes(workEnd ?? null);

  const dateLabel = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(date);

  const now = new Date();
  const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const isToday = date.toISOString().slice(0, 10) === todayISO;
  const sorted = [...segments].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const usage = capacityMinutes > 0 ? Math.min(100, (allocatedMinutes / capacityMinutes) * 100) : 0;

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setIsOver(false);
    const taskId = e.dataTransfer.getData(DRAG_KEY);
    if (!taskId) return;
    startMove(async () => {
      await moveTaskToDay(taskId, dateISO, from, dias);
      router.refresh();
    });
  }

  // Dia reservado pelo usuário (gerido na lista de reservas, não aqui).
  const isReserved = !!blockedReason && blockedReason.startsWith("Reservado");
  function workDay() {
    startMove(async () => {
      await setDayWorkable(dateISO, from, dias);
      router.refresh();
    });
  }
  function revertToOff() {
    startMove(async () => {
      await unreserveDay(dateISO, from, dias);
      router.refresh();
    });
  }

  return (
    <Card
      onDragOver={(e) => {
        e.preventDefault();
        if (!isOver) setIsOver(true);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={handleDrop}
      className={cn(
        !enabled && "opacity-50",
        isToday && "ring-1 ring-primary",
        overloaded && "ring-2 ring-cat-urgente",
        isOver && "ring-2 ring-cat-prazo",
        moving && "opacity-60",
      )}
    >
      <CardHeader className="flex-row items-baseline justify-between gap-2 pb-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            {WEEKDAY_LABELS[weekday]}
          </div>
          <div className="text-lg font-semibold tabular-nums">
            {dateLabel}
            {isToday && (
              <span className="ml-2 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                hoje
              </span>
            )}
          </div>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          {enabled ? (
            <>
              <div className={cn("tabular-nums", overloaded && "font-semibold text-cat-urgente")}>
                {formatDuration(allocatedMinutes)} / {formatDuration(capacityMinutes)}
              </div>
              <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full transition-all",
                    overloaded
                      ? "bg-cat-urgente"
                      : usage < 70
                        ? "bg-cat-rotina"
                        : usage < 100
                          ? "bg-cat-prazo"
                          : "bg-cat-urgente",
                  )}
                  style={{ width: `${overloaded ? 100 : usage}%` }}
                />
              </div>
              {/* Quanto ainda falta dedicar (diminui ao concluir tarefas). */}
              {allocatedMinutes > 0 && (
                <div className="mt-1 tabular-nums text-[11px]">
                  {remainingMinutes > 0 ? (
                    <span className="font-medium text-foreground">
                      Faltam {formatDuration(remainingMinutes)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 font-medium text-cat-rotina">
                      <Check className="h-3 w-3" /> Dia concluído
                    </span>
                  )}
                </div>
              )}
              {overloaded && (
                <div className="mt-1 inline-flex items-center gap-1 rounded bg-cat-urgente/15 px-1.5 py-0.5 text-[10px] font-semibold text-cat-urgente">
                  <AlertTriangle className="h-3 w-3" />
                  Sobrecarga +{formatDuration(overMin)}
                </div>
              )}
              {manuallyWorkable && (
                <div className="mt-1 flex flex-col items-end gap-0.5">
                  <span className="text-[10px] text-muted-foreground">
                    {liberatedHoliday ? `Feriado liberado: ${liberatedHoliday}` : "Dia liberado (sem expediente)"}
                  </span>
                  <button
                    type="button"
                    onClick={revertToOff}
                    disabled={moving}
                    className="rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-cat-urgente hover:bg-muted"
                  >
                    Voltar para folga
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-end gap-1">
              {/* Mesmo sem expediente, aponta as horas a dedicar quando há tarefas
                  no dia (ex.: "manter no dia", audiência cravada, item arrastado). */}
              {remainingMinutes > 0 ? (
                <div className="tabular-nums font-semibold text-cat-urgente">
                  {formatDuration(remainingMinutes)} a dedicar
                </div>
              ) : allocatedMinutes > 0 ? (
                <div className="inline-flex items-center gap-0.5 tabular-nums font-medium text-cat-rotina">
                  <Check className="h-3 w-3" /> Concluído
                </div>
              ) : null}
              <span className="text-xs font-medium text-muted-foreground">
                {blockedReason ?? "Sem expediente"}
              </span>
              {!isReserved && (
                <button
                  type="button"
                  onClick={workDay}
                  disabled={moving}
                  className="rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted"
                >
                  Trabalhar neste dia
                </button>
              )}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {forbiddenCategories.length > 0 && (
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
            Proibido neste dia: {forbiddenCategories.join(", ")}
          </div>
        )}
        {overloaded && (
          <div className="rounded-md border border-cat-urgente/30 bg-cat-urgente/10 px-2 py-1.5 text-[11px] leading-snug text-cat-urgente">
            Este dia excede a capacidade em <strong>{formatDuration(overMin)}</strong>. Para cumprir o
            prazo seria preciso fazer horas extras ou realocar tarefas por prioridade.
          </div>
        )}
        {sorted.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground italic">Sem tarefas alocadas.</p>
        ) : (
          <>
            {(expanded ? sorted : sorted.slice(0, 6)).map((seg) => (
              <PlanSegmentRow key={seg.id} seg={seg} extra={workEndMin >= 0 && toMinutes(seg.startTime) >= workEndMin} returnTo={returnTo} />
            ))}
            {sorted.length > 6 && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="w-full rounded-md border border-dashed border-border py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
              >
                {expanded ? "Ver menos" : `Ver mais (+${sorted.length - 6})`}
              </button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function PlanSegmentRow({ seg, extra = false, returnTo }: { seg: PlanSegment; extra?: boolean; returnTo?: string }) {
  const [pending, start] = useTransition();
  const end = addMinutes(seg.startTime, seg.minutes);
  const completed = seg.completed;
  const fractioned = seg.parts > 1;

  function toggleComplete() {
    start(() => setTaskStatus(seg.taskId, completed ? "PENDENTE" : "CONCLUIDA"));
  }
  function togglePinned() {
    start(() => togglePin(seg.taskId, !seg.fixedSlot));
  }

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_KEY, seg.taskId);
        e.dataTransfer.effectAllowed = "move";
      }}
      title="Arraste para outro dia"
      className={cn(
        "flex items-start gap-1.5 rounded-md border border-border/60 bg-muted/20 p-2 transition-opacity",
        "cursor-grab active:cursor-grabbing",
        extra && "border-cat-urgente/40 bg-cat-urgente/5",
        completed && "opacity-60",
      )}
    >
      <GripVertical className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-muted-foreground/40" />
      <button
        type="button"
        onClick={toggleComplete}
        disabled={pending}
        aria-label={completed ? "Marcar como pendente" : "Marcar como concluída"}
        className={cn(
          "mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-colors",
          completed
            ? "border-cat-rotina bg-cat-rotina text-white"
            : "border-border hover:border-foreground/50",
        )}
      >
        {completed && <Check className="h-2.5 w-2.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-mono tabular-nums text-muted-foreground">
            {seg.startTime} – {end}
          </span>
          {fractioned && (
            <span className="rounded bg-primary/10 px-1 py-0.5 text-[9px] font-medium text-primary">
              parte {seg.part}/{seg.parts}
            </span>
          )}
        </div>
        <Link
          href={returnTo ? `/tarefas/${seg.taskId}?from=${encodeURIComponent(returnTo)}` : `/tarefas/${seg.taskId}`}
          className={cn("block truncate text-sm font-medium hover:underline", completed && "line-through")}
        >
          {seg.name}
        </Link>
        <div className="mt-0.5 flex items-center gap-1.5">
          <CategoryBadge category={seg.category as TaskCategory} className="text-[10px]" />
          {extra && (
            <span className="inline-flex items-center gap-0.5 rounded bg-cat-urgente/15 px-1 py-0.5 text-[9px] font-semibold text-cat-urgente">
              <AlertTriangle className="h-2.5 w-2.5" /> hora extra
            </span>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={togglePinned}
        disabled={pending}
        title={seg.fixedSlot ? "Desafixar (deixar reagendar)" : "Fixar neste horário"}
        className={cn(
          "rounded p-1 transition-colors",
          seg.fixedSlot ? "text-primary" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {seg.fixedSlot ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
