"use client";

import { useState, useTransition } from "react";
import { CalendarClock, ArrowRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { capacityUntil, type CapacityUntilResult } from "@/app/plano/actions";

function fmtH(min: number): string {
  const neg = min < 0;
  const a = Math.abs(min);
  const h = Math.floor(a / 60);
  const m = a % 60;
  const s = h === 0 ? `${m}min` : m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  return neg ? `−${s}` : s;
}

function fmtBR(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

// "Quantas horas tenho até tal data?" — capacidade livre vs demanda com prazo
// até a data escolhida. Ajuda a saber se dá para cumprir a agenda no prazo.
export function PlanCapacityUntil() {
  const [date, setDate] = useState("");
  const [res, setRes] = useState<CapacityUntilResult | null>(null);
  const [pending, start] = useTransition();

  function check() {
    if (!date) return;
    start(async () => {
      const r = await capacityUntil(date);
      setRes(r);
    });
  }

  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <div className="mb-3 flex items-center gap-2">
        <CalendarClock className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">Horas disponíveis até uma data</h2>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Escolha uma data e veja quantas horas <strong>livres</strong> você tem de hoje até lá e
        quanta <strong>demanda</strong> (tarefas com prazo até a data) precisa caber nesse tempo.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="mb-1 block text-xs text-muted-foreground">Até</label>
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            disabled={pending}
            className="w-[160px]"
          />
        </div>
        <Button type="button" size="sm" onClick={check} disabled={!date || pending}>
          <ArrowRight className="mr-1.5 h-3.5 w-3.5" />
          {pending ? "Calculando..." : "Calcular"}
        </Button>
      </div>

      {res && !res.ok && (
        <p className="mt-3 text-sm text-cat-urgente">{res.message}</p>
      )}

      {res && res.ok && (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-muted-foreground">
            De {fmtBR(res.fromISO)} até {fmtBR(res.untilISO)} · {res.workDays} dia(s) útil/úteis
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Capacidade" value={fmtH(res.capacityMinutes)} />
            <Stat label="Já planejado" value={fmtH(res.committedMinutes)} />
            <Stat
              label="Livres"
              value={fmtH(res.freeMinutes)}
              tone={res.freeMinutes < 0 ? "bad" : "good"}
            />
            <Stat label="Demanda c/ prazo" value={fmtH(res.demandMinutes)} />
          </div>
          {(() => {
            // Veredito: a demanda com prazo até a data cabe na capacidade livre?
            const fits = res.demandMinutes <= res.freeMinutes;
            const gap = res.demandMinutes - res.freeMinutes;
            return (
              <div
                className={
                  "rounded-md border px-3 py-2 text-sm " +
                  (fits
                    ? "border-cat-rotina/30 bg-cat-rotina/10 text-cat-rotina"
                    : "border-cat-urgente/30 bg-cat-urgente/10 text-cat-urgente")
                }
              >
                {fits ? (
                  <>
                    ✓ Dá para cumprir: sobram <strong>{fmtH(res.freeMinutes - res.demandMinutes)}</strong> de
                    folga até {fmtBR(res.untilISO)}.
                  </>
                ) : (
                  <>
                    ⚠️ Faltam <strong>{fmtH(gap)}</strong> para encaixar a demanda com prazo até{" "}
                    {fmtBR(res.untilISO)}. Considere antecipar tarefas, abrir mais horas ou renegociar
                    prazos.
                  </>
                )}
                {res.pendingUnplannedMinutes > 0 && (
                  <span className="mt-1 block text-xs opacity-80">
                    {fmtH(res.pendingUnplannedMinutes)} dessa demanda ainda não está alocada no plano.
                  </span>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-md border border-border bg-muted/20 p-2.5">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div
        className={
          "mt-0.5 text-lg font-semibold tabular-nums " +
          (tone === "bad" ? "text-cat-urgente" : tone === "good" ? "text-cat-rotina" : "")
        }
      >
        {value}
      </div>
    </div>
  );
}
