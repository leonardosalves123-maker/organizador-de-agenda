"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import type { TaskCategory } from "@/lib/types";
import { serializeForbidden } from "@/lib/types";

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const breakSchema = z.object({
  startTime: z.string().regex(TIME_REGEX, "Horário inválido (use HH:mm)"),
  durationMinutes: z.coerce.number().int().min(5).max(180),
  label: z.string().optional().nullable(),
});

const weekdayRuleSchema = z.object({
  weekday: z.coerce.number().int().min(0).max(6),
  enabled: z.coerce.boolean(),
  customStart: z.string().regex(TIME_REGEX).optional().nullable().or(z.literal("")),
  customEnd: z.string().regex(TIME_REGEX).optional().nullable().or(z.literal("")),
  forbiddenCategories: z.array(z.string()).default([]),
  notes: z.string().optional().nullable(),
});

const configSchema = z.object({
  workStart: z.string().regex(TIME_REGEX),
  workEnd: z.string().regex(TIME_REGEX),
  lunchStart: z.string().regex(TIME_REGEX),
  lunchEnd: z.string().regex(TIME_REGEX),
  bufferMinutes: z.coerce.number().int().min(0).max(240),
  timezone: z.string().min(1).max(64).default("America/Sao_Paulo"),
  breaks: z.array(breakSchema),
  weekdayRules: z.array(weekdayRuleSchema).length(7),
});

export type ConfigFormState = {
  ok: boolean;
  message: string;
  errors?: Record<string, string>;
};

export async function saveConfig(_prev: ConfigFormState, formData: FormData): Promise<ConfigFormState> {
  const user = await getActiveUser();

  // Parse breaks (formato: breaks[i].field)
  const breaks: z.input<typeof breakSchema>[] = [];
  let i = 0;
  while (formData.has(`breaks[${i}].startTime`)) {
    breaks.push({
      startTime: String(formData.get(`breaks[${i}].startTime`) ?? ""),
      durationMinutes: Number(formData.get(`breaks[${i}].durationMinutes`) ?? 15),
      label: (formData.get(`breaks[${i}].label`) as string) || null,
    });
    i++;
  }

  // Parse regras semanais (7 dias, 0..6)
  const weekdayRules: z.input<typeof weekdayRuleSchema>[] = [];
  for (let w = 0; w < 7; w++) {
    const forbidden = formData.getAll(`weekday[${w}].forbidden`).map(String);
    weekdayRules.push({
      weekday: w,
      enabled: formData.get(`weekday[${w}].enabled`) === "on",
      customStart: (formData.get(`weekday[${w}].customStart`) as string) || null,
      customEnd: (formData.get(`weekday[${w}].customEnd`) as string) || null,
      forbiddenCategories: forbidden,
      notes: (formData.get(`weekday[${w}].notes`) as string) || null,
    });
  }

  const parsed = configSchema.safeParse({
    workStart: formData.get("workStart"),
    workEnd: formData.get("workEnd"),
    lunchStart: formData.get("lunchStart"),
    lunchEnd: formData.get("lunchEnd"),
    bufferMinutes: formData.get("bufferMinutes"),
    timezone: formData.get("timezone") || "America/Sao_Paulo",
    breaks,
    weekdayRules,
  });

  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      errors[issue.path.join(".")] = issue.message;
    }
    return { ok: false, message: "Verifique os campos destacados.", errors };
  }

  const data = parsed.data;

  // Validações cruzadas
  if (data.workStart >= data.workEnd) {
    return { ok: false, message: "Encerramento deve ser depois do início." };
  }
  if (data.lunchStart >= data.lunchEnd) {
    return { ok: false, message: "Fim do almoço deve ser depois do início." };
  }

  await prisma.userConfig.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      workStart: data.workStart,
      workEnd: data.workEnd,
      lunchStart: data.lunchStart,
      lunchEnd: data.lunchEnd,
      bufferMinutes: data.bufferMinutes,
      timezone: data.timezone,
      breaks: {
        create: data.breaks.map((b, idx) => ({
          startTime: b.startTime,
          durationMinutes: b.durationMinutes,
          label: b.label ?? null,
          order: idx,
        })),
      },
      weekdayRules: {
        create: data.weekdayRules.map((r) => ({
          weekday: r.weekday,
          enabled: r.enabled,
          customStart: r.customStart || null,
          customEnd: r.customEnd || null,
          forbiddenCategories: serializeForbidden(r.forbiddenCategories as TaskCategory[]),
          notes: r.notes ?? null,
        })),
      },
    },
    update: {
      workStart: data.workStart,
      workEnd: data.workEnd,
      lunchStart: data.lunchStart,
      lunchEnd: data.lunchEnd,
      bufferMinutes: data.bufferMinutes,
      timezone: data.timezone,
      breaks: {
        deleteMany: {},
        create: data.breaks.map((b, idx) => ({
          startTime: b.startTime,
          durationMinutes: b.durationMinutes,
          label: b.label ?? null,
          order: idx,
        })),
      },
      weekdayRules: {
        deleteMany: {},
        create: data.weekdayRules.map((r) => ({
          weekday: r.weekday,
          enabled: r.enabled,
          customStart: r.customStart || null,
          customEnd: r.customEnd || null,
          forbiddenCategories: serializeForbidden(r.forbiddenCategories as TaskCategory[]),
          notes: r.notes ?? null,
        })),
      },
    },
  });

  revalidatePath("/configuracoes");
  return { ok: true, message: "Configurações salvas." };
}
