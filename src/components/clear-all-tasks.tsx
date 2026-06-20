"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteAllTasks } from "@/app/tarefas/actions";

const CONFIRM_WORD = "LIMPAR";

export function ClearAllTasks({ total }: { total: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const [done, setDone] = useState<number | null>(null);

  if (total === 0) return null;

  function close() {
    if (pending) return;
    setOpen(false);
    setText("");
    setDone(null);
  }

  function confirmClear() {
    if (text.trim().toUpperCase() !== CONFIRM_WORD) return;
    start(async () => {
      const res = await deleteAllTasks();
      setDone(res.count);
      setText("");
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-cat-urgente hover:bg-cat-urgente/10"
        title="Apagar todas as tarefas e recomeçar do zero"
      >
        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
        Limpar tudo
      </Button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={close}
          role="presentation"
        >
          <div
            className="w-full max-w-md rounded-lg border border-border bg-background shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border p-4">
              <h2 className="flex items-center gap-2 text-base font-semibold text-cat-urgente">
                <AlertTriangle className="h-5 w-5" />
                Limpar todas as tarefas
              </h2>
              <button type="button" onClick={close} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Fechar">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              {done === null ? (
                <>
                  <p className="text-sm">
                    Isso vai <strong>apagar permanentemente {total} tarefa(s)</strong> da agenda atual
                    (incluindo concluídas e alocadas no plano). As reservas de dias e feriados são
                    mantidas. <strong>Esta ação não pode ser desfeita.</strong>
                  </p>
                  <div className="space-y-1.5">
                    <label className="text-xs text-muted-foreground">
                      Para confirmar, digite <strong className="text-foreground">{CONFIRM_WORD}</strong> abaixo:
                    </label>
                    <Input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder={CONFIRM_WORD}
                      disabled={pending}
                      autoFocus
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" onClick={close} disabled={pending}>
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={confirmClear}
                      disabled={pending || text.trim().toUpperCase() !== CONFIRM_WORD}
                      className="bg-cat-urgente text-white hover:bg-cat-urgente/90"
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      {pending ? "Apagando..." : "Apagar tudo"}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm">
                    Pronto — <strong>{done} tarefa(s) apagada(s)</strong>. Sua agenda está zerada e pronta
                    para começar do zero.
                  </p>
                  <div className="flex justify-end">
                    <Button type="button" size="sm" onClick={close}>Fechar</Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
