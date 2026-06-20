"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { normNameForDedup, matchesExisting, findExistingId } from "@/lib/task-dedup";
import { reorganizeAfterEdit, regenerateForMonth } from "@/app/plano/actions";
import { assertCanAdvance } from "@/lib/month-close";
import { TASK_CATEGORIES, TASK_STATUSES, type TaskCategory, type TaskStatus } from "@/lib/types";

// Tempo padrão por categoria quando não há espécie casada. Espelha
// DEFAULT_ESTIMATES do pdf-parser; usado como snapshot em standardMinutes.
const CATEGORY_STANDARD_MINUTES: Record<TaskCategory, number> = {
  TAREFA: 30,
  PRAZO: 90,
  AUDIENCIA: 60,
  EVENTO: 60,
};

// Resolve o tempo padrão de referência: o da espécie (catálogo), se houver,
// senão o default da categoria. É o snapshot fixo para a variância do admin.
async function resolveStandardMinutes(
  taskTypeId: string | null,
  category: TaskCategory,
  typeStdMap?: Map<string, number>,
): Promise<number> {
  if (taskTypeId) {
    const fromMap = typeStdMap?.get(taskTypeId);
    if (typeof fromMap === "number") return fromMap;
    const tt = await prisma.taskType.findUnique({
      where: { id: taskTypeId },
      select: { estimatedMinutes: true },
    });
    if (tt) return tt.estimatedMinutes;
  }
  return CATEGORY_STANDARD_MINUTES[category];
}

const taskSchema = z.object({
  name: z.string().min(1, "Nome obrigatório").max(500),
  category: z.enum(TASK_CATEGORIES),
  estimatedMinutes: z.coerce.number().int().min(5).max(60 * 16),
  // Prazo obrigatório: só grava a tarefa com uma previsão de prazo definida.
  deadline: z
    .string()
    .min(1, "Prazo obrigatório")
    .transform((v) => new Date(v)),
  notes: z.string().max(2000).optional().nullable(),
  fixedDay: z.coerce.boolean().optional().default(false),
  // Horário (audiências/eventos/sustentações). Quando definido, crava o horário
  // (fixedSlot) e ancora ao dia do prazo. Vazio = sem horário fixo.
  startTime: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && /^\d{2}:\d{2}$/.test(v) ? v : null)),
  taskTypeId: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
});

export type TaskFormState = {
  ok: boolean;
  message: string;
  errors?: Record<string, string>;
};

function parseTask(formData: FormData) {
  return taskSchema.safeParse({
    name: formData.get("name"),
    category: formData.get("category"),
    estimatedMinutes: formData.get("estimatedMinutes"),
    deadline: formData.get("deadline") || "",
    notes: formData.get("notes") || null,
    fixedDay: formData.get("fixedDay") === "on",
    startTime: formData.get("startTime") || null,
    taskTypeId: formData.get("taskTypeId") || null,
  });
}

function flatten(parsed: z.SafeParseError<unknown>): TaskFormState {
  const errors: Record<string, string> = {};
  for (const issue of parsed.error.issues) errors[issue.path.join(".")] = issue.message;
  return { ok: false, message: "Verifique os campos destacados.", errors };
}

// Só aceita caminho interno ("/algo"), evitando open-redirect. Default: /tarefas.
function safeReturnTo(formData: FormData): string {
  const raw = String(formData.get("returnTo") ?? "");
  return /^\/(?!\/)/.test(raw) ? raw : "/tarefas";
}

// Gera as datas de ocorrência de uma recorrência (a partir do prazo até a data limite).
function recurrenceDates(start: Date, until: Date, freq: string): Date[] {
  const out: Date[] = [];
  const cur = new Date(start);
  let guard = 0;
  while (cur <= until && guard < 366) {
    guard++;
    const weekday = cur.getDay();
    if (freq === "weekday") {
      if (weekday >= 1 && weekday <= 5) out.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    } else if (freq === "daily") {
      out.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    } else if (freq === "weekly") {
      out.push(new Date(cur));
      cur.setDate(cur.getDate() + 7);
    } else if (freq === "biweekly") {
      out.push(new Date(cur));
      cur.setDate(cur.getDate() + 14);
    } else if (freq === "monthly") {
      out.push(new Date(cur));
      cur.setMonth(cur.getMonth() + 1);
    } else {
      break;
    }
    if (out.length >= 200) break;
  }
  return out;
}

