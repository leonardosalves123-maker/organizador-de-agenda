"use client";

import { useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ComparisonSeries = {
  id: string;
  name: string;
  daily: number[]; // contagem por dia do período
  count: number;
  minutes: number;
};

// Paleta de cores distintas por colaborador (open-source, sem dependência).
const COLORS = [
  "#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed",
  "#0891b2", "#db2777", "#65a30d", "#475569", "#ea580c",
  "#0d9488", "#9333ea",
];

function fmtH(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

// Comparação de rendimento entre colaboradores: o usuário seleciona quem comparar
// e vê um gráfico de linhas (acumulado/diário, com número ao passar o mouse) e de
// barras (totais). No modo "produzido" (concluídas), aponta também os dias em que
// cada colaborador não entregou nada (dias em que a equipe produziu, mas a pessoa
// não) — um alerta de ociosidade relativa.
export function TeamComparison({
  series,
  dayLabels,
  metricLabel,
  mode = "concluidas",
  dayDates,
}: {
  series: ComparisonSeries[];
  dayLabels: string[];
  metricLabel: string; // "Concluídas" | "Pendentes" | "Tarefas"
  mode?: "concluidas" | "pendentes" | "ambos";
  dayDates?: string[]; // ISO de cada dia, p/ rótulo do dia no alerta (opcional)
}) {
  const colorOf = (id: string) => COLORS[Math.max(0, series.findIndex((s) => s.id === id)) % COLORS.length];
  const [selected, setSelected] = useState<Set<string>>(
    new Set(series.slice(0, Math.min(5, series.length)).map((s) => s.id)),
  );
  const [cumulative, setCumulative] = useState(true);
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  function toggle(id: string) {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const shown = series.filter((s) => selected.has(s.id));
  const n = dayLabels.length;

  // Série de valores por dia (acumulado ou diário).
  const valuesOf = (s: ComparisonSeries) => {
    if (!cumulative) return s.daily;
    let acc = 0;
    return s.daily.map((d) => (acc += d));
  };

  // ----- Gráfico de linhas (SVG) -----
  const W = 760;
  const H = 220;
  const PADX = 34;
  const PADY = 18;
  const maxY = Math.max(1, ...shown.flatMap((s) => valuesOf(s)));
  const x = (i: number) => PADX + (n <= 1 ? 0 : (i / (n - 1)) * (W - 2 * PADX));
  const y = (v: number) => H - PADY - (v / maxY) * (H - 2 * PADY);
  const yTicks = 4;

  // Mapeia a posição do mouse (px na tela) para o índice de dia mais próximo.
  function onMove(e: React.MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg || n === 0) return;
    const rect = svg.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * W;
    if (n === 1) return setHover(0);
    const idx = Math.round(((vx - PADX) / (W - 2 * PADX)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, idx)));
  }

  // ----- Gráfico de barras (totais) -----
  const maxCount = Math.max(1, ...shown.map((s) => s.count));

  // ----- Dias sem entrega (só "produzido"): dias em que a equipe (entre os
  // selecionados) produziu algo, mas a pessoa não entregou nada. Evita acusar
  // fins de semana/feriados (em que ninguém trabalha) como "sem entrega".
  const dayLabelOf = (i: number) => {
    const iso = dayDates?.[i];
    if (iso) {
      const [, m, d] = iso.split("-");
      return `${d}/${m}`;
    }
    return `dia ${dayLabels[i]}`;
  };
  const teamActiveDay = Array.from({ length: n }, (_, i) => shown.some((s) => s.daily[i] > 0));
  const idleByPerson = shown.map((s) => ({
    s,
    days: Array.from({ length: n }, (_, i) => i).filter((i) => teamActiveDay[i] && s.daily[i] === 0),
  }));
  const showIdle = mode === "concluidas" && idleByPerson.some((p) => p.days.length > 0);

  return (
    <div className="space-y-4 rounded-lg border border-border bg-background p-4">
      {/* Seleção de pessoas */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-xs font-medium text-muted-foreground">Comparar:</span>
        {series.map((s) => {
          const on = selected.has(s.id);
          return (
            <label key={s.id} className="inline-flex cursor-pointer items-center gap-1.5 text-xs">
              <input type="checkbox" checked={on} onChange={() => toggle(s.id)} className="h-3.5 w-3.5" />
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: on ? colorOf(s.id) : "transparent", border: `1.5px solid ${colorOf(s.id)}` }}
              />
              <span className={cn(!on && "text-muted-foreground")}>{s.name}</span>
            </label>
          );
        })}
        <button
          type="button"
          onClick={() => setCumulative((v) => !v)}
          className="ml-auto rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
        >
          {cumulative ? "Acumulado" : "Diário"}
        </button>
      </div>

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Selecione ao menos um colaborador para comparar.
        </p>
      ) : (
        <>
          {/* Linhas */}
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              {metricLabel} por dia ({cumulative ? "acumulado" : "diário"}) — passe o mouse para ver o número
            </p>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className="w-full"
              role="img"
              aria-label="Gráfico de linhas"
              onMouseMove={onMove}
              onMouseLeave={() => setHover(null)}
            >
              {/* grade Y */}
              {Array.from({ length: yTicks + 1 }, (_, k) => {
                const v = Math.round((maxY / yTicks) * k);
                const yy = y(v);
                return (
                  <g key={k}>
                    <line x1={PADX} y1={yy} x2={W - PADX} y2={yy} stroke="currentColor" className="text-border" strokeWidth={1} />
                    <text x={PADX - 6} y={yy + 3} textAnchor="end" className="fill-muted-foreground" style={{ fontSize: 9 }}>{v}</text>
                  </g>
                );
              })}
              {/* rótulos X (a cada ~5 dias) */}
              {dayLabels.map((lbl, i) =>
                i % Math.ceil(n / 12 || 1) === 0 || i === n - 1 ? (
                  <text key={i} x={x(i)} y={H - 4} textAnchor="middle" className="fill-muted-foreground" style={{ fontSize: 9 }}>{lbl}</text>
                ) : null,
              )}
              {/* guia vertical do dia sob o mouse */}
              {hover != null && (
                <line x1={x(hover)} y1={PADY} x2={x(hover)} y2={H - PADY} stroke="currentColor" className="text-muted-foreground/40" strokeWidth={1} strokeDasharray="3 3" />
              )}
              {/* linhas + marcadores por pessoa */}
              {shown.map((s) => {
                const vals = valuesOf(s);
                const pts = vals.map((v, i) => `${x(i)},${y(v)}`).join(" ");
                return (
                  <g key={s.id}>
                    <polyline points={pts} fill="none" stroke={colorOf(s.id)} strokeWidth={2} strokeLinejoin="round" />
                    {/* marcador do dia sob o mouse */}
                    {hover != null && (
                      <circle cx={x(hover)} cy={y(vals[hover])} r={3.5} fill={colorOf(s.id)} stroke="white" strokeWidth={1} />
                    )}
                  </g>
                );
              })}
              {/* tooltip (SVG) com o valor de cada pessoa no dia sob o mouse */}
              {hover != null && (() => {
                const rows = shown.map((s) => ({
                  name: s.name,
                  color: colorOf(s.id),
                  val: valuesOf(s)[hover],
                  raw: s.daily[hover],
                }));
                const boxW = 150;
                const boxH = 16 + rows.length * 13;
                const tx = Math.min(Math.max(x(hover) + 8, PADX), W - boxW - 4);
                const ty = PADY + 2;
                return (
                  <g pointerEvents="none">
                    <rect x={tx} y={ty} width={boxW} height={boxH} rx={4} className="fill-background stroke-border" strokeWidth={1} opacity={0.97} />
                    <text x={tx + 8} y={ty + 12} className="fill-foreground" style={{ fontSize: 10, fontWeight: 600 }}>
                      {dayLabelOf(hover)}
                    </text>
                    {rows.map((r, k) => (
                      <g key={k}>
                        <circle cx={tx + 11} cy={ty + 22 + k * 13} r={3} fill={r.color} />
                        <text x={tx + 18} y={ty + 25 + k * 13} className="fill-foreground" style={{ fontSize: 9 }}>
                          {r.name.length > 16 ? r.name.slice(0, 15) + "…" : r.name}
                        </text>
                        <text x={tx + boxW - 8} y={ty + 25 + k * 13} textAnchor="end" className="fill-foreground tabular-nums" style={{ fontSize: 9, fontWeight: 600 }}>
                          {cumulative ? `${r.val} (+${r.raw})` : r.val}
                        </text>
                      </g>
                    ))}
                  </g>
                );
              })()}
            </svg>
          </div>

          {/* Barras (totais) */}
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Total no período ({metricLabel.toLowerCase()})</p>
            <div className="space-y-1.5">
              {shown
                .slice()
                .sort((a, b) => b.count - a.count)
                .map((s) => {
                  const pct = Math.round((s.count / maxCount) * 100);
                  return (
                    <div key={s.id} className="flex items-center gap-3 text-sm">
                      <span className="w-32 flex-shrink-0 truncate" title={s.name}>{s.name}</span>
                      <div className="h-4 flex-1 overflow-hidden rounded bg-muted">
                        <div
                          className="flex h-full items-center justify-end rounded pr-1.5 text-[10px] font-medium text-white"
                          style={{ width: `${Math.max(pct, s.count > 0 ? 8 : 0)}%`, backgroundColor: colorOf(s.id) }}
                        >
                          {s.count > 0 ? s.count : ""}
                        </div>
                      </div>
                      <span className="w-20 flex-shrink-0 text-right tabular-nums text-muted-foreground">{fmtH(s.minutes)}</span>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Dias sem entrega (alerta de ociosidade relativa) */}
          {showIdle && (
            <div className="rounded-md border border-cat-urgente/30 bg-cat-urgente/5 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-cat-urgente">
                <AlertTriangle className="h-3.5 w-3.5" /> Dias sem entrega
              </p>
              <p className="mb-2 text-[11px] text-muted-foreground">
                Dias em que a equipe produziu, mas o colaborador não concluiu nenhuma tarefa
                (fins de semana e feriados, em que ninguém trabalhou, não entram na conta).
              </p>
              <ul className="space-y-1.5">
                {idleByPerson.map(({ s, days }) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: colorOf(s.id) }} />
                    <span className="w-32 flex-shrink-0 truncate font-medium" title={s.name}>{s.name}</span>
                    {days.length === 0 ? (
                      <span className="text-cat-rotina">sem lacunas — entregou em todos os dias úteis 🎯</span>
                    ) : (
                      <>
                        <span className="font-semibold text-cat-urgente tabular-nums">{days.length} dia(s):</span>
                        <span className="flex flex-wrap gap-1">
                          {days.map((i) => (
                            <span key={i} className="rounded bg-cat-urgente/10 px-1.5 py-0.5 tabular-nums text-cat-urgente">
                              {dayLabelOf(i)}
                            </span>
                          ))}
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
