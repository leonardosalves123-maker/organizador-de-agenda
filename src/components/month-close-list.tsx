"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, LockOpen, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { closeMonth, reopenMonth } from "@/app/fechamento/actions";

export type MonthCard = {
  month: string; // "YYYY-MM"
  label: string; // "Junho de 2026"
  total: number;
  concluidas: number;
  pendentes: number;
  atrasadas: number;
  closed: boolean;
  closedAt: string | null; // ISO
};

export function MonthCloseList({
  months,
  locked,
}: {
  months: MonthCard[];
  locked: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function doClose(month: string) {
    start(async () => {
      const r = await closeMonth(month);
      setMsg({ ok: r.ok, text: r.message });
      router.refresh();
    });
  }
  function doReopen(month: string) {
    start(async () => {
      const r = await reopenMonth(month);
      setMsg({ ok: r.ok, text: r.message });
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {locked && (
        <div className="flex items-start gap-2 rounded-md border border-cat-audiencia/30 bg-cat-audiencia/10 px-3 py-2 text-sm text-cat-audiencia">
          <Lock className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>
            <strong>Trava de fechamento ativa</strong> (definida pelo administrador): um mês só pode
            ser fechado quando todas as suas tarefas estiverem concluídas, e não é possível avançar
            (criar tarefas / gerar plano) com um mês anterior em aberto.
          </span>
        </div>
      )}

      {msg && (
        <div
          className={cn(
            "rounded-md border px-3 py-2 text-sm",
            msg.ok
              ? "border-cat-rotina/30 bg-cat-rotina/10 text-cat-rotina"
              : "border-cat-urgente/30 bg-cat-urgente/10 text-cat-urgente",
          )}
        >
          {msg.text}
        </div>
      )}

      {months.map((m) => {
        const canClose = !locked || m.pendentes === 0;
        return (
          <div
            key={m.month}
            className={cn(
              "rounded-lg border bg-background p-4",
              m.closed ? "border-cat-rotina/40" : "border-border",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold capitalize">{m.label}</h3>
                  {m.closed ? (
                    <span className="inline-flex items-center gap-1 rounded bg-cat-rotina/15 px-1.5 py-0.5 text-[10px] font-medium text-cat-rotina">
                      <CheckCircle2 className="h-3 w-3" /> fechado
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      aberto
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {m.total} tarefa(s) · {m.concluidas} concluída(s) ·{" "}
                  <span className={m.pendentes > 0 ? "text-foreground" : ""}>
                    {m.pendentes} pendente(s)
                  </span>
                  {m.atrasadas > 0 && (
                    <span className="ml-1 inline-flex items-center gap-0.5 text-cat-urgente">
                      <AlertTriangle className="h-3 w-3" /> {m.atrasadas} atrasada(s)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {m.closed ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => doReopen(m.month)} disabled={pending}>
                    <LockOpen className="mr-1.5 h-3.5 w-3.5" /> Reabrir
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => doClose(m.month)}
                    disabled={pending || !canClose}
                    title={canClose ? "Fechar mês" : "Conclua as pendências (trava ativa) para fechar"}
                  >
                    <Lock className="mr-1.5 h-3.5 w-3.5" /> Fechar mês
                  </Button>
                )}
              </div>
            </div>
            {!m.closed && m.pendentes > 0 && (
              <p className={cn("mt-2 text-xs", locked ? "text-cat-urgente" : "text-muted-foreground")}>
                {locked
                  ? "Há tarefas pendentes — com a trava ativa, conclua-as para liberar o fechamento."
                  : "Há tarefas pendentes neste mês. Você ainda pode fechar (apenas alerta)."}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
