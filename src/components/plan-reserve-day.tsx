"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarX, Clock, X, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  reserveDay,
  unreserveDay,
  reserveDaysRange,
  reserveHours,
  reserveHoursRange,
  unreserveHours,
} from "@/app/plano/actions";

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

type Reserved = { date: string; reason: string | null };
type ReservedHour = {
  id: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  reason: string | null;
};

function formatBR(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function addMinutes(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + mins;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function diffMin(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}

export function PlanReserveDay({
  reserved,
  reservedHours = [],
  from,
  dias,
  monthISO,
}: {
  reserved: Reserved[];
  reservedHours?: ReservedHour[];
  from: string;
  dias: number;
  monthISO?: string; // "YYYY-MM" do mês exibido — base da visão "só este mês"
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  // Por padrão mostra só as reservas do mês exibido; "Ver todas" + busca por motivo
  // permitem consultar todas as datas reservadas para uma ocasião específica.
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const inMonth = (iso: string) => !monthISO || iso.slice(0, 7) === monthISO;
  const matchReason = (reason: string | null) => !q || (reason ?? "").toLowerCase().includes(q);
  // Com busca ativa, ignora o recorte de mês (procura em todas as datas).
  const visibleReserved = reserved.filter(
    (r) => matchReason(r.reason) && (showAll || q ? true : inMonth(r.date)),
  );
  const visibleHours = reservedHours.filter(
    (r) => matchReason(r.reason) && (showAll || q ? true : inMonth(r.date)),
  );
  const hiddenReserved = reserved.length - visibleReserved.length;
  const hiddenHours = reservedHours.length - visibleHours.length;

  // Reserva de dia inteiro
  const [date, setDate] = useState("");
  const [dateEnd, setDateEnd] = useState("");
  const [reason, setReason] = useState("");

  // Reserva de faixa de horário (single ou em lote)
  const [hDate, setHDate] = useState("");
  const [hDateEnd, setHDateEnd] = useState("");
  const [hStart, setHStart] = useState("");
  const [hEnd, setHEnd] = useState("");
  const [hReason, setHReason] = useState("");
  const [hWeekdays, setHWeekdays] = useState<number[]>([]);

  function toggleWeekday(d: number) {
    setHWeekdays((w) => (w.includes(d) ? w.filter((x) => x !== d) : [...w, d]));
  }

  function addDay() {
    if (!date) return;
    start(async () => {
      if (dateEnd && dateEnd > date) {
        await reserveDaysRange(date, dateEnd, reason, from, dias);
      } else {
        await reserveDay(date, reason, from, dias);
      }
      setDate("");
      setDateEnd("");
      setReason("");
      router.refresh();
    });
  }

  function removeDay(d: string) {
    start(async () => {
      await unreserveDay(d, from, dias);
      router.refresh();
    });
  }

  const hDur = hStart && hEnd ? diffMin(hStart, hEnd) : 0;
  const isBatch = !!hDateEnd && hDateEnd > hDate;
  function addHours() {
    if (!hDate || !hStart || !hEnd || hDur < 5) return;
    start(async () => {
      if (isBatch) {
        await reserveHoursRange(hDate, hDateEnd, hWeekdays, hStart, hDur, hReason, from, dias);
      } else {
        await reserveHours(hDate, hStart, hDur, hReason, from, dias);
      }
      setHDate("");
      setHDateEnd("");
      setHStart("");
      setHEnd("");
      setHReason("");
      setHWeekdays([]);
      router.refresh();
    });
  }

  function removeHours(id: string) {
    start(async () => {
      await unreserveHours(id, from, dias);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4 rounded-lg border border-border bg-background p-4">
      {/* Filtro das reservas exibidas (mês atual vs. todas + busca por motivo) */}
      {(reserved.length > 0 || reservedHours.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Reservas:</span>
          <div className="inline-flex rounded-md border border-border bg-background p-0.5">
            <button
              type="button"
              onClick={() => setShowAll(false)}
              className={
                "rounded px-2 py-0.5 transition-colors " +
                (!showAll ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50")
              }
            >
              Só este mês
            </button>
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className={
                "rounded px-2 py-0.5 transition-colors " +
                (showAll ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50")
              }
            >
              Ver todas
            </button>
          </div>
          <Input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por motivo (ex.: perícia, reunião)"
            className="h-7 w-[220px] text-xs"
          />
          {q && (
            <span className="text-muted-foreground">
              {visibleReserved.length + visibleHours.length} resultado(s) em todas as datas
            </span>
          )}
        </div>
      )}

      {/* Reserva de dia inteiro */}
      <div>
        <div className="mb-3 flex items-center gap-2">
          <CalendarX className="h-4 w-4 text-cat-urgente" />
          <h2 className="text-sm font-semibold">Reservar dia inteiro</h2>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Bloqueie um dia — ou um intervalo (preencha &ldquo;Até&rdquo;) — para folga, viagem ou
          recesso. As tarefas se redistribuem nos dias livres restantes.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">De</label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={pending} className="w-[150px]" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Até (opcional)</label>
            <Input type="date" value={dateEnd} onChange={(e) => setDateEnd(e.target.value)} disabled={pending} className="w-[150px]" />
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="mb-1 block text-xs text-muted-foreground">Motivo (opcional)</label>
            <Input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex: folga, viagem" disabled={pending} />
          </div>
          <Button type="button" size="sm" onClick={addDay} disabled={!date || pending}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {pending ? "..." : "Reservar"}
          </Button>
        </div>
        {visibleReserved.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {visibleReserved.map((r) => (
              <span key={r.date} className="inline-flex items-center gap-1.5 rounded-md border border-cat-urgente/30 bg-cat-urgente/10 px-2.5 py-1 text-xs text-cat-urgente">
                <span className="font-medium tabular-nums">{formatBR(r.date)}</span>
                {r.reason && <span className="text-muted-foreground">— {r.reason}</span>}
                <button type="button" onClick={() => removeDay(r.date)} disabled={pending} title="Liberar dia" className="ml-0.5 rounded hover:bg-cat-urgente/20">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {!showAll && !q && hiddenReserved > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-2 text-xs text-muted-foreground hover:underline"
        >
          + {hiddenReserved} reserva(s) de dia em outros meses — ver todas
        </button>
      )}

      <div className="border-t border-border" />

      {/* Reserva de faixa de horário (reserva parcial) */}
      <div>
        <div className="mb-3 flex items-center gap-2">
          <Clock className="h-4 w-4 text-cat-prazo" />
          <h2 className="text-sm font-semibold">Reservar horário específico</h2>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Bloqueie só uma <strong>faixa de horas</strong> do dia (ex.: 14:00–16:00). O resto do dia
          continua disponível no plano e o motor não agenda tarefas nesse intervalo. Para
          compromissos que <strong>se repetem</strong>, preencha &ldquo;Até&rdquo; e escolha os dias
          da semana — reserva o mesmo horário em lote.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">De (dia)</label>
            <Input type="date" value={hDate} onChange={(e) => setHDate(e.target.value)} disabled={pending} className="w-[150px]" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Até dia (opcional)</label>
            <Input type="date" value={hDateEnd} onChange={(e) => setHDateEnd(e.target.value)} disabled={pending} className="w-[150px]" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Das</label>
            <Input type="time" value={hStart} onChange={(e) => setHStart(e.target.value)} disabled={pending} className="w-[110px]" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Até (hora)</label>
            <Input type="time" value={hEnd} onChange={(e) => setHEnd(e.target.value)} disabled={pending} className="w-[110px]" />
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="mb-1 block text-xs text-muted-foreground">Motivo (opcional)</label>
            <Input type="text" value={hReason} onChange={(e) => setHReason(e.target.value)} placeholder="Ex: reunião, perícia" disabled={pending} />
          </div>
          <Button type="button" size="sm" onClick={addHours} disabled={!hDate || !hStart || !hEnd || hDur < 5 || pending}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {pending ? "..." : isBatch ? "Reservar em lote" : "Reservar"}
          </Button>
        </div>
        {/* Dias da semana (só fazem efeito no lote, quando "Até dia" está preenchido). */}
        {isBatch && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Repetir em:</span>
            {WEEKDAY_SHORT.map((label, d) => {
              const active = hWeekdays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleWeekday(d)}
                  disabled={pending}
                  className={
                    "rounded-full border px-2.5 py-0.5 text-xs transition-colors " +
                    (active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:border-foreground/40")
                  }
                >
                  {label}
                </button>
              );
            })}
            <span className="text-[11px] text-muted-foreground">
              {hWeekdays.length === 0 ? "(nenhum = todos os dias)" : ""}
            </span>
          </div>
        )}
        {hStart && hEnd && hDur < 5 && (
          <p className="mt-1 text-xs text-cat-urgente">O horário final precisa ser depois do inicial.</p>
        )}
        {visibleHours.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {visibleHours.map((r) => (
              <span key={r.id} className="inline-flex items-center gap-1.5 rounded-md border border-cat-prazo/30 bg-cat-prazo/10 px-2.5 py-1 text-xs text-cat-prazo">
                <span className="font-medium tabular-nums">
                  {formatBR(r.date)} · {r.startTime}–{addMinutes(r.startTime, r.durationMinutes)}
                </span>
                {r.reason && <span className="text-muted-foreground">— {r.reason}</span>}
                <button type="button" onClick={() => removeHours(r.id)} disabled={pending} title="Liberar horário" className="ml-0.5 rounded hover:bg-cat-prazo/20">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
        {!showAll && !q && hiddenHours > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="mt-2 block text-xs text-muted-foreground hover:underline"
          >
            + {hiddenHours} reserva(s) de horário em outros meses — ver todas
          </button>
        )}
      </div>
    </div>
  );
}
