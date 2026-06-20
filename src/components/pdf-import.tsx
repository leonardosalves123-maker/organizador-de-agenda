"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Upload, FileText, AlertCircle, Check, Trash2, Save } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { CATEGORIES_ORDER, CATEGORY_META } from "@/lib/categories";
import { previewPdf, type PreviewTask } from "@/app/tarefas/importar/actions";
import { bulkCreateTasks } from "@/app/tarefas/actions";
import type { TaskCategory, TaskStatus } from "@/lib/types";

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "PENDENTE", label: "Pendente" },
  { value: "EM_ANDAMENTO", label: "Em andamento" },
  { value: "AGUARDANDO", label: "Aguardando" },
  { value: "CONCLUIDA", label: "Concluída" },
];

// origDeadline = prazo lido do PDF (para detectar quando o usuário o alterou);
// edited = o usuário mexeu nos dados desta linha (aplica mesmo em tarefa existente).
type Row = PreviewTask & { include: boolean; fixedDay: boolean; origDeadline: string | null; edited: boolean };

export function PdfImport() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [pages, setPages] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewing, startPreview] = useTransition();
  const [importing, startImport] = useTransition();
  // Sobrepor: quando ligado, atos já cadastrados são ATUALIZADOS com os dados do
  // import (em vez de mantidos intactos). Padrão desligado.
  const [overwrite, setOverwrite] = useState(false);

  function toggleOverwrite(value: boolean) {
    setOverwrite(value);
    // Liga/desliga a inclusão das linhas que já existem conforme a opção.
    setRows((r) => (r ? r.map((x) => (x.exists ? { ...x, include: value } : x)) : r));
  }

  async function handlePreview() {
    if (!file) return;
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    startPreview(async () => {
      const res = await previewPdf(fd);
      if (!res.ok) {
        setError(res.message);
        setRows(null);
        return;
      }
      // Reimportação: tarefas que JÁ existem entram desmarcadas (não serão
      // re-adicionadas nem alteradas). Só as novas vêm marcadas por padrão.
      setRows(res.tasks.map((t) => ({ ...t, include: !t.exists, fixedDay: false, origDeadline: t.deadline, edited: false })));
      setPages(res.pages);
    });
  }

  function update(idx: number, patch: Partial<Row>) {
    // Editar qualquer DADO (não a seleção) de uma tarefa existente marca a linha
    // para ser aplicada na importação (ex.: novo prazo), mesmo sem "sobrepor".
    const isDataEdit = Object.keys(patch).some((k) => k !== "include" && k !== "edited");
    setRows((r) =>
      r ? r.map((x, i) => (i === idx ? { ...x, ...patch, edited: x.exists && isDataEdit ? true : x.edited } : x)) : r,
    );
  }

  function remove(idx: number) {
    setRows((r) => (r ? r.filter((_, i) => i !== idx) : r));
  }

  function selectAll(value: boolean) {
    setRows((r) => (r ? r.map((x) => ({ ...x, include: value })) : r));
  }

  async function handleImport() {
    if (!rows) return;
    const selected = rows.filter((r) => r.include);
    if (selected.length === 0) {
      setError("Selecione pelo menos uma tarefa para importar.");
      return;
    }
    // Prazo é obrigatório: só grava as atividades com uma previsão de prazo.
    const missingDeadline = selected.filter((r) => !r.deadline);
    if (missingDeadline.length > 0) {
      setError(
        `Defina o prazo de ${missingDeadline.length} tarefa(s) selecionada(s) antes de importar — ` +
          `o prazo é obrigatório (destacadas em vermelho abaixo).`,
      );
      return;
    }
    const jaExistentes = selected.filter((r) => r.exists).length;
    const confirmMsg = overwrite
      ? `Importar ${selected.length} tarefa(s)?\n\n` +
        (jaExistentes
          ? `ATENÇÃO: a opção "sobrepor" está LIGADA — ${jaExistentes} tarefa(s) já cadastrada(s) terão seus dados ATUALIZADOS pelos do PDF.\n\n`
          : "") +
        `Deseja continuar?`
      : `Importar ${selected.length} tarefa(s) para a sua agenda?\n\n` +
        `As tarefas que JÁ existem são preservadas — nada que você organizou será apagado ou alterado` +
        (jaExistentes ? ` (${jaExistentes} já na sua agenda serão mantidas intactas).` : ".") +
        `\n\nDeseja continuar com a importação?`;
    if (!confirm(confirmMsg)) return;
    setError(null);
    startImport(async () => {
      const res = await bulkCreateTasks({
        overwrite,
        tasks: selected.map((r) => ({
          name: r.name,
          category: r.category,
          estimatedMinutes: r.estimatedMinutes,
          deadline: r.deadline,
          notes: r.notes,
          // Horário fixo (audiência/atendimento) → ancora dia + horário.
          fixedSlot: !!r.fixedStart,
          startTime: r.fixedStart ?? null,
          // "Manter no dia" → ancora ao dia (horário livre).
          fixedDay: r.fixedDay,
          dayAssigned: r.fixedStart || r.fixedDay ? r.deadline : null,
          taskTypeId: r.taskTypeId ?? null,
          // Situação lida do PDF (cumprida/cancelada → concluída, com data de cumprimento).
          status: r.status,
          completedAt: r.status === "CONCLUIDA" ? r.completedAtISO : null,
          // Tarefa existente que o usuário editou (ex.: alterou o prazo): atualiza.
          overwrite: r.exists && r.edited,
        })),
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      router.push("/tarefas");
      router.refresh();
    });
  }

  const selectedCount = rows?.filter((r) => r.include).length ?? 0;
  const missingDeadlineCount = rows?.filter((r) => r.include && !r.deadline).length ?? 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>1. Selecionar PDF</CardTitle>
          <CardDescription>
            Aceita relatórios exportados de sistemas jurídicos (Astrea, Projuris, etc) ou qualquer
            PDF com lista de tarefas em texto.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-3">
            <Input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setRows(null);
                setError(null);
              }}
              className="max-w-md cursor-pointer file:mr-3 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1 file:text-xs"
            />
            <Button
              type="button"
              onClick={handlePreview}
              disabled={!file || previewing}
              size="sm"
            >
              <Upload className="mr-1.5 h-3.5 w-3.5" />
              {previewing ? "Lendo PDF..." : "Pré-visualizar"}
            </Button>
            {file && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <FileText className="h-3 w-3" />
                {file.name} ({Math.round(file.size / 1024)} KB)
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-cat-urgente/30 bg-cat-urgente/10 px-3 py-2 text-sm text-cat-urgente">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      )}

      {rows && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>
                  2. Revisar tarefas extraídas{" "}
                  <span className="font-normal text-muted-foreground">
                    ({rows.length} encontradas{pages ? ` em ${pages} página(s)` : ""})
                  </span>
                </CardTitle>
                <CardDescription>
                  {rows.filter((r) => !r.exists).length} nova(s) ·{" "}
                  {rows.filter((r) => r.exists).length} já na sua agenda (desmarcadas). As tarefas
                  que já existem ficam <strong>intactas</strong> (prazo, duração, &ldquo;manter no
                  dia&rdquo;, status). Importar adiciona só as novas — depois use{" "}
                  <strong>&ldquo;Encaixar novas&rdquo;</strong> no Plano para alocá-las nos horários livres.
                </CardDescription>
              </div>
              <div className="flex flex-col items-end gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => selectAll(true)}
                    className="text-muted-foreground hover:underline"
                  >
                    Selecionar todas
                  </button>
                  <span className="text-muted-foreground">·</span>
                  <button
                    type="button"
                    onClick={() => selectAll(false)}
                    className="text-muted-foreground hover:underline"
                  >
                    Desmarcar todas
                  </button>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={overwrite}
                    onChange={(e) => toggleOverwrite(e.target.checked)}
                    className="h-3.5 w-3.5"
                  />
                  Sobrepor dados de tarefas já cadastradas
                </label>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma linha de tarefa foi reconhecida. Talvez o PDF seja uma imagem escaneada (sem
                texto pesquisável) ou tenha layout muito diferente. Adicione manualmente nesse caso.
              </p>
            ) : (
              <div className="space-y-2">
                {rows.map((r, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "rounded-md border border-border p-3 transition-opacity",
                      !r.include && "opacity-50",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={r.include}
                        onChange={(e) => update(idx, { include: e.target.checked })}
                        className="mt-1 h-4 w-4"
                        aria-label="Incluir na importação"
                      />
                      <div className="flex-1 space-y-2 min-w-0">
                        <Input
                          value={r.name}
                          onChange={(e) => update(idx, { name: e.target.value })}
                          disabled={!r.include}
                          maxLength={500}
                          className="font-medium"
                        />
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-[150px_130px_160px]">
                          <div>
                            <Label className="text-xs text-muted-foreground">Categoria</Label>
                            <Select
                              value={r.category}
                              onChange={(e) =>
                                update(idx, { category: e.target.value as TaskCategory })
                              }
                              disabled={!r.include}
                            >
                              {CATEGORIES_ORDER.map((c) => (
                                <option key={c} value={c}>
                                  {CATEGORY_META[c].label}
                                </option>
                              ))}
                            </Select>
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground">Estimativa (min)</Label>
                            <Input
                              type="number"
                              min={5}
                              max={960}
                              step={5}
                              value={r.estimatedMinutes}
                              onChange={(e) =>
                                update(idx, { estimatedMinutes: Number(e.target.value) })
                              }
                              disabled={!r.include}
                            />
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground">Prazo (obrigatório)</Label>
                            <Input
                              type="date"
                              value={r.deadline ?? ""}
                              onChange={(e) => update(idx, { deadline: e.target.value || null })}
                              disabled={!r.include}
                              aria-invalid={r.include && !r.deadline}
                              className={cn(r.include && !r.deadline && "border-cat-urgente ring-1 ring-cat-urgente")}
                            />
                            {r.include && !r.deadline && (
                              <p className="mt-1 text-[11px] text-cat-urgente">Defina o prazo</p>
                            )}
                          </div>
                        </div>
                        {/* Situação lida do PDF (Astrea): editável; concluídas pedem data. */}
                        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-muted/20 px-2.5 py-2">
                          <div className="flex items-center gap-1.5">
                            <Label className="text-xs text-muted-foreground">Situação</Label>
                            <Select
                              value={r.status}
                              onChange={(e) => update(idx, { status: e.target.value as TaskStatus })}
                              disabled={!r.include}
                              className="h-8 w-[140px]"
                            >
                              {STATUS_OPTIONS.map((s) => (
                                <option key={s.value} value={s.value}>{s.label}</option>
                              ))}
                            </Select>
                          </div>
                          {r.status === "CONCLUIDA" && (
                            <div className="flex items-center gap-1.5">
                              <Label className="text-xs text-muted-foreground">Cumprida em</Label>
                              <Input
                                type="date"
                                value={r.completedAtISO ?? ""}
                                onChange={(e) => update(idx, { completedAtISO: e.target.value || null })}
                                disabled={!r.include}
                                className="h-8 w-[150px]"
                                title="Data de cumprimento (entra na produtividade)"
                              />
                            </div>
                          )}
                          {r.statusLabel && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium",
                                r.cancelled
                                  ? "bg-cat-urgente/10 text-cat-urgente"
                                  : r.status === "CONCLUIDA"
                                    ? "bg-cat-rotina/15 text-cat-rotina"
                                    : "bg-muted text-muted-foreground",
                              )}
                              title="Situação lida do PDF do Astrea"
                            >
                              lido: {r.statusLabel}
                              {r.cancelled && " (importado como concluído)"}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground">
                            <input
                              type="checkbox"
                              checked={r.fixedDay || !!r.fixedStart}
                              onChange={(e) => update(idx, { fixedDay: e.target.checked })}
                              disabled={!r.include || !!r.fixedStart}
                              className="h-3.5 w-3.5"
                            />
                            Manter neste dia (não realocar)
                          </label>
                          {r.fixedStart && (
                            <span className="inline-flex items-center gap-1 rounded bg-cat-evento/15 px-1.5 py-0.5 font-medium text-cat-evento">
                              🕐 horário fixo {r.fixedStart}
                              {r.fixedEnd ? `–${r.fixedEnd}` : ""}
                            </span>
                          )}
                          {r.typeName && (
                            <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">
                              🏷️ {r.typeName}
                            </span>
                          )}
                          {r.exists && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium",
                                overwrite || r.edited
                                  ? "bg-primary/10 text-primary"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              {overwrite
                                ? "↺ já existe — será sobreposta"
                                : r.edited
                                  ? "✎ já existe — será atualizada"
                                  : "↺ já existe — não será alterada"}
                            </span>
                          )}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => remove(idx)}
                        title="Remover linha"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {rows && rows.length > 0 && (
        <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-4">
          <p className="text-sm">
            <span className="font-medium tabular-nums">{selectedCount}</span> de {rows.length}{" "}
            tarefa(s) selecionada(s) para importação.
            {missingDeadlineCount > 0 && (
              <span className="ml-2 font-medium text-cat-urgente">
                {missingDeadlineCount} sem prazo — defina antes de importar.
              </span>
            )}
          </p>
          <div className="flex items-center gap-2">
            <Link href="/tarefas" className={buttonVariants({ variant: "outline" })}>
              Cancelar
            </Link>
            <Button
              type="button"
              onClick={handleImport}
              disabled={importing || selectedCount === 0 || missingDeadlineCount > 0}
            >
              {importing ? (
                <>
                  <Save className="mr-2 h-4 w-4" /> Importando...
                </>
              ) : (
                <>
                  <Check className="mr-2 h-4 w-4" /> Importar {selectedCount} tarefa(s)
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
