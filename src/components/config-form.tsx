"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Plus, Trash2, Save, Check, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, hhmmToMinutes } from "@/lib/utils";
import { CATEGORY_META, CATEGORIES_ORDER, WEEKDAY_LABELS } from "@/lib/categories";
import { Select } from "@/components/ui/select";
import { saveConfig, type ConfigFormState } from "@/app/configuracoes/actions";
import { TIMEZONE_OPTIONS } from "@/lib/tz";
import type { TaskCategory } from "@/lib/types";

type BreakInput = { startTime: string; durationMinutes: number; label: string };

type WeekdayInput = {
  weekday: number;
  enabled: boolean;
  customStart: string;
  customEnd: string;
  forbiddenCategories: TaskCategory[];
  notes: string;
};

export type ConfigInitialData = {
  workStart: string;
  workEnd: string;
  lunchStart: string;
  lunchEnd: string;
  bufferMinutes: number;
  timezone: string;
  breaks: BreakInput[];
  weekdayRules: WeekdayInput[];
};

const initialState: ConfigFormState = { ok: false, message: "" };

export function ConfigForm({ initial }: { initial: ConfigInitialData }) {
  const [state, formAction] = useFormState(saveConfig, initialState);

  const [workStart, setWorkStart] = useState(initial.workStart);
  const [workEnd, setWorkEnd] = useState(initial.workEnd);
  const [lunchStart, setLunchStart] = useState(initial.lunchStart);
  const [lunchEnd, setLunchEnd] = useState(initial.lunchEnd);
  const [bufferMinutes, setBufferMinutes] = useState(initial.bufferMinutes);
  const [timezone, setTimezone] = useState(initial.timezone);
  const [breaks, setBreaks] = useState<BreakInput[]>(initial.breaks);
  const [weekdays, setWeekdays] = useState<WeekdayInput[]>(initial.weekdayRules);

  // Cálculo de capacidade líquida diária (em minutos)
  const grossMinutes = Math.max(0, hhmmToMinutes(workEnd) - hhmmToMinutes(workStart));
  const lunchMinutes = Math.max(0, hhmmToMinutes(lunchEnd) - hhmmToMinutes(lunchStart));
  const breaksMinutes = breaks.reduce((sum, b) => sum + (Number(b.durationMinutes) || 0), 0);
  const netMinutes = Math.max(0, grossMinutes - lunchMinutes - breaksMinutes - bufferMinutes);
  const netHours = Math.floor(netMinutes / 60);
  const netRest = netMinutes % 60;

  function addBreak() {
    setBreaks((b) => [...b, { startTime: "15:00", durationMinutes: 15, label: "" }]);
  }
  function removeBreak(idx: number) {
    setBreaks((b) => b.filter((_, i) => i !== idx));
  }
  function updateBreak(idx: number, patch: Partial<BreakInput>) {
    setBreaks((b) => b.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
  }

  function updateWeekday(idx: number, patch: Partial<WeekdayInput>) {
    setWeekdays((w) => w.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
  }

  function toggleForbidden(idx: number, cat: TaskCategory) {
    setWeekdays((w) =>
      w.map((x, i) => {
        if (i !== idx) return x;
        const has = x.forbiddenCategories.includes(cat);
        return {
          ...x,
          forbiddenCategories: has
            ? x.forbiddenCategories.filter((c) => c !== cat)
            : [...x.forbiddenCategories, cat],
        };
      }),
    );
  }

  return (
    <form action={formAction} className="space-y-6">
      {/* Resumo de capacidade */}
      <div className="rounded-lg border border-border bg-muted/40 p-4">
        <div className="flex items-baseline justify-between">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Capacidade líquida diária
            </p>
            <p className="text-2xl font-semibold tabular-nums">
              {netHours}h {String(netRest).padStart(2, "0")}min
            </p>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <p>
              Bruto: <span className="tabular-nums">{Math.floor(grossMinutes / 60)}h {String(grossMinutes % 60).padStart(2, "0")}min</span>
            </p>
            <p>− almoço {lunchMinutes}min, intervalos {breaksMinutes}min, buffer {bufferMinutes}min</p>
          </div>
        </div>
      </div>

      {/* Horários principais */}
      <Card>
        <CardHeader>
          <CardTitle>Horários de trabalho</CardTitle>
          <CardDescription>Define o seu expediente padrão e a janela de almoço.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="workStart">Início do expediente</Label>
            <Input
              id="workStart"
              name="workStart"
              type="time"
              value={workStart}
              onChange={(e) => setWorkStart(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="workEnd">Encerramento</Label>
            <Input
              id="workEnd"
              name="workEnd"
              type="time"
              value={workEnd}
              onChange={(e) => setWorkEnd(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lunchStart">Início do almoço</Label>
            <Input
              id="lunchStart"
              name="lunchStart"
              type="time"
              value={lunchStart}
              onChange={(e) => setLunchStart(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lunchEnd">Fim do almoço</Label>
            <Input
              id="lunchEnd"
              name="lunchEnd"
              type="time"
              value={lunchEnd}
              onChange={(e) => setLunchEnd(e.target.value)}
              required
            />
          </div>
        </CardContent>
      </Card>

      {/* Intervalos */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <CardTitle>Intervalos curtos</CardTitle>
              <CardDescription>
                Pausas além do almoço (café, alongamento). Subtraem da capacidade líquida.
              </CardDescription>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addBreak}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              Adicionar
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {breaks.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum intervalo configurado.</p>
          )}
          {breaks.map((b, idx) => (
            <div
              key={idx}
              className="grid grid-cols-[110px_110px_1fr_auto] items-end gap-3 rounded-md border border-border p-3"
            >
              <input type="hidden" name={`breaks[${idx}].startTime`} value={b.startTime} />
              <input type="hidden" name={`breaks[${idx}].durationMinutes`} value={b.durationMinutes} />
              <input type="hidden" name={`breaks[${idx}].label`} value={b.label} />
              <div className="space-y-1.5">
                <Label className="text-xs">Horário</Label>
                <Input
                  type="time"
                  value={b.startTime}
                  onChange={(e) => updateBreak(idx, { startTime: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Duração (min)</Label>
                <Input
                  type="number"
                  min={5}
                  max={180}
                  value={b.durationMinutes}
                  onChange={(e) => updateBreak(idx, { durationMinutes: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Rótulo (opcional)</Label>
                <Input
                  placeholder="Ex: Café da tarde"
                  value={b.label}
                  onChange={(e) => updateBreak(idx, { label: e.target.value })}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeBreak(idx)}
                aria-label="Remover intervalo"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Buffer */}
      <Card>
        <CardHeader>
          <CardTitle>Buffer para intercorrências</CardTitle>
          <CardDescription>
            Minutos reservados todo dia para ligações, urgências e imprevistos. Não recebem tarefas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3">
            <Input
              id="bufferMinutes"
              name="bufferMinutes"
              type="number"
              min={0}
              max={240}
              step={5}
              value={bufferMinutes}
              onChange={(e) => setBufferMinutes(Number(e.target.value))}
              className="w-28"
            />
            <span className="text-sm text-muted-foreground">minutos por dia</span>
          </div>
        </CardContent>
      </Card>

      {/* Fuso horário */}
      <Card>
        <CardHeader>
          <CardTitle>Fuso horário</CardTitle>
          <CardDescription>
            Usado para saber a hora &ldquo;agora&rdquo; ao planejar — as tarefas de hoje só são
            distribuídas a partir do horário atual. O servidor roda em UTC, então mantenha seu fuso
            real aqui.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Select
            name="timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full max-w-md"
          >
            {!TIMEZONE_OPTIONS.some((o) => o.value === timezone) && (
              <option value={timezone}>{timezone}</option>
            )}
            {TIMEZONE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {/* Restrições por dia da semana */}
      <Card>
        <CardHeader>
          <CardTitle>Restrições por dia da semana</CardTitle>
          <CardDescription>
            Habilite/desabilite dias, ajuste horários e bloqueie categorias incompatíveis.
            Exemplo: terças com atendimentos das 8h às 12h e tarde reservada — marque{" "}
            <em>Análise</em> e <em>Prazo</em> como proibidas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {weekdays.map((d, idx) => (
            <div
              key={idx}
              className={cn(
                "rounded-md border border-border p-3 transition-opacity",
                !d.enabled && "opacity-60",
              )}
            >
              <input type="hidden" name={`weekday[${idx}].weekday`} value={d.weekday} />
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm font-medium min-w-[180px]">
                  <input
                    type="checkbox"
                    name={`weekday[${idx}].enabled`}
                    checked={d.enabled}
                    onChange={(e) => updateWeekday(idx, { enabled: e.target.checked })}
                    className="h-4 w-4 rounded border-border"
                  />
                  {WEEKDAY_LABELS[d.weekday]}
                </label>
                <div className="flex items-center gap-2">
                  <Label className="text-xs">Início:</Label>
                  <Input
                    type="time"
                    name={`weekday[${idx}].customStart`}
                    value={d.customStart}
                    onChange={(e) => updateWeekday(idx, { customStart: e.target.value })}
                    disabled={!d.enabled}
                    className="w-28"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-xs">Fim:</Label>
                  <Input
                    type="time"
                    name={`weekday[${idx}].customEnd`}
                    value={d.customEnd}
                    onChange={(e) => updateWeekday(idx, { customEnd: e.target.value })}
                    disabled={!d.enabled}
                    className="w-28"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">Categorias proibidas:</span>
                {CATEGORIES_ORDER.map((cat) => {
                  const active = d.forbiddenCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={!d.enabled}
                      onClick={() => toggleForbidden(idx, cat)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                        active
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-muted-foreground hover:border-foreground/40",
                      )}
                    >
                      {CATEGORY_META[cat].label}
                      {active && <Check className="ml-1 inline h-3 w-3" />}
                    </button>
                  );
                })}
                {d.forbiddenCategories.map((cat) => (
                  <input
                    key={cat}
                    type="hidden"
                    name={`weekday[${idx}].forbidden`}
                    value={cat}
                  />
                ))}
              </div>

              <div className="mt-3">
                <Input
                  placeholder="Anotação (ex: manhã atendimentos, tarde pós-atendimento)"
                  name={`weekday[${idx}].notes`}
                  value={d.notes}
                  onChange={(e) => updateWeekday(idx, { notes: e.target.value })}
                  disabled={!d.enabled}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Feedback + submit */}
      {state.message && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
            state.ok
              ? "border-cat-rotina/30 bg-cat-rotina/10 text-cat-rotina"
              : "border-cat-urgente/30 bg-cat-urgente/10 text-cat-urgente",
          )}
        >
          {state.ok ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {state.message}
        </div>
      )}

      <div className="flex justify-end">
        <SubmitButton />
      </div>
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      <Save className="mr-2 h-4 w-4" />
      {pending ? "Salvando..." : "Salvar configurações"}
    </Button>
  );
}
