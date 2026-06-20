"use server";

import { parseAgendaText, type ParsedTask } from "@/lib/pdf-parser";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { normNameForDedup, findExistingId } from "@/lib/task-dedup";
import { isTaskCategory, type TaskCategory } from "@/lib/types";

export type PreviewTask = ParsedTask & {
  exists: boolean;
  // Id da tarefa já cadastrada que casa com este ato (para a opção de sobrepor).
  existingId: string | null;
  taskTypeId: string | null;
  typeName: string | null;
};

// Remove acentos e baixa caixa para casar nomes do PDF com as keywords das espécies.
function deaccent(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export type PreviewResult =
  | { ok: true; tasks: PreviewTask[]; pages: number; chars: number }
  | { ok: false; message: string };

export async function previewPdf(formData: FormData): Promise<PreviewResult> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Selecione um arquivo PDF." };
  }
  if (file.type && !file.type.includes("pdf")) {
    return { ok: false, message: "O arquivo precisa ser um PDF." };
  }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, message: "PDF acima de 10 MB. Reduza ou divida o arquivo." };
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    // Import direto do módulo interno evita o bug do index.js do pdf-parse
    // (que tenta ler um arquivo de teste quando carregado).
    const pdfParse = (await import("pdf-parse/lib/pdf-parse.js")).default as (
      data: Buffer,
    ) => Promise<{ text: string; numpages: number }>;
    const result = await pdfParse(buffer);
    const parsed = parseAgendaText(result.text);

    // Marca quais já existem na agenda do usuário (por processo+ação = nome normalizado),
    // para a reimportação adicionar só as novas, sem mexer no que já foi feito.
    const user = await getActiveUser();
    const existing = await prisma.task.findMany({
      where: { userId: user.id },
      select: { id: true, name: true },
    });
    const existingList = existing.map((e) => ({ id: e.id, key: normNameForDedup(e.name) }));

    // Espécies ativas para casar por palavra-chave. Keywords mais longas primeiro
    // (match mais específico vence). Aplica tempo + categoria da espécie ao casar.
    const speciesList = await prisma.taskType.findMany({
      where: { active: true, keywords: { not: "" }, orgId: user.orgId },
      select: { id: true, name: true, estimatedMinutes: true, category: true, keywords: true },
    });
    const speciesMatchers = speciesList
      .flatMap((s) =>
        s.keywords
          .split(",")
          .map((k) => deaccent(k.trim()))
          .filter(Boolean)
          .map((kw) => ({ kw, s })),
      )
      .sort((a, b) => b.kw.length - a.kw.length);

    const tasks: PreviewTask[] = parsed.map((t) => {
      const hay = deaccent(t.name);
      const hit = speciesMatchers.find((m) => hay.includes(m.kw));
      const cat: TaskCategory = hit && isTaskCategory(hit.s.category) ? hit.s.category : t.category;
      const existingId = findExistingId(normNameForDedup(t.name), existingList);
      return {
        ...t,
        estimatedMinutes: hit ? hit.s.estimatedMinutes : t.estimatedMinutes,
        category: cat,
        exists: existingId !== null,
        existingId,
        taskTypeId: hit ? hit.s.id : null,
        typeName: hit ? hit.s.name : null,
      };
    });

    return { ok: true, tasks, pages: result.numpages, chars: result.text.length };
  } catch (err) {
    console.error("[previewPdf] falhou:", err);
    return { ok: false, message: "Não foi possível ler o PDF. Verifique se o arquivo não está corrompido ou protegido." };
  }
}
