"use client";

import { useState, useTransition, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, Plus, X, Check } from "lucide-react";
import { CalendarTaskChip } from "@/components/calendar-task-chip";
import { CATEGORY_META } from "@/lib/categories";
import { setTaskStatus, deleteTask } from "@/app/tarefas/actions";
import { moveTaskToDate, setTaskTime } from "@/app/calendario/actions";
import type { TaskCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const DRAG_KEY = "text/plain";
// Categorias com horário hora a hora (audiências e eventos/atendimentos).
const TIMED_CATEGORIES = new Set(["AUDIENCIA", "EVENTO"]);

export type CalTask = {
  id: string;
  name: string;
  category: string;
  startTime: string | null;
  fixedSlot: boolean;
  fixedDay: boolean;
  completed: boolean;
};

export type CalDay = {
  iso: string; // YYYY-MM-DD
  day: number;
  inMonth: boolean;
  isToday: boolean;
  holiday: string | null;
  tasks: CalTask[];
};

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function chipPrefix(t: CalTask) {
  return `${t.startTime ? `${t.startTime} ` : ""}${t.fixedSlot ? "🕐 " : t.fixedDay ? "📌 " : ""}`;
}

function fmtBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function CalendarMonth({ days, backHref = "/calendario" }: { days: CalDay[]; backHref?: string }) {
  const router = useRouter();
  const [openIso, setOpenIso] = useState<string | null>(null);
  const [overIso, setOverIso] = useState<string | null>(null);
  const [, startMove] = useTransition();
  // O dia aberto é sempre derivado dos dados mais recentes (props), para
  // refletir conclusões/exclusões feitas dentro do painel sem fechá-lo.
  const openDay = openIso ? days.find((d) => d.iso === openIso) ?? null : null;

  function handleDrop(e: DragEvent, iso: string) {
    e.preventDefault();
    setOverIso(null);
    const taskId = e.dataTransfer.getData(DRAG_KEY);
    if (!taskId) return;
    startMove(async () => {
      await moveTaskToDate(taskId, iso);
      router.refresh();
    });
  }

  return (
    <>
      <div className="overflow-hidden rounded-lg border border-border bg-background">
        <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-center text-xs font-medium text-muted-foreground">
          {WEEKDAY_SHORT.map((w) => (
            <div key={w} className="py-2">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => (
            <div
              key={d.iso}
              onDragOver={(e) => {
                e.preventDefault();
                if (overIso !== d.iso) setOverIso(d.iso);
              }}
              onDragLeave={() => setOverIso((cur) => (cur === d.iso ? null : cur))}
              onDrop={(e) => handleDrop(e, d.iso)}
              className={cn(
                "min-h-[104px] border-b border-r border-border p-1.5 align-top",
                !d.inMonth && "bg-muted/20 text-muted-foreground/50",
                d.holiday && d.inMonth && "bg-cat-urgente/5",
                d.isToday && "bg-primary/5",
                overIso === d.iso && "ring-2 ring-inset ring-primary",
              )}
            >
              <div className="mb-1 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => setOpenIso(d.iso)}
                  title="Abrir dia (ver, adicionar, editar ou excluir tarefas)"
                  className={cn(
                    "rounded text-xs tabular-nums hover:bg-muted",
                    d.isToday
                      ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground"
                      : "px-1",
                  )}
                >
                  {d.day}
                </button>
                {d.holiday && (
                  <span
                    title={`Feriado: ${d.holiday}`}
                    className="truncate rounded bg-cat-urgente/15 px-1 py-0.5 text-[9px] font-medium leading-tight text-cat-urgente"
                  >
                    {d.holiday}
                  </span>
                )}
              </div>
              <div className="space-y-0.5">
                {d.tasks.slice(0, 4).map((t) => {
                  const meta = CATEGORY_META[t.category as TaskCategory];
                  return (
                    <CalendarTaskChip
                      key={t.id}
                      id={t.id}
                      label={`${chipPrefix(t)}${t.name}`}
                      colorClass={meta?.color}
                      completed={t.completed}
                      from={backHref}
                      draggable
                    />
                  );
                })}
                {d.tasks.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setOpenIso(d.iso)}
                    className="block w-full rounded px-1 text-left text-[10px] text-muted-foreground hover:bg-muted hover:underline"
                  >
                    +{d.tasks.length - 4} mais — ver todas
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {openDay && <DayPanel day={openDay} onClose={() => setOpenIso(null)} backHref={backHref} />}
    </>
  );
}

function DayPanel({ day, onClose, backHref }: { day: CalDay; onClose: () => void; backHref: string }) {
  const router = useRouter();
  const fromParam = `?from=${encodeURIComponent(backHref)}`;
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, start] = useTransition();

  function toggle(t: CalTask) {
    setPendingId(t.id);
    start(async () => {
      await setTaskStatus(t.id, t.completed ? "PENDENTE" : "CONCLUIDA");
      router.refresh();
      setPendingId(null);
    });
  }

  function remove(t: CalTask) {
    if (
      !confirm(
        `Excluir a tarefa "${t.name}"? Esta ação não pode ser desfeita e remove a tarefa do calendário, da lista e do plano.`,
      )
    )
      return;
    setPendingId(t.id);
    start(async () => {
      await deleteTask(t.id);
      router.refresh();
      setPendingId(null);
    });
  }

  function changeTime(t: CalTask, value: string) {
    setPendingId(t.id);
    start(async () => {
      await setTaskTime(t.id, value || null, day.iso);
      router.refresh();
      setPendingId(null);
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="max-h-[80vh] w-full max-w-lg overflow-hidden rounded-lg border border-border bg-background shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border p-4">
          <div>
            <h2 className="text-base font-semibold">{fmtBR(day.iso)}</h2>
            <p className="text-xs text-muted-foreground">
              {day.tasks.length} tarefa(s) neste dia
              {day.holiday ? ` · Feriado: ${day.holiday}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-4">
          {day.tasks.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhuma tarefa neste dia.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {day.tasks.map((t) => {
                const meta = CATEGORY_META[t.category as TaskCategory];
                const busy = pendingId === t.id;
                return (
                  <li
                    key={t.id}
                    className={cn(
                      "flex items-center gap-2 rounded-md border border-border p-2",
                      busy && "opacity-50",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggle(t)}
                      disabled={busy}
                      title={t.completed ? "Reabrir (marcar pendente)" : "Concluir"}
                      className={cn(
                        "flex h-5 w-5 flex-shrink-0 items-center justify-center rounded border",
                        t.completed
                          ? "border-cat-rotina bg-cat-rotina/20 text-cat-rotina"
                          : "border-border hover:bg-muted",
                      )}
                    >
                      {t.completed && <Check className="h-3.5 w-3.5" />}
                    </button>
                    <span className={cn("h-2 w-2 flex-shrink-0 rounded-full", meta?.color)} />
                    <span
                      className={cn(
                        "flex-1 truncate text-sm",
                        t.completed && "text-muted-foreground line-through",
                      )}
                      title={`${chipPrefix(t)}${t.name}`}
                    >
                      {chipPrefix(t)}
                      {t.name}
                    </span>
                    {TIMED_CATEGORIES.has(t.category) && (
                      <input
                        type="time"
                        value={t.startTime ?? ""}
                        onChange={(e) => changeTime(t, e.target.value)}
                        disabled={busy}
                        title="Horário (audiência/evento)"
                        className="h-7 rounded border border-border bg-background px-1 text-xs tabular-nums"
                      />
                    )}
                    <Link
                      href={`/tarefas/${t.id}${fromParam}`}
                      title="Editar"
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => remove(t)}
                      disabled={busy}
                      title="Excluir"
                      className="rounded p-1 text-muted-foreground hover:bg-cat-urgente/10 hover:text-cat-urgente"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-border p-3">
          <Link
            href={`/tarefas/nova?prazo=${day.iso}&from=${encodeURIComponent(backHref)}`}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-muted"
          >
            <Plus className="h-4 w-4" />
            Adicionar tarefa neste dia
          </Link>
        </div>
      </div>
    </div>
  );
}
