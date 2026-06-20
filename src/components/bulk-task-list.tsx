"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, X, CheckSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { TaskRow } from "@/components/task-row";
import { CATEGORIES_ORDER, CATEGORY_META } from "@/lib/categories";
import { bulkDeleteTasks, bulkUpdateTasks, type BulkPatch } from "@/app/tarefas/actions";
import type { Task, TaskCategory } from "@/lib/types";

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "PENDENTE", label: "Pendente" },
  { value: "EM_ANDAMENTO", label: "Em andamento" },
  { value: "AGUARDANDO", label: "Aguardando" },
  { value: "CONCLUIDA", label: "Concluída" },
];

export function BulkTaskList({ tasks }: { tasks: Task[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [deadline, setDeadline] = useState("");
  const [estimate, setEstimate] = useState("");

  const allIds = tasks.map((t) => t.id);
  const selectedIds = allIds.filter((id) => selected.has(id));
  const count = selectedIds.length;
  const allSelected = count > 0 && count === allIds.length;

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  function selectAll(checked: boolean) {
    setSelected(checked ? new Set(allIds) : new Set());
  }
  function clearSelection() {
    setSelected(new Set());
  }

  function applyPatch(patch: BulkPatch) {
    if (!count) return;
    start(async () => {
      await bulkUpdateTasks(selectedIds, patch);
      router.refresh();
    });
  }
  function applyDeadline(clear: boolean) {
    if (!count) return;
    if (!clear && !deadline) return;
    start(async () => {
      await bulkUpdateTasks(selectedIds, { deadline: clear ? null : deadline });
      setDeadline("");
      router.refresh();
    });
  }
  function applyEstimate() {
    const n = Number(estimate);
    if (!count || !n) return;
    start(async () => {
      await bulkUpdateTasks(selectedIds, { estimatedMinutes: n });
      setEstimate("");
      router.refresh();
    });
  }
  function doDelete() {
    if (!count) return;
    if (!confirm(`Excluir ${count} tarefa(s) selecionada(s)? Esta ação não pode ser desfeita.`)) return;
    start(async () => {
      await bulkDeleteTasks(selectedIds);
      clearSelection();
      router.refresh();
    });
  }

  const grouped = new Map(CATEGORIES_ORDER.map((c) => [c, [] as Task[]]));
  for (const t of tasks) grouped.get(t.category as TaskCategory)?.push(t);

  return (
    <div className="space-y-4">
      {/* Barra de seleção/ações em lote */}
      <div className="sticky top-2 z-10 rounded-lg border border-border bg-background/95 p-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={allSelected}
              ref={(el) => {
                if (el) el.indeterminate = count > 0 && !allSelected;
              }}
              onChange={(e) => selectAll(e.target.checked)}
              className="h-4 w-4"
            />
            {count > 0 ? `${count} selecionada(s)` : "Selecionar todas"}
          </label>
          {count > 0 && (
            <button
              type="button"
              onClick={clearSelection}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"
            >
              <X className="h-3 w-3" /> limpar
            </button>
          )}
          <span className="ml-auto" />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={doDelete}
            disabled={!count || pending}
            className="text-cat-urgente hover:bg-cat-urgente/10"
          >
            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
            Excluir{count ? ` (${count})` : ""}
          </Button>
        </div>

        {count > 0 && (
          <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2 border-t border-border pt-3 text-xs">
            <span className="self-center font-medium text-muted-foreground">
              <CheckSquare className="mr-1 inline h-3.5 w-3.5" />
              Editar em lote:
            </span>
            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground">Categoria</span>
              <Select
                value=""
                onChange={(e) => e.target.value && applyPatch({ category: e.target.value as TaskCategory })}
                disabled={pending}
                className="h-8 w-[140px]"
              >
                <option value="">— definir —</option>
                {CATEGORIES_ORDER.map((c) => (
                  <option key={c} value={c}>{CATEGORY_META[c].label}</option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground">Status</span>
              <Select
                value=""
                onChange={(e) => e.target.value && applyPatch({ status: e.target.value as Task["status"] })}
                disabled={pending}
                className="h-8 w-[140px]"
              >
                <option value="">— definir —</option>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </Select>
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground">Prazo</span>
              <div className="flex items-center gap-1">
                <Input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  disabled={pending}
                  className="h-8 w-[140px]"
                />
                <Button type="button" size="sm" variant="outline" onClick={() => applyDeadline(false)} disabled={pending || !deadline}>
                  Aplicar
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground">Estimativa (min)</span>
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={5}
                  max={960}
                  step={5}
                  value={estimate}
                  onChange={(e) => setEstimate(e.target.value)}
                  disabled={pending}
                  className="h-8 w-[90px]"
                  placeholder="ex: 60"
                />
                <Button type="button" size="sm" variant="outline" onClick={applyEstimate} disabled={pending || !estimate}>
                  Aplicar
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground">Manter no dia</span>
              <div className="flex items-center gap-1">
                <Button type="button" size="sm" variant="outline" onClick={() => applyPatch({ fixedDay: true })} disabled={pending}>
                  Sim
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => applyPatch({ fixedDay: false })} disabled={pending}>
                  Não
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Lista agrupada por categoria */}
      <div className="space-y-6">
        {CATEGORIES_ORDER.map((cat) => {
          const list = grouped.get(cat) ?? [];
          if (list.length === 0) return null;
          return (
            <section key={cat}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {CATEGORY_META[cat].label}{" "}
                <span className="font-normal text-muted-foreground/60">({list.length})</span>
              </h2>
              <div className="space-y-1.5">
                {list.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    selected={selected.has(t.id)}
                    onSelectChange={(checked) => toggle(t.id, checked)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
