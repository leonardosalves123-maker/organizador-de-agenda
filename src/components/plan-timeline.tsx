"use client";

import { useRef } from "react";
import Link from "next/link";
import { Pin } from "lucide-react";
import { cn, hhmmToMinutes } from "@/lib/utils";
import { CATEGORY_META, WEEKDAY_LABELS } from "@/lib/categories";
import type { TaskCategory } from "@/lib/types";
import type { PlanSegment } from "@/components/plan-day-card";

// Janela visual: 2h antes do 1º compromisso e 2h depois do último (mais agradável).
const PAD_MIN = 120;

const PX_PER_MIN = 1; // 60min = 60px de altura

type DayBlock = {
  date: Date;
  weekday: number;
  enabled: boolean;
  forbiddenCategories: string[];
  segments: PlanSegment[];
};

type Props = {
  days: DayBlock[];
  workStart: string;
  workEnd: string;
  lunchStart: string;
  lunchEnd: string;
  breaks: { startTime: string; durationMinutes: number }[];
  returnTo?: string; // para onde a edição de uma tarefa deve voltar (ex.: o plano)
};

function fmtDate(d: Date) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(d);
}

function isTodayUTC(d: Date) {
  const now = new Date();
  const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return d.toISOString().slice(0, 10) === todayISO;
}

