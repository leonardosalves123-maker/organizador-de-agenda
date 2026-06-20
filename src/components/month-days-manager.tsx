"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarX, Plus, Trash2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { markNonWorkingDay, unmarkNonWorkingDay } from "@/app/plano/actions";

export type MarkedDay = { dateISO: string; reducesHours: boolean; reason: string | null };
export type NationalHoliday = { dateISO: string; name: string };

function fmtBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

// Gerencia, direto na aba Tarefas, os dias especiais do mês:
//  - dias NÃO ÚTEIS que descontam das horas (feriado municipal, ponto facultativo);
//  - compromissos/folgas reservando o DIA INTEIRO (não descontam, compensados).
// Reaproveita as reservas de dia (DayConfig), então também reflete no Plano.
export function MonthDaysManager({
  monthISO,
  defaultDate,
  days,
  holidays,
}: {
  monthISO: string | null;
  defaultDate: string; // data inicial sugerida (YYYY-MM-DD)
  days: MarkedDay[];
  holidays: NationalHoliday[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [date, setDate] = useState(defaultDate);
  const [reason, setReason] = useState("");
  const [reduces, setReduces] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const CAP = 8; // mostra só os primeiros; "ver mais" revela o resto

  function add() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErr("Escolha uma data válida.");
      return;
    }
    setErr(null);
    start(async () => {
      const res = await markNonWorkingDay(date, reduces, reason.trim());
      if (!res.ok) {
        setErr(res.message ?? "Não foi possível salvar.");
        return;
      }
      setReason("");
      router.refresh();
    });
  }

  function remove(dateISO: string) {
    start(async () => {
      await unmarkNonWorkingDay(dateISO);
      router.refresh();
    });
  }

  // Alterna se o dia DESCONTA ou não das horas do mês (reaproveita o upsert).
  function toggleDeduct(d: MarkedDay) {
    start(async () => {
      await markNonWorkingDay(d.dateISO, !d.reducesHours, d.reason ?? "");
      router.refresh();
    });
  }

  const sortedDays = [...days].sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  const visibleDays = showAll ? sortedDays : sortedDays.slice(0, CAP);
  const hiddenDays = sortedDays.length - visibleDays.length;

  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
        <CalendarX className="h-4 w-4 text-primary" /> Dias não úteis e compromissos do mês
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Marque um <strong>feriado municipal / ponto facultativo / recesso</strong> (desconta das horas
        do mês) ou um <strong>compromisso reservando o dia inteiro</strong> (não desconta — é
        compensado). Clique no selo <strong>desconta/não desconta</strong> para alternar. A lista
        mostra os dias deste mês <strong>e dos próximos</strong> (não somem). O Plano recalcula.
      </p>

      {/* Formulário de inclusão */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="nwd-date" className="text-xs">Data</Label>
          <Input
            id="nwd-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            disabled={pending}
            className="h-9 w-[150px]"
          />
        </div>
        <div className="min-w-[160px] flex-1 space-y-1">
          <Label htmlFor="nwd-reason" className="text-xs">Motivo (opcional)</Label>
          <Input
            id="nwd-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={pending}
            placeholder="Ex: Feriado municipal de Avaré"
            maxLength={120}
            className="h-9"
          />
        </div>
        <label className="flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 text-xs">
          <input
            type="checkbox"
            checked={reduces}
            onChange={(e) => setReduces(e.target.checked)}
            disabled={pending}
            className="h-3.5 w-3.5"
          />
          Descontar das horas do mês
        </label>
        <Button type="button" size="sm" onClick={add} disabled={pending} className="h-9">
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Adicionar
        </Button>
      </div>
      {err && <p className="mt-2 text-xs text-cat-urgente">{err}</p>}

      {/* Lista de dias marcados pelo usuário */}
      {sortedDays.length > 0 && (
        <ul className="mt-3 flex flex-wrap items-center gap-2">
          {visibleDays.map((d) => (
            <li
              key={d.dateISO}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs",
                d.reducesHours ? "border-cat-urgente/40 bg-cat-urgente/5" : "border-border bg-muted/30",
              )}
            >
              <span className="font-medium tabular-nums">{fmtBR(d.dateISO)}</span>
              {d.reason && <span className="text-muted-foreground">· {d.reason}</span>}
              <button
                type="button"
                onClick={() => toggleDeduct(d)}
                disabled={pending}
                title={d.reducesHours ? "Desconta das horas — clique para NÃO descontar" : "Não desconta — clique para descontar das horas"}
                className={cn(
                  "rounded px-1 py-0.5 text-[10px] font-medium transition-colors",
                  d.reducesHours ? "bg-cat-urgente/15 text-cat-urgente hover:bg-cat-urgente/25" : "bg-muted text-muted-foreground hover:bg-muted/70",
                )}
              >
                {d.reducesHours ? "desconta ✎" : "não desconta ✎"}
              </button>
              <button
                type="button"
                onClick={() => remove(d.dateISO)}
                disabled={pending}
                title="Remover"
                className="text-muted-foreground hover:text-cat-urgente"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </li>
          ))}
          {hiddenDays > 0 && (
            <li>
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
              >
                ver mais {hiddenDays}
              </button>
            </li>
          )}
          {showAll && sortedDays.length > CAP && (
            <li>
              <button
                type="button"
                onClick={() => setShowAll(false)}
                className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
              >
                ver menos
              </button>
            </li>
          )}
        </ul>
      )}

      {/* Feriados nacionais do mês (automáticos, só leitura) */}
      {holidays.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Info className="h-3.5 w-3.5" /> Feriados nacionais (automáticos):</span>
          {holidays
            .slice()
            .sort((a, b) => a.dateISO.localeCompare(b.dateISO))
            .map((h) => (
              <span key={h.dateISO} className="rounded bg-muted px-1.5 py-0.5">
                {fmtBR(h.dateISO)} · {h.name}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}
