"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Eraser, Sparkles, PlusCircle, AlertCircle, Check, Download, FileText, FileCode, FileType2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { generatePlan, generatePlanIncremental, clearPlan, type GenerateResult } from "@/app/plano/actions";

type Props = {
  mode?: "horizonte" | "periodo";
  defaultFrom: string;
  defaultDias: number;
  defaultDe?: string;
  defaultAte?: string;
};

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function PlanControls({ mode = "horizonte", defaultFrom, defaultDias, defaultDe = "", defaultAte = "" }: Props) {
  const router = useRouter();
  const [from, setFrom] = useState(defaultFrom);
  const [dias, setDias] = useState(defaultDias);
  const [de, setDe] = useState(defaultDe);
  const [ate, setAte] = useState(defaultAte);
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [generating, startGenerate] = useTransition();
  const [fitting, startFit] = useTransition();
  const [clearing, startClear] = useTransition();

  // No modo período, a distribuição começa hoje; o "from" da geração é hoje.
  const effectiveFrom = mode === "periodo" ? todayISO() : from;

  function apply() {
    const params = new URLSearchParams();
    if (mode === "periodo") {
      params.set("modo", "periodo");
      params.set("de", de);
      params.set("ate", ate);
    } else {
      params.set("from", from);
    }
    params.set("dias", String(dias));
    router.push(`/plano?${params.toString()}`);
    router.refresh();
  }

  function switchMode(next: "horizonte" | "periodo") {
    const params = new URLSearchParams();
    params.set("dias", String(dias));
    if (next === "periodo") {
      params.set("modo", "periodo");
      if (de) params.set("de", de);
      if (ate) params.set("ate", ate);
    } else {
      params.set("from", from);
    }
    router.push(`/plano?${params.toString()}`);
    router.refresh();
  }

  function handleGenerate() {
    if (
      !confirm(
        "Gerar o plano vai REORGANIZAR todas as tarefas que não estão fixadas, " +
          "redistribuindo-as nos dias do horizonte. Tarefas com horário fixo (🕐) e as marcadas " +
          '"manter no dia" (📌) são preservadas, mas ajustes manuais de alocação das demais podem ser desfeitos.\n\n' +
          "É isso que você quer fazer agora?",
      )
    )
      return;
    setResult(null);
    startGenerate(async () => {
      const res = await generatePlan(effectiveFrom, dias);
      setResult(res);
      apply();
    });
  }

  function handleFit() {
    if (
      !confirm(
        "Encaixar apenas as tarefas novas (ainda sem dia) nos horários livres, " +
          "mantendo o restante do plano como está. Nada que já foi alocado será movido.\n\n" +
          "Deseja continuar?",
      )
    )
      return;
    setResult(null);
    startFit(async () => {
      const res = await generatePlanIncremental(effectiveFrom, dias);
      setResult(res);
      apply();
    });
  }

  function handleClear() {
    if (!confirm("Limpar todas as alocações não-fixas? Tarefas pinadas serão preservadas.")) return;
    setResult(null);
    startClear(async () => {
      await clearPlan();
      apply();
    });
  }

  function exportUrl(format: "text" | "html" | "docx") {
    const params = new URLSearchParams({ format, from: effectiveFrom, dias: String(dias) });
    return `/api/plano/export?${params.toString()}`;
  }

  return (
    <div className="space-y-3">
      {/* Alternância de modo */}
      <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
        <button
          type="button"
          onClick={() => switchMode("horizonte")}
          className={cn(
            "rounded px-2.5 py-1 transition-colors",
            mode === "horizonte" ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50",
          )}
        >
          Por horizonte (início + dias)
        </button>
        <button
          type="button"
          onClick={() => switchMode("periodo")}
          className={cn(
            "rounded px-2.5 py-1 transition-colors",
            mode === "periodo" ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50",
          )}
        >
          Por período de tarefas
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-background p-4">
        {mode === "periodo" ? (
          <>
            <div className="space-y-1">
              <Label htmlFor="de" className="text-xs">Tarefas com prazo de</Label>
              <Input id="de" type="date" value={de} onChange={(e) => setDe(e.target.value)} className="w-40" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ate" className="text-xs">até</Label>
              <Input id="ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="w-40" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dias" className="text-xs">Distribuir em (dias)</Label>
              <Input id="dias" type="number" min={1} max={90} value={dias} onChange={(e) => setDias(Number(e.target.value))} className="w-28" />
            </div>
            <Button type="button" onClick={apply} variant="outline" size="sm" disabled={!de || !ate}>
              <Calendar className="mr-1.5 h-3.5 w-3.5" />
              Projetar
            </Button>
          </>
        ) : (
          <>
            <div className="space-y-1">
              <Label htmlFor="from" className="text-xs">Início</Label>
              <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dias" className="text-xs">Horizonte (dias)</Label>
              <Input id="dias" type="number" min={1} max={90} value={dias} onChange={(e) => setDias(Number(e.target.value))} className="w-24" />
            </div>
            <Button type="button" onClick={apply} variant="outline" size="sm">
              <Calendar className="mr-1.5 h-3.5 w-3.5" />
              Aplicar período
            </Button>
          </>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClear}
            disabled={clearing || generating || fitting}
          >
            <Eraser className="mr-1.5 h-3.5 w-3.5" />
            {clearing ? "Limpando..." : "Limpar plano"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleFit}
            disabled={generating || clearing || fitting}
            title="Mantém o plano atual e encaixa apenas as tarefas novas (sem dia) nos horários livres"
          >
            <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
            {fitting ? "Encaixando..." : "Encaixar novas"}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleGenerate}
            disabled={generating || clearing || fitting}
            title="Refaz a distribuição do zero (reorganiza tudo que não está fixado)"
          >
            <Sparkles className="mr-1.5 h-3.5 w-3.5" />
            {generating ? "Gerando..." : "Gerar plano"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
        <Download className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">Exportar plano atual:</span>
        <a
          href={exportUrl("docx")}
          download
          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs hover:bg-muted"
        >
          <FileType2 className="h-3 w-3" />
          Word (.docx)
        </a>
        <a
          href={exportUrl("html")}
          download
          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs hover:bg-muted"
        >
          <FileCode className="h-3 w-3" />
          HTML
        </a>
        <a
          href={exportUrl("text")}
          download
          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs hover:bg-muted"
        >
          <FileText className="h-3 w-3" />
          Texto
        </a>
      </div>

      {result && (
        <div
          className={cn(
            "rounded-md border px-3 py-2 text-sm",
            result.ok
              ? "border-cat-rotina/30 bg-cat-rotina/10 text-cat-rotina"
              : "border-cat-urgente/30 bg-cat-urgente/10 text-cat-urgente",
          )}
        >
          {result.ok ? (
            <div className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>
                <strong className="tabular-nums">{result.assigned}</strong> tarefa(s) alocada(s).
                {result.unscheduled.length > 0 && (
                  <>
                    {" "}
                    <strong className="tabular-nums">{result.unscheduled.length}</strong> sem
                    encaixe — veja o painel "Sem alocação" abaixo.
                  </>
                )}
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              {result.message}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
