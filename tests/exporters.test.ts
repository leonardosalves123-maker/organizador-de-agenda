import { describe, it, expect } from "vitest";
import { exportToText } from "@/lib/exporters/text-exporter";
import { exportToHtml } from "@/lib/exporters/html-exporter";
import { exportToDocx } from "@/lib/exporters/docx-exporter";
import type { ExportData } from "@/lib/exporters/types";

const sample: ExportData = {
  generatedAt: new Date(2026, 4, 19, 9, 30),
  userName: "Dra. Teste",
  startDate: new Date(2026, 4, 18),
  numDays: 2,
  days: [
    {
      date: new Date(2026, 4, 18),
      weekday: 1,
      enabled: true,
      capacityMinutes: 480,
      allocatedMinutes: 240,
      forbiddenCategories: [],
      tasks: [
        {
          id: "t1",
          name: "Analisar contrato do caso Silva",
          category: "PRAZO",
          startTime: "08:00",
          estimatedMinutes: 120,
          notes: "Cliente quer revisão da cláusula 5",
          deadline: null,
          fixedSlot: false,
        },
        {
          id: "t2",
          name: "Reunião com cliente",
          category: "EVENTO",
          startTime: "14:00",
          estimatedMinutes: 120,
          notes: null,
          deadline: null,
          fixedSlot: true,
        },
      ],
    },
    {
      date: new Date(2026, 4, 19),
      weekday: 2,
      enabled: true,
      capacityMinutes: 480,
      allocatedMinutes: 0,
      forbiddenCategories: ["PRAZO"],
      tasks: [],
    },
  ],
  unassigned: [
    {
      id: "u1",
      name: "Petição inicial caso Pereira",
      category: "PRAZO",
      estimatedMinutes: 180,
      deadline: new Date(2026, 4, 25),
    },
  ],
};

describe("text exporter", () => {
  it("inclui nome do usuário, datas e tarefas", () => {
    const out = exportToText(sample);
    expect(out).toContain("Dra. Teste");
    expect(out).toContain("SEGUNDA-FEIRA");
    expect(out).toContain("18/05/2026");
    expect(out).toContain("Analisar contrato do caso Silva");
    expect(out).toContain("08:00–10:00");
    expect(out).toContain("[fixa]"); // marca tarefa pinada
    expect(out).toContain("SEM ALOCAÇÃO");
    expect(out).toContain("Petição inicial caso Pereira");
  });

  it("marca dia indisponível corretamente", () => {
    const out = exportToText({
      ...sample,
      days: [{ ...sample.days[0], enabled: false, tasks: [] }],
      unassigned: [],
    });
    expect(out).toContain("(dia indisponível)");
  });
});

describe("html exporter", () => {
  it("gera HTML standalone com doctype e estilos inline", () => {
    const out = exportToHtml(sample);
    expect(out.startsWith("<!doctype html>")).toBe(true);
    expect(out).toContain("<style>");
    expect(out).toContain("Dra. Teste");
    expect(out).toContain("Analisar contrato do caso Silva");
  });

  it("escapa caracteres HTML em nomes de tarefa", () => {
    const out = exportToHtml({
      ...sample,
      days: [
        {
          ...sample.days[0],
          tasks: [
            {
              ...sample.days[0].tasks[0],
              name: 'Tarefa com <script>alert("xss")</script>',
            },
          ],
        },
        sample.days[1],
      ],
    });
    expect(out).not.toContain("<script>alert");
    expect(out).toContain("&lt;script&gt;");
  });
});

describe("docx exporter", () => {
  it("retorna um buffer não vazio que começa com a assinatura ZIP do .docx", async () => {
    const buffer = await exportToDocx(sample);
    expect(buffer.length).toBeGreaterThan(1000);
    // .docx é um zip — os 2 primeiros bytes são "PK"
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
  });
});