export async function createTask(_prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const user = await getActiveUser();
  // Trava de fechamento de mês (se o admin ligou): bloqueia avançar com mês
  // anterior em aberto e com pendências.
  try {
    await assertCanAdvance(user.id);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Avanço bloqueado pela trava de mês." };
  }
  const parsed = parseTask(formData);
  if (!parsed.success) return flatten(parsed);

  const recurrence = String(formData.get("recurrence") ?? "none");
  const repeatUntilStr = String(formData.get("repeatUntil") ?? "");
  const base = parsed.data;
  // Horário definido (audiência/evento) → crava horário e ancora ao dia.
  const hasTime = !!base.startTime;
  const fixedSlot = hasTime;
  // Snapshot do tempo padrão (espécie ou categoria) antes de qualquer edição.
  const standardMinutes = await resolveStandardMinutes(base.taskTypeId, base.category);
  // Com horário fixo ou "manter no dia", a tarefa fica ancorada ao dia do prazo.
  const anchorToDay = fixedSlot || base.fixedDay;

  if (recurrence !== "none" && repeatUntilStr) {
    const until = new Date(repeatUntilStr + "T00:00:00");
    const dates = recurrenceDates(base.deadline, until, recurrence);
    if (dates.length === 0) {
      return { ok: false, message: "Recorrência sem datas válidas — confira o prazo e a data limite." };
    }
    await prisma.task.createMany({
      data: dates.map((d) => ({
        name: base.name,
        category: base.category,
        estimatedMinutes: base.estimatedMinutes,
        standardMinutes,
        notes: base.notes ?? null,
        fixedDay: base.fixedDay,
        fixedSlot,
        startTime: base.startTime,
        taskTypeId: base.taskTypeId,
        deadline: d,
        dayAssigned: anchorToDay ? d : null,
        userId: user.id,
      })),
    });
  } else {
    const dayAssigned = anchorToDay ? base.deadline : null;
    await prisma.task.create({
      data: { ...base, fixedSlot, standardMinutes, dayAssigned, userId: user.id },
    });
  }
  revalidatePath("/tarefas");
  revalidatePath("/calendario");
  revalidatePath("/plano");
  redirect(safeReturnTo(formData));
}

export async function updateTask(
  id: string,
  _prev: TaskFormState,
  formData: FormData,
): Promise<TaskFormState> {
  const user = await getActiveUser();
  const parsed = parseTask(formData);
  if (!parsed.success) return flatten(parsed);

  // Estado anterior — para detectar o que mudou (duração/prazo) e readequar o plano.
  const prev = await prisma.task.findFirst({
    where: { id, userId: user.id },
    select: { estimatedMinutes: true, deadline: true, startTime: true },
  });

  const data = parsed.data;
  const hasTime = !!data.startTime;
  // fixedSlot acompanha o horário: com horário definido, crava; sem, libera.
  const fixedSlot = hasTime;
  // Com horário fixo ou "manter no dia", ancora ao dia do prazo.
  const anchorToDay = fixedSlot || data.fixedDay;
  const extra = anchorToDay ? { dayAssigned: data.deadline } : {};
  await prisma.task.updateMany({
    where: { id, userId: user.id },
    data: { ...data, fixedSlot, ...extra },
  });

  const estimateChanged = !!prev && prev.estimatedMinutes !== data.estimatedMinutes;
  const deadlineChanged =
    !!prev && (prev.deadline?.getTime() ?? null) !== (data.deadline?.getTime() ?? null);
  // Plano interativo: ao editar a tarefa (duração, prazo, horário), o sistema
  // readequa o plano automaticamente com MÍNIMA alteração — recoloca esta tarefa
  // (com a nova duração / no novo prazo) e mantém o resto parado se couber.
  await reorganizeAfterEdit(id, { estimateChanged, deadlineChanged });
  revalidatePath("/tarefas");
  revalidatePath("/calendario");
  revalidatePath("/plano");
  revalidatePath("/dashboard");
  redirect(safeReturnTo(formData));
}

export async function deleteTask(id: string) {
  const user = await getActiveUser();
  await prisma.task.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/tarefas");
  revalidatePath("/calendario");
  revalidatePath("/plano");
  revalidatePath("/dashboard");
}

