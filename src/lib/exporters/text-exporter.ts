import {
  type ExportData,
  WEEKDAY_PT,
  CATEGORY_PT,
  formatDate,
  formatDuration,
  addMinutes,
} from "./types";

function line(char = "-", n = 72): string {
  return char.repeat(n);
}

export function exportToText(data: ExportData): string {
  const out: string[] = [];

  out.push(line("="));
  out.push(`PLANO DE TRABALHO — ${data.userName}`);
  out.push(
    `Período: ${formatDate(data.startDate)} (${data.numDays} dia${data.numDays > 1 ? "s" : ""})`,
  );
  out.push(`Gerado em: ${formatDate(data.generatedAt)} ${data.generatedAt.toTimeString().slice(0, 5)}`);
  out.push(line("="));
  out.push("");

  // Resumo
  const totalAllocated = data.days.reduce((s, d) => s + d.allocatedMinutes, 0);
  const totalCapacity = data.days.reduce((s, d) => s + d.capacityMinutes, 0);
  const totalTasks = data.days.reduce((s, d) => s + d.tasks.length, 0);
  out.push(
    `RESUMO: ${totalTasks} tarefa(s) alocadas · ${formatDuration(totalAllocated)} / ${formatDuration(totalCapacity)} de capacidade`,
  );
  if (data.unassigned.length > 0) {
    out.push(`        ${data.unassigned.length} tarefa(s) SEM ALOCAÇÃO no horizonte`);
  }
  out.push("");

  // Dias
  for (const day of data.days) {
    out.push(line("-"));
    out.push(`${WEEKDAY_PT[day.weekday].toUpperCase()} — ${formatDate(day.date)}`);
    if (!day.enabled) {
      out.push("  (dia indisponível)");
      continue;
    }
    out.push(
      `  Capacidade: ${formatDuration(day.allocatedMinutes)} / ${formatDuration(day.capacityMinutes)}`,
    );
    if (day.forbiddenCategories.length > 0) {
      const labels = day.forbiddenCategories.map((c) => CATEGORY_PT[c]).join(", ");
      out.push(`  Proibido neste dia: ${labels}`);
    }
    out.push("");
    if (day.tasks.length === 0) {
      out.push("  · sem tarefas alocadas");
    } else {
      for (const t of day.tasks) {
        const end = addMinutes(t.startTime, t.estimatedMinutes);
        const pin = t.fixedSlot ? " [fixa]" : "";
        out.push(
          `  ${t.startTime}–${end}  [${CATEGORY_PT[t.category].padEnd(8)}]  ${t.name}${pin}`,
        );
        if (t.notes) {
          for (const noteLine of t.notes.split(/\r?\n/)) {
            out.push(`              ${noteLine}`);
          }
        }
      }
    }
    out.push("");
  }

  if (data.unassigned.length > 0) {
    out.push(line("-"));
    out.push("SEM ALOCAÇÃO");
    out.push(line("-"));
    for (const t of data.unassigned) {
      const deadline = t.deadline ? ` · prazo ${formatDate(t.deadline)}` : "";
      out.push(
        `  · [${CATEGORY_PT[t.category]}] ${t.name} — ${formatDuration(t.estimatedMinutes)}${deadline}`,
      );
    }
    out.push("");
  }

  out.push(line("="));
  out.push(
    "Legenda: [Análise] alta concentração · [Prazo] deadline · [Urgente] sem data fixa · [Rotina] admin · [Bloqueado] reunião",
  );
  out.push(line("="));

  return out.join("\n");
}
