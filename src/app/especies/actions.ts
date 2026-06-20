"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isUserAdmin } from "@/lib/user";
import { TASK_CATEGORIES } from "@/lib/types";

export type SpeciesFormState = { ok: boolean; message: string } | null;

async function requireAdmin() {
  const me = await getCurrentUser();
  if (!isUserAdmin(me)) throw new Error("Apenas administradores podem gerenciar espécies de tarefa.");
  return me;
}

// Isolamento: confirma que a espécie pertence ao escritório do admin.
async function assertSameOrgType(id: string, orgId: string | null): Promise<boolean> {
  const t = await prisma.taskType.findUnique({ where: { id }, select: { orgId: true } });
  return !!t && t.orgId === orgId;
}

const schema = z.object({
  name: z.string().trim().min(2, "Nome muito curto").max(120),
  estimatedMinutes: z.coerce.number().int().min(5).max(960),
  category: z.enum(TASK_CATEGORIES),
  // Marca a espécie como "Análise" (sempre PRAZO): o motor a agenda de manhã.
  isAnalysis: z.coerce.boolean().optional().default(false),
  keywords: z.string().max(500).optional().default(""),
});

function parse(formData: FormData) {
  return schema.safeParse({
    name: formData.get("name"),
    estimatedMinutes: formData.get("estimatedMinutes"),
    category: formData.get("category"),
    isAnalysis: formData.get("isAnalysis") === "on",
    keywords: formData.get("keywords") ?? "",
  });
}

// Normaliza keywords: minúsculas, sem espaços extras, separadas por vírgula.
function normKeywords(raw: string): string {
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .join(",");
}

export async function createTaskType(_prev: SpeciesFormState, formData: FormData): Promise<SpeciesFormState> {
  const me = await requireAdmin();
  const parsed = parse(formData);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  // Unicidade do nome por ESCRITÓRIO.
  const existing = await prisma.taskType.findFirst({
    where: { orgId: me.orgId, name: { equals: parsed.data.name, mode: "insensitive" } },
  });
  if (existing) return { ok: false, message: "Já existe uma espécie com esse nome." };

  await prisma.taskType.create({
    data: {
      name: parsed.data.name,
      orgId: me.orgId,
      estimatedMinutes: parsed.data.estimatedMinutes,
      category: parsed.data.category,
      isAnalysis: parsed.data.isAnalysis,
      keywords: normKeywords(parsed.data.keywords ?? ""),
    },
  });
  revalidatePath("/especies");
  return { ok: true, message: `Espécie "${parsed.data.name}" criada.` };
}

export async function updateTaskType(id: string, formData: FormData): Promise<SpeciesFormState> {
  const me = await requireAdmin();
  if (!(await assertSameOrgType(id, me.orgId))) return { ok: false, message: "Espécie fora do seu escritório." };
  const parsed = parse(formData);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  await prisma.taskType.update({
    where: { id },
    data: {
      name: parsed.data.name,
      estimatedMinutes: parsed.data.estimatedMinutes,
      category: parsed.data.category,
      isAnalysis: parsed.data.isAnalysis,
      keywords: normKeywords(parsed.data.keywords ?? ""),
    },
  });
  revalidatePath("/especies");
  return { ok: true, message: "Espécie atualizada." };
}

export async function toggleTaskTypeActive(id: string, active: boolean) {
  const me = await requireAdmin();
  if (!(await assertSameOrgType(id, me.orgId))) return;
  await prisma.taskType.update({ where: { id }, data: { active } });
  revalidatePath("/especies");
}

export async function deleteTaskType(id: string) {
  const me = await requireAdmin();
  if (!(await assertSameOrgType(id, me.orgId))) return;
  // onDelete: SetNull no schema → tarefas existentes apenas perdem a referência.
  await prisma.taskType.delete({ where: { id } });
  revalidatePath("/especies");
}