// Apaga TODAS as tarefas da agenda ativa (a do usuário, ou a que o admin está
// "vendo como"). Mantém intactas as reservas de dias/feriados e a configuração.
export async function deleteAllTasks(): Promise<{ ok: boolean; count: number }> {
  const user = await getActiveUser();
  const r = await prisma.task.deleteMany({ where: { userId: user.id } });
  revalidatePath("/tarefas");
  revalidatePath("/plano");
  revalidatePath("/calendario");
  revalidatePath("/dashboard");
  return { ok: true, count: r.count };
}

// ---------------------------------------------------------------------------
// Ações em lote (seleção de uma, várias ou todas as tarefas)
// ---------------------------------------------------------------------------
const CATEGORIES = TASK_CATEGORIES;
const STATUSES = ["PENDENTE", "EM_ANDAMENTO", "AGUARDANDO", "CONCLUIDA"] as const;

export async function bulkDeleteTasks(ids: string[]): Promise<{ ok: boolean; count: number }> {
  const user = await getActiveUser();
  if (!ids.length) return { ok: true, count: 0 };
  const r = await prisma.task.deleteMany({ where: { id: { in: ids }, userId: user.id } });
  revalidatePath("/tarefas");
  revalidatePath("/plano");
  revalidatePath("/calendario");
  revalidatePath("/dashboard");
  return { ok: true, count: r.count };
}

export type BulkPatch = {
  category?: TaskCategory;
  status?: TaskStatus;
  deadline?: string | null; // undefined = não mexe; null = limpa; string = define
  estimatedMinutes?: number;
  fixedDay?: boolean;
};

export async function bulkUpdateTasks(
  ids: string[],
  patch: BulkPatch,
): Promise<{ ok: boolean; count: number }> {
  const user = await getActiveUser();
  if (!ids.length) return { ok: true, count: 0 };

  const data: {
    category?: TaskCategory;
    status?: TaskStatus;
    deadline?: Date | null;
    estimatedMinutes?: number;
    fixedDay?: boolean;
    completedAt?: Date | null;
  } = {};
  if (patch.category && (CATEGORIES as readonly string[]).includes(patch.category))
    data.category = patch.category;
  if (patch.status && (STATUSES as readonly string[]).includes(patch.status)) {
    data.status = patch.status;
    // Acompanha a data de conclusão junto com a mudança de status (base do dashboard).
    data.completedAt = patch.status === "CONCLUIDA" ? new Date() : null;
  }
  if (typeof patch.estimatedMinutes === "number")
    data.estimatedMinutes = Math.min(960, Math.max(5, Math.round(patch.estimatedMinutes)));
  if (patch.deadline !== undefined) data.deadline = patch.deadline ? new Date(patch.deadline) : null;
  if (typeof patch.fixedDay === "boolean") data.fixedDay = patch.fixedDay;

  if (Object.keys(data).length > 0) {
    await prisma.task.updateMany({ where: { id: { in: ids }, userId: user.id }, data });
  }

  // "Manter no dia" = true → ancora cada tarefa ao seu próprio prazo.
  if (patch.fixedDay === true) {
    const ts = await prisma.task.findMany({
      where: { id: { in: ids }, userId: user.id },
      select: { id: true, deadline: true },
    });
    for (const t of ts) {
      if (t.deadline) await prisma.task.update({ where: { id: t.id }, data: { dayAssigned: t.deadline } });
    }
  }

  // Recalcula o plano (incremental, mínima alteração) para que a mudança apareça:
  // sem isto, marcar "manter no dia" ancorava a tarefa mas NÃO criava o segmento —
  // e o plano (grade/timeline/calendário) é renderizado a partir dos segmentos, então
  // a tarefa ficava invisível. Também encaixa tarefas sem dia afetadas pelo lote.
  if (Object.keys(data).length > 0) {
    await regenerateForMonth();
  }

  revalidatePath("/tarefas");
  revalidatePath("/plano");
  revalidatePath("/calendario");
  revalidatePath("/dashboard");
  return { ok: true, count: ids.length };
}

export async function setTaskStatus(id: string, status: TaskStatus) {
  const user = await getActiveUser();
  await prisma.task.updateMany({
    where: { id, userId: user.id },
    data: { status, completedAt: status === "CONCLUIDA" ? new Date() : null },
  });
  revalidatePath("/tarefas");
  revalidatePath("/calendario");
  revalidatePath("/plano");
  revalidatePath("/dashboard");
}

