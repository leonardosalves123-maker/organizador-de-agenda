import {
  type ExportData,
  type ExportDay,
  WEEKDAY_PT,
  CATEGORY_PT,
  formatDate,
  formatDuration,
  addMinutes,
} from "./types";
import type { TaskCategory } from "@/lib/types";

const CATEGORY_COLORS: Record<TaskCategory, string> = {
  TAREFA: "#15803d",
  PRAZO: "#f59e0b",
  AUDIENCIA: "#8b5cf6",
  EVENTO: "#64748b",
};

function escape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderDay(day: ExportDay): string {
  if (!day.enabled) {
    return `
      <section class="day disabled">
        <h2>${escape(WEEKDAY_PT[day.weekday])} — ${formatDate(day.date)}</h2>
        <p class="muted">Dia indisponível.</p>
      </section>`;
  }
  const usage =
    day.capacityMinutes > 0 ? Math.min(100, (day.allocatedMinutes / day.capacityMinutes) * 100) : 0;
  const usageColor = usage < 70 ? "#15803d" : usage < 100 ? "#f59e0b" : "#dc2626";

  const forbidden =
    day.forbiddenCategories.length > 0
      ? `<p class="muted small">Proibido neste dia: ${day.forbiddenCategories
          .map((c) => CATEGORY_PT[c])
          .join(", ")}</p>`
      : "";

  const rows = day.tasks
    .map((t) => {
      const end = addMinutes(t.startTime, t.estimatedMinutes);
      const color = CATEGORY_COLORS[t.category];
      const pin = t.fixedSlot ? ' <span title="Fixa">📌</span>' : "";
      const notes = t.notes
        ? `<div class="notes">${escape(t.notes).replace(/\n/g, "<br>")}</div>`
        : "";
      return `
        <tr>
          <td class="time">${t.startTime}<br><span class="muted small">${end}</span></td>
          <td><span class="badge" style="background:${color}">${CATEGORY_PT[t.category]}</span></td>
          <td class="name">${escape(t.name)}${pin}${notes}</td>
          <td class="duration">${formatDuration(t.estimatedMinutes)}</td>
        </tr>`;
    })
    .join("");

  const tableOrEmpty =
    day.tasks.length === 0
      ? '<p class="muted small">Sem tarefas alocadas.</p>'
      : `<table>
          <thead><tr><th>Horário</th><th>Categoria</th><th>Tarefa</th><th>Duração</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`;

  return `
    <section class="day">
      <header>
        <h2>${escape(WEEKDAY_PT[day.weekday])} — ${formatDate(day.date)}</h2>
        <div class="capacity">
          <span>${formatDuration(day.allocatedMinutes)} / ${formatDuration(day.capacityMinutes)}</span>
          <div class="bar"><div class="fill" style="width:${usage}%;background:${usageColor}"></div></div>
        </div>
      </header>
      ${forbidden}
      ${tableOrEmpty}
    </section>`;
}

export function exportToHtml(data: ExportData): string {
  const totalAllocated = data.days.reduce((s, d) => s + d.allocatedMinutes, 0);
  const totalCapacity = data.days.reduce((s, d) => s + d.capacityMinutes, 0);
  const totalTasks = data.days.reduce((s, d) => s + d.tasks.length, 0);

  const days = data.days.map(renderDay).join("");

  const unassigned =
    data.unassigned.length > 0
      ? `
    <section class="unassigned">
      <h2>Sem alocação (${data.unassigned.length})</h2>
      <ul>
        ${data.unassigned
          .map((t) => {
            const dl = t.deadline ? ` · <strong>prazo ${formatDate(t.deadline)}</strong>` : "";
            return `<li><span class="badge" style="background:${CATEGORY_COLORS[t.category]}">${CATEGORY_PT[t.category]}</span> ${escape(t.name)} — ${formatDuration(t.estimatedMinutes)}${dl}</li>`;
          })
          .join("")}
      </ul>
    </section>`
      : "";

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>Plano — ${escape(data.userName)} — ${formatDate(data.startDate)}</title>
<style>
  * { box-sizing: border-box; }
  body { font: 14px/1.5 -apple-system, "Segoe UI", system-ui, sans-serif; color: #1f2937; max-width: 900px; margin: 24px auto; padding: 0 16px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 16px; margin: 0; }
  .muted { color: #6b7280; }
  .small { font-size: 12px; }
  header.top { border-bottom: 2px solid #e5e7eb; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
  .summary { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 10px 14px; margin-bottom: 24px; }
  section.day { border: 1px solid #e5e7eb; border-radius: 6px; padding: 12px 16px; margin-bottom: 12px; page-break-inside: avoid; }
  section.day header { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 6px; }
  section.day.disabled { opacity: 0.5; }
  .capacity { display: flex; align-items: center; gap: 8px; font-size: 12px; font-variant-numeric: tabular-nums; }
  .bar { width: 100px; height: 4px; background: #e5e7eb; border-radius: 2px; overflow: hidden; }
  .fill { height: 100%; transition: width 0.3s; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #f3f4f6; vertical-align: top; }
  th { font-weight: 600; font-size: 11px; text-transform: uppercase; color: #6b7280; letter-spacing: 0.04em; }
  td.time { font-variant-numeric: tabular-nums; white-space: nowrap; font-size: 12px; }
  td.duration { text-align: right; font-variant-numeric: tabular-nums; color: #6b7280; white-space: nowrap; }
  td.name { font-weight: 500; }
  .notes { font-size: 12px; color: #6b7280; margin-top: 4px; font-style: italic; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 9999px; color: white; font-size: 11px; font-weight: 500; white-space: nowrap; }
  section.unassigned { background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; padding: 12px 16px; margin-top: 20px; }
  section.unassigned ul { margin: 8px 0 0; padding-left: 0; list-style: none; }
  section.unassigned li { padding: 4px 0; border-bottom: 1px solid #fee2e2; }
  footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #e5e7eb; color: #6b7280; font-size: 12px; }
  @media print {
    body { margin: 0; padding: 0; }
    section.day { border: 1px solid #d1d5db; }
  }
</style>
</head>
<body>
  <header class="top">
    <div>
      <h1>Plano de trabalho — ${escape(data.userName)}</h1>
      <p class="muted small">
        Período: ${formatDate(data.startDate)} · ${data.numDays} dia${data.numDays > 1 ? "s" : ""} ·
        Gerado em ${formatDate(data.generatedAt)} ${data.generatedAt.toTimeString().slice(0, 5)}
      </p>
    </div>
  </header>
  <div class="summary">
    <strong>${totalTasks} tarefa(s) alocadas</strong> ·
    ${formatDuration(totalAllocated)} de ${formatDuration(totalCapacity)} de capacidade
    ${data.unassigned.length > 0 ? `· <span style="color:#dc2626">${data.unassigned.length} sem alocação</span>` : ""}
  </div>
  ${days}
  ${unassigned}
  <footer>
    Categorias: Análise (alta concentração) · Prazo (deadline) · Urgente · Rotina (admin) · Bloqueado (reunião).
    Tarefas com 📌 estão fixadas e não são realocadas automaticamente.
  </footer>
</body>
</html>`;
}
