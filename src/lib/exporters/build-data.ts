import { prisma } from "@/lib/db";
import { buildPreviewDiagnostics } from "@/lib/plan-preview";
import type { Task, TaskCategory } from "@/lib/types";
import type { ExportData } from "./types";

export async function buildExportData(
  userId: string,
  userName: string,
  startDate: Date,
  numDays: number,
): Promise<ExportData | { error: string }> {
  const config = await prisma.userConfig.findUnique({
    where: { userId },
    include: { breaks: true, weekdayRules: true },
  });
  if (!config) {
    return { error: "Sem configuração de parâmetros pessoais." };
  }

  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + numDays);

  const [segments, unassignedTasks] = await Promise.all([
    prisma.taskSegment.findMany({
      where: { task: { userId }, date: { gte: startDate, lt: endDate } },
      include: {
        task: { select: { id: true, name: true, category: true, notes: true, deadline: true, fixedSlot: true } },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    }),
    prisma.task.findMany({
      where: {
        userId,
        status: { in: ["PENDENTE", "EM_ANDAMENTO"] },
        dayAssigned: null,
      },
      orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    }),
  ]);

  const allocatedByISO = new Map<string, number>();
  for (const s of segments) {
    const iso = s.date.toISOString().slice(0, 10);
    allocatedByISO.set(iso, (allocatedByISO.get(iso) ?? 0) + s.minutes);
  }

  const diagnostics = buildPreviewDiagnostics({
    config,
    allocatedByISO,
    startDate,
    numDays,
  });

  function isSameDate(a: Date, b: Date) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  return {
    generatedAt: new Date(),
    userName,
    startDate,
    numDays,
    days: diagnostics.map((d) => ({
      date: d.date,
      weekday: d.weekday,
      enabled: d.enabled,
      capacityMinutes: d.capacityMinutes,
      allocatedMinutes: d.allocatedMinutes,
      forbiddenCategories: d.forbiddenCategories,
      tasks: segments
        .filter((s) => isSameDate(s.date, d.date))
        .map((s) => ({
          id: s.id,
          name: s.parts > 1 ? `${s.task.name} (parte ${s.part}/${s.parts})` : s.task.name,
          category: s.task.category as TaskCategory,
          startTime: s.startTime,
          estimatedMinutes: s.minutes,
          notes: s.task.notes,
          deadline: s.task.deadline,
          fixedSlot: s.task.fixedSlot,
        })),
    })),
    unassigned: unassignedTasks.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category as TaskCategory,
      estimatedMinutes: t.estimatedMinutes,
      deadline: t.deadline,
    })),
  };
}