const bulkSchema = z.object({
  tasks: z
    .array(
      z.object({
        name: z.string().min(1).max(500),
        category: z.enum(TASK_CATEGORIES),
        estimatedMinutes: z.coerce.number().int().min(5).max(60 * 16),
        // Prazo obrigatório também na importação: só grava com prazo atribuído.
        deadline: z
          .string()
          .min(1, "Prazo obrigatório")
          .transform((v) => new Date(v)),
        notes: z.string().max(2000).optional().nullable(),
        fixedSlot: z.boolean().optional().default(false),
        fixedDay: z.boolean().optional().default(false),
        startTime: z.string().nullable().optional().default(null),
        dayAssigned: z
          .string()
          .optional()
          .nullable()
          .transform((v) => (v ? new Date(v) : null)),
        taskTypeId: z.string().nullable().optional().default(null),
        // Situação lida do PDF (Astrea). Atos cumpridos/cancelados entram como
        // CONCLUIDA, com a data de cumprimento em completedAt — refletindo a
        // realidade (fora do plano, dentro da produtividade).
        status: z.enum(TASK_STATUSES).optional().default("PENDENTE"),
        completedAt: z
          .string()
          .optional()
          .nullable()
          .transform((v) => (v ? new Date(v) : null)),
        // Por linha: força atualizar a tarefa existente (ex.: usuário editou o
        // prazo na pré-visualização). Aplica mesmo sem o "sobrepor" global.
        overwrite: z.boolean().optional().default(false),
      }),
    )
    .min(1),
});