export function PlanTimeline({ days, workStart, workEnd, lunchStart, lunchEnd, breaks, returnTo }: Props) {
  // Janela [startMin, endMin]: do 1º compromisso − 2h ao último + 2h. Sem
  // compromissos, cai no expediente. Garante 2h de respiro antes/depois.
  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const day of days) {
    for (const s of day.segments) {
      const st = hhmmToMinutes(s.startTime);
      minStart = Math.min(minStart, st);
      maxEnd = Math.max(maxEnd, st + s.minutes);
    }
  }
  const hasTasks = minStart !== Infinity;
  const startMin = hasTasks
    ? Math.max(0, minStart - PAD_MIN)
    : hhmmToMinutes(workStart);
  const endMin = hasTasks
    ? Math.min(24 * 60, maxEnd + PAD_MIN)
    : hhmmToMinutes(workEnd);
  const totalMin = Math.max(60, endMin - startMin);
  const totalPx = totalMin * PX_PER_MIN;

  // Arraste lateral (pan) para ver os dias para os lados.
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });

  function onMouseDown(e: React.MouseEvent) {
    if (e.button !== 0 || !scrollRef.current) return;
    drag.current = {
      active: true,
      startX: e.pageX,
      scrollLeft: scrollRef.current.scrollLeft,
      moved: false,
    };
  }
  function onMouseMove(e: React.MouseEvent) {
    if (!drag.current.active || !scrollRef.current) return;
    const dx = e.pageX - drag.current.startX;
    if (Math.abs(dx) > 3) drag.current.moved = true;
    scrollRef.current.scrollLeft = drag.current.scrollLeft - dx;
  }
  function endDrag() {
    drag.current.active = false;
  }
  // Se houve arraste, suprime o clique (evita abrir a tarefa ao arrastar).
  function onClickCapture(e: React.MouseEvent) {
    if (drag.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      drag.current.moved = false;
    }
  }

  const hours: number[] = [];
  for (let m = Math.ceil(startMin / 60) * 60; m <= endMin; m += 60) hours.push(m);

  const lunchStartM = hhmmToMinutes(lunchStart);
  const lunchEndM = hhmmToMinutes(lunchEnd);

  return (
    <div
      ref={scrollRef}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={endDrag}
      onMouseLeave={endDrag}
      onClickCapture={onClickCapture}
      className="cursor-grab select-none overflow-x-auto rounded-lg border border-border bg-background active:cursor-grabbing"
      title="Arraste para os lados para ver mais dias"
    >
      <div
        className="grid"
        style={{
          gridTemplateColumns: `64px repeat(${days.length}, minmax(140px, 1fr))`,
        }}
      >
        {/* Header row */}
        <div className="border-b border-r border-border bg-muted/50 p-2" />
        {days.map((day) => {
          const isToday = isTodayUTC(day.date);
          return (
            <div
              key={day.date.toISOString()}
              className={cn(
                "border-b border-r border-border p-2 text-center",
                isToday ? "bg-primary/10" : "bg-muted/50",
              )}
            >
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {WEEKDAY_LABELS[day.weekday].slice(0, 3)}
              </div>
              <div className="text-sm font-semibold tabular-nums">{fmtDate(day.date)}</div>
              {!day.enabled && (
                <div className="text-[10px] text-muted-foreground">indisp.</div>
              )}
            </div>
          );
        })}

        {/* Hours column */}
        <div className="border-r border-border" style={{ height: totalPx }}>
          {hours.map((h) => (
            <div
              key={h}
              className="border-b border-border/40 px-2 py-0 text-right text-[10px] font-mono tabular-nums text-muted-foreground"
              style={{ height: 60 * PX_PER_MIN }}
            >
              {String(Math.floor(h / 60)).padStart(2, "0")}:00
            </div>
          ))}
        </div>

        {/* Day columns */}
        {days.map((day) => (
          <div
            key={day.date.toISOString()}
            className={cn(
              "relative border-r border-border",
              !day.enabled && "bg-muted/30 opacity-50",
            )}
            style={{ height: totalPx }}
          >
            {/* Grid de horas */}
            {hours.map((h) => (
              <div
                key={h}
                className="border-b border-border/40"
                style={{ height: 60 * PX_PER_MIN }}
              />
            ))}

            {/* Faixa de almoço — só quando dentro da janela visível */}
            {lunchStartM < endMin && lunchEndM > startMin && (
              <div
                className="absolute left-0 right-0 bg-muted/60 border-y border-border/40"
                style={{
                  top: (Math.max(lunchStartM, startMin) - startMin) * PX_PER_MIN,
                  height: (Math.min(lunchEndM, endMin) - Math.max(lunchStartM, startMin)) * PX_PER_MIN,
                }}
                title="Almoço"
              >
                <div className="px-1 py-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">
                  Almoço
                </div>
              </div>
            )}

            {/* Intervalos */}
            {breaks.map((b, i) => {
              const bs = hhmmToMinutes(b.startTime);
              if (bs < startMin || bs >= endMin) return null;
              return (
                <div
                  key={i}
                  className="absolute left-0 right-0 bg-muted/40 border-y border-border/30"
                  style={{
                    top: (bs - startMin) * PX_PER_MIN,
                    height: b.durationMinutes * PX_PER_MIN,
                  }}
                  title={`Pausa de ${b.durationMinutes}min`}
                />
              );
            })}

            {/* Segmentos (pedaços) das tarefas */}
            {day.segments.map((seg) => {
              const tStart = hhmmToMinutes(seg.startTime);
              if (tStart < startMin || tStart >= endMin) return null;
              const top = (tStart - startMin) * PX_PER_MIN;
              const height = Math.max(20, seg.minutes * PX_PER_MIN - 2);
              const meta = CATEGORY_META[seg.category as TaskCategory];
              const completed = seg.completed;
              return (
                <Link
                  key={seg.id}
                  href={returnTo ? `/tarefas/${seg.taskId}?from=${encodeURIComponent(returnTo)}` : `/tarefas/${seg.taskId}`}
                  className={cn(
                    "absolute left-0.5 right-0.5 overflow-hidden rounded-md border border-white/30 px-1.5 py-1 text-white shadow-sm transition-opacity hover:opacity-90",
                    meta?.color,
                    completed && "opacity-50",
                  )}
                  style={{ top, height }}
                  title={`${seg.startTime} · ${seg.name}${seg.parts > 1 ? ` (parte ${seg.part}/${seg.parts})` : ""}`}
                >
                  <div className="flex items-start gap-1 text-[10px] font-medium leading-tight">
                    {seg.fixedSlot && <Pin className="h-2.5 w-2.5 flex-shrink-0" />}
                    <span className="font-mono tabular-nums opacity-80">{seg.startTime}</span>
                    {seg.parts > 1 && <span className="opacity-80">· {seg.part}/{seg.parts}</span>}
                  </div>
                  <div
                    className={cn(
                      "mt-0.5 line-clamp-2 text-[11px] font-medium leading-tight",
                      completed && "line-through",
                    )}
                  >
                    {seg.name}
                  </div>
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
