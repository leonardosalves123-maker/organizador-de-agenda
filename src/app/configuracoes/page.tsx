import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { ConfigForm, type ConfigInitialData } from "@/components/config-form";
import type { TaskCategory } from "@/lib/types";
import { parseForbidden } from "@/lib/types";

export const dynamic = "force-dynamic";

const DEFAULTS: ConfigInitialData = {
  workStart: "08:00",
  workEnd: "18:00",
  lunchStart: "12:00",
  lunchEnd: "13:00",
  bufferMinutes: 60,
  timezone: "America/Sao_Paulo",
  breaks: [],
  weekdayRules: [0, 1, 2, 3, 4, 5, 6].map((w) => ({
    weekday: w,
    enabled: w >= 1 && w <= 5,
    customStart: "",
    customEnd: "",
    forbiddenCategories: [] as TaskCategory[],
    notes: "",
  })),
};

export default async function ConfiguracoesPage() {
  const user = await getActiveUser();

  const config = await prisma.userConfig.findUnique({
    where: { userId: user.id },
    include: {
      breaks: { orderBy: { order: "asc" } },
      weekdayRules: { orderBy: { weekday: "asc" } },
    },
  });

  let initial: ConfigInitialData = DEFAULTS;
  if (config) {
    const rulesByWeekday = new Map(config.weekdayRules.map((r) => [r.weekday, r]));
    initial = {
      workStart: config.workStart,
      workEnd: config.workEnd,
      lunchStart: config.lunchStart,
      lunchEnd: config.lunchEnd,
      bufferMinutes: config.bufferMinutes,
      timezone: config.timezone ?? "America/Sao_Paulo",
      breaks: config.breaks.map((b) => ({
        startTime: b.startTime,
        durationMinutes: b.durationMinutes,
        label: b.label ?? "",
      })),
      weekdayRules: [0, 1, 2, 3, 4, 5, 6].map((w) => {
        const r = rulesByWeekday.get(w);
        return {
          weekday: w,
          enabled: r?.enabled ?? (w >= 1 && w <= 5),
          customStart: r?.customStart ?? "",
          customEnd: r?.customEnd ?? "",
          forbiddenCategories: parseForbidden(r?.forbiddenCategories),
          notes: r?.notes ?? "",
        };
      }),
    };
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <header className="mb-8">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Configurações</p>
        <h1 className="text-2xl font-semibold tracking-tight">Parâmetros pessoais</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Defina seu expediente, intervalos e restrições por dia da semana. Esses dados são a base
          para a geração automática do plano diário.
        </p>
      </header>

      <ConfigForm initial={initial} />
    </main>
  );
}