export async function bulkCreateTasks(
  input: {
    tasks: Array<{
      name: string;
      category: TaskCategory;
      estimatedMinutes: number;
      deadline: string | null;
      notes: string | null;
      fixedSlot?: boolean;
      fixedDay?: boolean;
      startTime?: string | null;
      dayAssigned?: string | null;
      taskTypeId?: string | null;
      status?: TaskStatus;
      completedAt?: string | null;
      overwrite?: boolean;
    }>;
    // Quando true, atos já cadastrados são ATUALIZADOS com os dados do import
    // (categoria/estimativa/espécie/prazo) em vez de preservados. Padrão: false.
    // Também pode vir por linha (task.overwrite) para tarefas editadas.
    overwrite?: boolean;
  },
): Promise<{ ok: boolean; created: number; updated: number; skipped: number; message: string }> {
  const user = await getActiveUser();
  try {
    await assertCanAdvance(user.id);
  } catch (e) {
    return {
      ok: false,
      created: 0,
      updated: 0,
      skipped: 0,
      message: e instanceof Error ? e.message : "Avanço bloqueado pela trava de mês.",
    };
  }
  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) {
    // Mensagem específica: identifica a LINHA e o CAMPO que invalidaram o lote,
    // em vez de um genérico "Dados inválidos". O path do Zod é ["tasks", idx, campo].
    const issue = parsed.error.issues[0];
    const idx = typeof issue?.path[1] === "number" ? (issue.path[1] as number) : null;
    const field = issue?.path[2] != null ? String(issue.path[2]) : null;
    const fieldLabels: Record<string, string> = {
      name: "nome (1 a 500 caracteres)",
      category: "categoria",
      estimatedMinutes: "estimativa em minutos (entre 5 e 960)",
      deadline: "prazo",
      notes: "observações",
      startTime: "horário",
      dayAssigned: "dia",
    };
    const fieldLabel = field ? (fieldLabels[field] ?? field) : "dados";
    const rowName = idx != null ? input.tasks[idx]?.name : undefined;
    const where =
      idx != null
        ? `Linha ${idx + 1}${rowName ? ` ("${String(rowName).slice(0, 50)}")` : ""}`
        : "Lote";
    return {
      ok: false,
      created: 0,
      updated: 0,
      skipped: 0,
      message: `${where}: ${fieldLabel} inválido. Revise essa linha e tente de novo.`,
    };
  }

  const overwrite = input.overwrite === true;

  // Carrega tarefas existentes para deduplicar por (processo + ação) = nome normalizado.
  const existing = await prisma.task.findMany({
    where: { userId: user.id },
    select: { id: true, name: true },
  });
  // Lista (id + chave) para casar o ato existente; e chaves vistas (banco + lote).
  const existingList = existing.map((e) => ({ id: e.id, key: normNameForDedup(e.name) }));
  const seenKeys: string[] = existing.map((e) => e.name).map(normNameForDedup);

  // Mapa taskTypeId → estimativa padrão da espécie, para o snapshot standardMinutes.
  const typeIds = [...new Set(parsed.data.tasks.map((t) => t.taskTypeId).filter((v): v is string => !!v))];
  const types = typeIds.length
    ? await prisma.taskType.findMany({ where: { id: { in: typeIds }, orgId: user.orgId }, select: { id: true, estimatedMinutes: true } })
    : [];
  const typeStdMap = new Map(types.map((t) => [t.id, t.estimatedMinutes]));
  const stdFor = (taskTypeId: string | null, category: TaskCategory) => {
    const fromType = taskTypeId ? typeStdMap.get(taskTypeId) : undefined;
    return typeof fromType === "number" ? fromType : CATEGORY_STANDARD_MINUTES[category];
  };

  const toCreate: Array<{
    name: string;
    category: TaskCategory;
    estimatedMinutes: number;
    standardMinutes: number;
    deadline: Date | null;
    notes: string | null;
    fixedSlot: boolean;
    fixedDay: boolean;
    startTime: string | null;
    dayAssigned: Date | null;
    taskTypeId: string | null;
    status: TaskStatus;
    completedAt: Date | null;
    userId: string;
  }> = [];
  const toUpdate: Array<{ id: string; data: Record<string, unknown> }> = [];
  const updatedIds = new Set<string>();
  let skipped = 0;

  for (const t of parsed.data.tasks) {
    const key = normNameForDedup(t.name);
    const existingId = findExistingId(key, existingList);
    if (existingId) {
      // Já existe. Padrão: preserva intacta. Com overwrite (global ou da linha,
      // ex.: prazo editado): atualiza os dados. Marca a chave como vista para que
      // duplicatas no lote não sejam recriadas; evita atualizar a mesma 2x.
      seenKeys.push(key);
      if ((overwrite || t.overwrite) && !updatedIds.has(existingId)) {
        updatedIds.add(existingId);
        toUpdate.push({
          id: existingId,
          data: {
            category: t.category,
            estimatedMinutes: t.estimatedMinutes,
            standardMinutes: stdFor(t.taskTypeId ?? null, t.category),
            deadline: t.deadline,
            notes: t.notes ?? null,
            taskTypeId: t.taskTypeId ?? null,
            ...(t.fixedSlot !== undefined ? { fixedSlot: t.fixedSlot } : {}),
            ...(t.fixedDay !== undefined ? { fixedDay: t.fixedDay } : {}),
            ...(t.startTime !== undefined ? { startTime: t.startTime } : {}),
            ...(t.dayAssigned !== undefined ? { dayAssigned: t.dayAssigned } : {}),
            // Atualiza a situação/conclusão lida do PDF (reimportação reflete o que mudou).
            status: t.status,
            completedAt: t.completedAt ?? null,
          },
        });
      } else {
        skipped++;
      }
      continue;
    }
    // Dedup também dentro do próprio lote (evita duas linhas iguais).
    if (matchesExisting(key, seenKeys)) {
      skipped++;
      continue;
    }
    seenKeys.push(key);
    // `overwrite` é um sinal de controle da linha (não é coluna de Task).
    // Removemos antes do spread para não vazar para o createMany do Prisma.
    const { overwrite: _rowOverwrite, ...taskData } = t;
    toCreate.push({
      ...taskData,
      standardMinutes: stdFor(t.taskTypeId ?? null, t.category),
      notes: t.notes ?? null,
      taskTypeId: t.taskTypeId ?? null,
      userId: user.id,
    });
  }

  let created = 0;
  if (toCreate.length) {
    const result = await prisma.task.createMany({ data: toCreate });
    created = result.count;
  }
  let updated = 0;
  for (const u of toUpdate) {
    await prisma.task.updateMany({ where: { id: u.id, userId: user.id }, data: u.data });
    updated++;
  }

  // Recalcula o plano (incremental) para que as tarefas importadas já entrem na
  // grade: as flexíveis são encaixadas e as "manter no dia"/com horário ganham
  // segmento no seu dia. Sem isto, o import só criava as tarefas e elas só
  // apareciam no plano após uma geração manual.
  if (created > 0 || updated > 0) {
    await regenerateForMonth();
  }

  revalidatePath("/tarefas");
  revalidatePath("/plano");
  revalidatePath("/calendario");
  revalidatePath("/dashboard");
  const parts = [`${created} nova(s) adicionada(s)`];
  if (updated) parts.push(`${updated} sobreposta(s)`);
  if (skipped) parts.push(`${skipped} já existia(m) — mantida(s) intacta(s)`);
  return { ok: true, created, updated, skipped, message: parts.join(", ") + "." };
}
