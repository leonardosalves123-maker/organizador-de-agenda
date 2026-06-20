"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, Save } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CATEGORIES_ORDER, CATEGORY_META } from "@/lib/categories";
import type { TaskFormState } from "@/app/tarefas/actions";

export type TaskFormValues = {
  name: string;
  category: string;
  estimatedMinutes: number;
  deadline: string; // YYYY-MM-DD
  notes: string;
  fixedDay: boolean;
  startTime?: string | null; // "HH:MM" — audiências/eventos com horário marcado
  taskTypeId?: string | null;
};

// Categorias que aceitam horário marcado (audiências, sustentações = AUDIENCIA;
// atendimentos/eventos = EVENTO).
const TIMED_CATEGORIES = new Set(["AUDIENCIA", "EVENTO"]);

export type SpeciesOption = {
  id: string;
  name: string;
  estimatedMinutes: number;
  category: string;
};

const initial: TaskFormState = { ok: false, message: "" };

export function TaskForm({
  action,
  values,
  submitLabel = "Salvar tarefa",
  showRecurrence = true,
  species = [],
  returnTo = "/tarefas",
}: {
  action: (prev: TaskFormState, formData: FormData) => Promise<TaskFormState>;
  values: TaskFormValues;
  submitLabel?: string;
  showRecurrence?: boolean;
  species?: SpeciesOption[];
  returnTo?: string;
}) {
  const [state, formAction] = useFormState(action, initial);
  const err = state.errors ?? {};

  // Categoria, estimativa e espécie controladas — para a espécie preencher os campos.
  const [category, setCategory] = useState(values.category);
  const [estimate, setEstimate] = useState<number | string>(values.estimatedMinutes);
  const [taskTypeId, setTaskTypeId] = useState<string>(values.taskTypeId ?? "");
  // Horário marcado (audiência/evento). Controlado para acompanhar a categoria.
  const [startTime, setStartTime] = useState<string>(values.startTime ?? "");
  const showTime = TIMED_CATEGORIES.has(category);

  // Consultar/verificar costumam ser tarefas recorrentes (Fase 1: TAREFA, 15min).
  // Quando o nome casa, sugerimos repetição mensal (o usuário ajusta/desliga).
  const [name, setName] = useState(values.name);
  const isCheckTask = /\b(consultar|verificar)\b/i.test(name);
  const [recurrence, setRecurrence] = useState<string>("none");
  const [recTouched, setRecTouched] = useState(false);
  const recValue = recTouched ? recurrence : isCheckTask ? "monthly" : "none";

  function onSpeciesChange(id: string) {
    setTaskTypeId(id);
    const sp = species.find((s) => s.id === id);
    if (sp) {
      setEstimate(sp.estimatedMinutes);
      setCategory(sp.category);
    }
  }

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="returnTo" value={returnTo} />
      <div className="space-y-1.5">
        <Label htmlFor="name">Nome da tarefa</Label>
        <Input
          id="name"
          name="name"
          required
          maxLength={500}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: Finalizar análise do processo nº 0001234-56"
          aria-invalid={Boolean(err.name)}
        />
        {err.name && <p className="text-xs text-cat-urgente">{err.name}</p>}
      </div>

      {species.length > 0 && (
        <div className="space-y-1.5">
          <Label htmlFor="taskTypeId">Espécie de tarefa (opcional)</Label>
          <Select
            id="taskTypeId"
            value={taskTypeId}
            onChange={(e) => onSpeciesChange(e.target.value)}
          >
            <option value="">— nenhuma —</option>
            {species.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.estimatedMinutes}min)
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">
            Escolher uma espécie preenche o tempo estimado e a categoria, e marca a tarefa para as
            métricas.
          </p>
        </div>
      )}
      <input type="hidden" name="taskTypeId" value={taskTypeId} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="category">Categoria</Label>
          <Select id="category" name="category" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES_ORDER.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_META[c].label}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">
            {CATEGORY_META[category as keyof typeof CATEGORY_META]?.description}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="estimatedMinutes">Estimativa (minutos)</Label>
          <Input
            id="estimatedMinutes"
            name="estimatedMinutes"
            type="number"
            min={5}
            max={960}
            step={5}
            required
            value={estimate}
            onChange={(e) => setEstimate(e.target.value)}
          />
          {err.estimatedMinutes && <p className="text-xs text-cat-urgente">{err.estimatedMinutes}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="deadline">Prazo</Label>
          <Input id="deadline" name="deadline" type="date" required defaultValue={values.deadline} aria-invalid={Boolean(err.deadline)} />
          {err.deadline && <p className="text-xs text-cat-urgente">{err.deadline}</p>}
        </div>
      </div>

      {showTime && (
        <div className="rounded-md border border-cat-audiencia/40 bg-cat-audiencia/5 p-3">
          <div className="space-y-1.5">
            <Label htmlFor="startTime">Horário (audiência / sustentação / evento)</Label>
            <Input
              id="startTime"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-40"
            />
            <p className="text-xs text-muted-foreground">
              Defina a hora marcada. O compromisso fica <strong>cravado</strong> nesse dia e horário
              (não é realocado pelo plano). Deixe em branco se ainda não há horário definido.
            </p>
          </div>
        </div>
      )}
      {/* Envia sempre o horário; quando a categoria não usa horário, vai vazio (limpa). */}
      <input type="hidden" name="startTime" value={showTime ? startTime : ""} />

      <div className="space-y-1.5">
        <Label htmlFor="notes">Notas (opcional)</Label>
        <Textarea
          id="notes"
          name="notes"
          maxLength={2000}
          defaultValue={values.notes}
          placeholder="Detalhes, número do processo, observações."
        />
      </div>

      <div className="rounded-md border border-border bg-muted/20 p-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            name="fixedDay"
            defaultChecked={values.fixedDay}
            className="h-4 w-4"
          />
          Manter neste dia (não realocar no plano)
        </label>
        <p className="mt-1 text-xs text-muted-foreground">
          Marque para tarefas, prazos ou audiências que só podem ser feitos na data do prazo — o
          plano não vai antecipá-las para um dia livre. (Requer um prazo definido acima.)
        </p>
      </div>

      {showRecurrence && (
        <div className={cn("rounded-md border p-3", isCheckTask ? "border-primary/40 bg-primary/5" : "border-border")}>
          <p className="mb-2 text-sm font-medium">Recorrência (opcional)</p>
          {isCheckTask && (
            <p className="mb-2 text-xs text-primary">
              Tarefas de <strong>consultar/verificar</strong> costumam ser recorrentes — sugerimos
              repetição mensal. Ajuste a frequência e defina o prazo e a data limite abaixo.
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="recurrence">Repetir</Label>
              <Select
                id="recurrence"
                name="recurrence"
                value={recValue}
                onChange={(e) => {
                  setRecurrence(e.target.value);
                  setRecTouched(true);
                }}
              >
                <option value="none">Não repetir</option>
                <option value="weekday">Todo dia útil (seg–sex)</option>
                <option value="daily">Todo dia</option>
                <option value="weekly">Toda semana</option>
                <option value="biweekly">A cada 15 dias</option>
                <option value="monthly">Todo mês</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="repeatUntil">Repetir até</Label>
              <Input id="repeatUntil" name="repeatUntil" type="date" />
            </div>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Cria uma cópia da tarefa em cada data, a partir do prazo acima até a data limite.
            (Requer prazo e data limite.)
          </p>
        </div>
      )}

      {state.message && !state.ok && (
        <div className="flex items-center gap-2 rounded-md border border-cat-urgente/30 bg-cat-urgente/10 px-3 py-2 text-sm text-cat-urgente">
          <AlertCircle className="h-4 w-4" />
          {state.message}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Link href={returnTo} className={buttonVariants({ variant: "outline" })}>
          Cancelar
        </Link>
        <SubmitButton label={submitLabel} />
      </div>
    </form>
  );
}

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      <Save className="mr-2 h-4 w-4" />
      {pending ? "Salvando..." : label}
    </Button>
  );
}
