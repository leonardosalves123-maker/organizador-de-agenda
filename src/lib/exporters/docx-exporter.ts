import {
  Document,
  Packer,
  Paragraph,
  HeadingLevel,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
  ShadingType,
} from "docx";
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

const CATEGORY_HEX: Record<TaskCategory, string> = {
  TAREFA: "15803D",
  PRAZO: "F59E0B",
  AUDIENCIA: "8B5CF6",
  EVENTO: "64748B",
};

const HEADER_SHADING = { type: ShadingType.SOLID, color: "F3F4F6", fill: "F3F4F6" };
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

function p(text: string, opts: { bold?: boolean; color?: string; size?: number } = {}): Paragraph {
  return new Paragraph({
    children: [
      new TextRun({
        text,
        bold: opts.bold,
        color: opts.color,
        size: opts.size,
      }),
    ],
  });
}

function headerCell(text: string): TableCell {
  return new TableCell({
    shading: HEADER_SHADING,
    children: [
      new Paragraph({
        children: [new TextRun({ text, bold: true, size: 18, color: "374151" })],
      }),
    ],
  });
}

function cell(children: Paragraph[]): TableCell {
  return new TableCell({ children });
}

function buildDayTable(day: ExportDay): Table {
  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        headerCell("Horário"),
        headerCell("Categoria"),
        headerCell("Tarefa"),
        headerCell("Duração"),
      ],
    }),
  ];

  for (const t of day.tasks) {
    const end = addMinutes(t.startTime, t.estimatedMinutes);
    const pinPrefix = t.fixedSlot ? "📌 " : "";
    const nameChildren: Paragraph[] = [
      new Paragraph({
        children: [new TextRun({ text: pinPrefix + t.name, bold: true })],
      }),
    ];
    if (t.notes) {
      nameChildren.push(
        new Paragraph({
          children: [new TextRun({ text: t.notes, italics: true, color: "6B7280", size: 18 })],
        }),
      );
    }
    rows.push(
      new TableRow({
        children: [
          cell([
            new Paragraph({
              children: [new TextRun({ text: `${t.startTime} – ${end}`, size: 20 })],
            }),
          ]),
          cell([
            new Paragraph({
              children: [
                new TextRun({
                  text: CATEGORY_PT[t.category],
                  color: CATEGORY_HEX[t.category],
                  bold: true,
                  size: 20,
                }),
              ],
            }),
          ]),
          cell(nameChildren),
          cell([
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({ text: formatDuration(t.estimatedMinutes), color: "6B7280", size: 20 }),
              ],
            }),
          ]),
        ],
      }),
    );
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows,
  });
}

function buildDaySection(day: ExportDay): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  out.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 80 },
      children: [
        new TextRun({
          text: `${WEEKDAY_PT[day.weekday]} — ${formatDate(day.date)}`,
          bold: true,
          size: 26,
        }),
      ],
    }),
  );

  if (!day.enabled) {
    out.push(p("Dia indisponível.", { color: "6B7280" }));
    return out;
  }

  out.push(
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: `Capacidade: ${formatDuration(day.allocatedMinutes)} / ${formatDuration(day.capacityMinutes)}`,
          color: "6B7280",
          size: 20,
        }),
      ],
    }),
  );

  if (day.forbiddenCategories.length > 0) {
    out.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: `Proibido neste dia: ${day.forbiddenCategories.map((c) => CATEGORY_PT[c]).join(", ")}`,
            color: "DC2626",
            size: 18,
            italics: true,
          }),
        ],
      }),
    );
  }

  if (day.tasks.length === 0) {
    out.push(p("Sem tarefas alocadas.", { color: "6B7280" }));
  } else {
    out.push(buildDayTable(day));
  }

  return out;
}

export async function exportToDocx(data: ExportData): Promise<Buffer> {
  const totalAllocated = data.days.reduce((s, d) => s + d.allocatedMinutes, 0);
  const totalCapacity = data.days.reduce((s, d) => s + d.capacityMinutes, 0);
  const totalTasks = data.days.reduce((s, d) => s + d.tasks.length, 0);

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [
        new TextRun({ text: `Plano de trabalho — ${data.userName}`, bold: true, size: 32 }),
      ],
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: `Período: ${formatDate(data.startDate)} · ${data.numDays} dia${data.numDays > 1 ? "s" : ""} · Gerado em ${formatDate(data.generatedAt)} ${data.generatedAt.toTimeString().slice(0, 5)}`,
          color: "6B7280",
          size: 20,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 240 },
      children: [
        new TextRun({ text: `${totalTasks} tarefa(s) alocadas · `, bold: true, size: 22 }),
        new TextRun({
          text: `${formatDuration(totalAllocated)} de ${formatDuration(totalCapacity)} de capacidade`,
          size: 22,
        }),
        ...(data.unassigned.length > 0
          ? [
              new TextRun({
                text: ` · ${data.unassigned.length} sem alocação`,
                bold: true,
                color: "DC2626",
                size: 22,
              }),
            ]
          : []),
      ],
    }),
  ];

  for (const day of data.days) {
    children.push(...buildDaySection(day));
  }

  if (data.unassigned.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 400, after: 120 },
        children: [new TextRun({ text: "Sem alocação", bold: true, color: "DC2626", size: 26 })],
      }),
    );
    for (const t of data.unassigned) {
      const dl = t.deadline ? ` · prazo ${formatDate(t.deadline)}` : "";
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          children: [
            new TextRun({
              text: `[${CATEGORY_PT[t.category]}] `,
              bold: true,
              color: CATEGORY_HEX[t.category],
            }),
            new TextRun({ text: `${t.name} — ${formatDuration(t.estimatedMinutes)}${dl}` }),
          ],
        }),
      );
    }
  }

  children.push(
    new Paragraph({
      spacing: { before: 600 },
      border: { top: { style: BorderStyle.SINGLE, size: 4, color: "E5E7EB" } },
      children: [
        new TextRun({
          text:
            "Legenda: Análise (alta concentração) · Prazo (deadline) · Urgente · Rotina (admin) · Bloqueado (reunião). Tarefas com 📌 estão fixadas e não são realocadas automaticamente.",
          color: "6B7280",
          italics: true,
          size: 18,
        }),
      ],
    }),
  );

  const doc = new Document({ sections: [{ children }] });
  return Packer.toBuffer(doc);
}
