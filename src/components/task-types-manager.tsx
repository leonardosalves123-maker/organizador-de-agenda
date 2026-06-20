"use client";

import { useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Pencil, Check, AlertCircle, Power } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CATEGORIES_ORDER, CATEGORY_META } from "@/lib/categories";
import {
  createTaskType,
  updateTaskType,
  deleteTaskType,
  toggleTaskTypeActive,
  type SpeciesFormState,
} from "@/app/especies/actions";

export type SpeciesRow = {
  id: string;
  name: string;
  estimatedMinutes: number;
  category: string;
  isAnalysis: boolean;
  keywords: string;
  active: boolean;
  taskCount: number;
};

function CategoryOptions() {
  return (
    <>
      {CATEGORIES_ORDER.map((c) => (
        <option key={c} value={c}>
          {CATEGORY_META[c].label}
        </option>
      ))}
    </>
  );
}

export function TaskTypesManager({ species }: { species: SpeciesRow[] }) {
  const [state, formAction] = useFormState<SpeciesFormState, FormData>(createTaskType, null);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-background p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Plus className="h-4 w-4" /> Adicionar espécie
        </h2>
        <form action={formAction} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1 lg:col-span-2">
              <Label htmlFor="name">Nome</Label>
              <Input id="name" name="name" required minLength={2} placeholder="Ex: Réplica" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="estimatedMinutes">Tempo (min)</Label>
              <Input id="estimatedMinutes" name="estimatedMinutes" type="number" min={5} max={960} step={5} required defaultValue={60} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="category">Categoria padrão</Label>
              <Select id="category" name="category" defaultValue="PRAZO">
                <CategoryOptions />
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="keywords">Palavras-chave (para casar na importação)</Label>
            <Input id="keywords" name="keywords" placeholder="ex: replica, réplica, tréplica" />
            <p className="text-xs text-muted-foreground">
              Separe por vírgula. Ao importar um PDF, se o nome da tarefa contiver uma destas palavras, a
              espécie é aplicada (tempo + categoria).
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" name="isAnalysis" className="h-4 w-4" />
            É análise (agenda de manhã, alta energia)
          </label>
          {state && (
            <div
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm",
                state.ok
                  ? "border border-cat-rotina/30 bg-cat-rotina/10 text-cat-rotina"
                  : "border border-cat-urgente/30 bg-cat-urgente/10 text-cat-urgente",
              )}
            >
              {state.ok ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
              {state.message}
            </div>
          )}
          <CreateButton />
        </form>
      </div>

      <div className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Espécies cadastradas ({species.length})
        </h2>
        {species.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            Nenhuma espécie ainda. Cadastre as atividades recorrentes do escritório acima.
          </p>
        ) : (
          species.map((s) => <SpeciesCard key={s.id} species={s} />)
        )}
      </div>
    </div>
  );
}

function CreateButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" disabled={pending}>
      <Plus className="mr-1.5 h-3.5 w-3.5" />
      {pending ? "Criando..." : "Criar espécie"}
    </Button>
  );
}

function SpeciesCard({ species: s }: { species: SpeciesRow }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  function toggle() {
    start(async () => {
      await toggleTaskTypeActive(s.id, !s.active);
      router.refresh();
    });
  }
  function remove() {
    if (!confirm(`Excluir a espécie "${s.name}"? As tarefas existentes apenas perdem a marcação (não são apagadas).`)) return;
    start(async () => {
      await deleteTaskType(s.id);
      router.refresh();
    });
  }

  return (
    <div className={cn("rounded-lg border border-border bg-background p-3", !s.active && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn("h-2.5 w-2.5 flex-shrink-0 rounded-full", CATEGORY_META[s.category as keyof typeof CATEGORY_META]?.color)} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{s.name}</span>
            {!s.active && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">inativa</span>}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {CATEGORY_META[s.category as keyof typeof CATEGORY_META]?.label}
            {s.isAnalysis ? " · 🌅 análise" : ""} · {s.estimatedMinutes}min · {s.taskCount} tarefa(s)
            {s.keywords ? ` · 🔑 ${s.keywords}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing((v) => !v)} disabled={pending}>
            <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={toggle} disabled={pending} title={s.active ? "Desativar" : "Ativar"}>
            <Power className="mr-1 h-3.5 w-3.5" /> {s.active ? "Desativar" : "Ativar"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={remove} disabled={pending} className="text-cat-urgente hover:bg-cat-urgente/10">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {editing && (
        <form
          action={async (fd) => {
            const res = await updateTaskType(s.id, fd);
            setMsg(res?.message ?? null);
            if (res?.ok) {
              setEditing(false);
              router.refresh();
            }
          }}
          className="mt-3 grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="space-y-1 lg:col-span-2">
            <Label className="text-xs">Nome</Label>
            <Input name="name" required minLength={2} defaultValue={s.name} className="h-8" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Tempo (min)</Label>
            <Input name="estimatedMinutes" type="number" min={5} max={960} step={5} required defaultValue={s.estimatedMinutes} className="h-8" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Categoria</Label>
            <Select name="category" defaultValue={s.category} className="h-8">
              <CategoryOptions />
            </Select>
          </div>
          <div className="space-y-1 lg:col-span-3">
            <Label className="text-xs">Palavras-chave</Label>
            <Input name="keywords" defaultValue={s.keywords} className="h-8" placeholder="ex: replica, réplica" />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs lg:col-span-4">
            <input type="checkbox" name="isAnalysis" defaultChecked={s.isAnalysis} className="h-3.5 w-3.5" />
            É análise (agenda de manhã, alta energia)
          </label>
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm">Salvar</Button>
            {msg && <span className="text-xs text-cat-urgente">{msg}</span>}
          </div>
        </form>
      )}
    </div>
  );
}
