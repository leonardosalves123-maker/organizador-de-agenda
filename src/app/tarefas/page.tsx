import Link from "next/link";
import { FilePlus, Upload, Clock, CheckCircle2, Hourglass } from "lucide-react";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { buttonVariants } from "@/components/ui/button";
import { BulkTaskList } from "@/components/bulk-task-list";
import { TasksFilter } from "@/components/tasks-filter";
import { ClearAllTasks } from "@/components/clear-all-tasks";
import { MonthPanorama } from "@/components/month-panorama";
import { MonthDaysManager } from "@/components/month-days-manager";
import { cn } from "@/lib/utils";
import type { Prisma } from "@prisma/client";
import type { Task } from "@/lib/types";
import { CATEGORIES_ORDER } from "@/lib/categories";
import { computeMonthCapacity } from "@/lib/month-capacity";
import { holidaysMap } from "@/lib/holidays";
import { nowInZone } from "@/lib/tz";

export const dynamic = "force-dynamic";

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function fmtH(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}
function validISO(s?: string) {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

type Status = "ativas" | "concluidas" | "ambas" | "atrasadas";

export default async function TarefasPage({
  searchParams,
}: {
  searchParams: { mes?: string; por?: string; status?: string; cat?: string; tipo?: string; de?: string; ate?: string };
}) {
  const user = await getActiveUser();

  const por: "prazo" | "conclusao" = searchParams.por === "conclusao" ? "conclusao" : "prazo";
  const status: Status =
    searchParams.status === "concluidas" || searchParams.status === "ambas" || searchParams.status === "atrasadas"
      ? searchParams.status
      : "ativas";
  const cat = searchParams.cat && (CATEGORIES_ORDER as readonly string[]).includes(searchParams.cat) ? searchParams.cat : "";
  const tipo = searchParams.tipo ?? "";

  // Período: intervalo (de/até) tem prioridade sobre o mês.
  const hasRange = validISO(searchParams.de) && validISO(searchParams.ate);
  const mesMatch = searchParams.mes?.match(/^(\d{4})-(\d{2})$/);
  let pStart: Date | null = null;
  let pEnd: Date | null = null;
  let periodLabel = "";
  if (hasRange) {
    pStart = new Date(searchParams.de + "T00:00:00Z");
    pEnd = new Date(searchParams.ate + "T00:00:00Z");
    pEnd.setUTCDate(pEnd.getUTCDate() + 1);
    periodLabel = `${searchParams.de!.split("-").reverse().join("/")} – ${searchParams.ate!.split("-").reverse().join("/")}`;
  } else if (mesMatch) {
    const y = Number(mesMatch[1]);
    const m0 = Number(mesMatch[2]) - 1;
    pStart = new Date(Date.UTC(y, m0, 1));
    pEnd = new Date(Date.UTC(y, m0 + 1, 1));
    periodLabel = `${MONTH_NAMES[m0]} de ${y}`;
  }

  // Config (com fuso, expediente e regras) — base do panorama do mês.
  const config = await prisma.userConfig.findUnique({
    where: { userId: user.id },
    include: { breaks: true, weekdayRules: true },
  });
  const tz = config?.timezone ?? "America/Sao_Paulo";
  const now = nowInZone(tz);
  const curY = now.today.getFullYear();
  const curM0 = now.today.getMonth();
  // "Hoje" e limites do mês em meia-noite UTC (prazos são gravados em UTC).
  const today = new Date(Date.UTC(curY, curM0, now.today.getDate()));
  const monthStartUTC = new Date(Date.UTC(curY, curM0, 1));
  const monthEndUTC = new Date(Date.UTC(curY, curM0 + 1, 1)); // exclusivo

  // KPIs da AGENDA INTEIRA (independente dos filtros) + dados do mês.
  const [pendAgg, doneAgg, species, overdueCount, pendMonthAgg, monthDayConfigs] = await Promise.all([
    prisma.task.aggregate({ where: { userId: user.id, status: { not: "CONCLUIDA" } }, _sum: { estimatedMinutes: true }, _count: true }),
    prisma.task.aggregate({ where: { userId: user.id, status: "CONCLUIDA" }, _sum: { estimatedMinutes: true }, _count: true }),
    prisma.taskType.findMany({ where: { active: true, orgId: user.orgId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.task.count({ where: { userId: user.id, status: { in: ["PENDENTE", "EM_ANDAMENTO"] }, deadline: { lt: today } } }),
    // "Falta entregar" no mês: pendentes com prazo até o fim do mês (inclui atrasadas).
    prisma.task.aggregate({
      where: { userId: user.id, status: { in: ["PENDENTE", "EM_ANDAMENTO"] }, deadline: { lt: monthEndUTC } },
      _sum: { estimatedMinutes: true },
      _count: true,
    }),
    // Dias reservados/não úteis a partir do mês corrente (gerenciador) — inclui
    // meses futuros para que dias agendados (ex.: feriado municipal do mês que vem)
    // NÃO sumam. O desconto de horas do panorama é filtrado ao mês corrente abaixo.
    prisma.dayConfig.findMany({
      where: {
        userId: user.id,
        available: false,
        date: { gte: monthStartUTC, lt: new Date(Date.UTC(curY + 1, curM0 + 1, 1)) },
      },
      orderBy: { date: "asc" },
      select: { date: true, reducesHours: true, notes: true },
    }),
  ]);

  const remainingMin = pendAgg._sum.estimatedMinutes ?? 0;
  const doneMin = doneAgg._sum.estimatedMinutes ?? 0;
  const totalMinAll = remainingMin + doneMin;
  const pendMonthMin = pendMonthAgg._sum.estimatedMinutes ?? 0;
  const pendMonthCount = pendMonthAgg._count;
  const pct = totalMinAll ? Math.round((doneMin / totalMinAll) * 100) : 0;
  const totalAll = pendAgg._count + doneAgg._count;

  const isoLoc = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const holidays = holidaysMap([curY]); // feriados nacionais do ano
  const monthPrefix = `${curY}-${String(curM0 + 1).padStart(2, "0")}`;
  // Dias não úteis definidos pelo usuário que DESCONTAM das horas (feriado
  // municipal / ponto facultativo / recesso) — só os do MÊS CORRENTE entram no
  // cálculo do panorama (como feriado).
  const userHolidays = new Set(
    monthDayConfigs
      .filter((d) => d.reducesHours && isoLoc(d.date).startsWith(monthPrefix))
      .map((d) => isoLoc(d.date)),
  );
  // Lista para o gerenciador — inclui dias de meses futuros (não somem).
  const markedDays = monthDayConfigs.map((d) => ({
    dateISO: isoLoc(d.date),
    reducesHours: d.reducesHours,
    reason: d.notes,
  }));
  const nationalHolidaysThisMonth = [...holidays.entries()]
    .filter(([iso]) => iso.startsWith(monthPrefix))
    .map(([iso, name]) => ({ dateISO: iso, name }));

  // Panorama de capacidade do mês corrente (total + restante). Carga horária fixa:
  // dias úteis (regras de expediente − feriados nacionais − dias não úteis do
  // usuário). Reservas/folgas compensadas NÃO reduzem (compensadas em outro dia).
  const monthCap = config
    ? computeMonthCapacity({
        config: {
          workStart: config.workStart,
          workEnd: config.workEnd,
          lunchStart: config.lunchStart,
          lunchEnd: config.lunchEnd,
          bufferMinutes: config.bufferMinutes,
          breaks: config.breaks.map((b) => ({ startTime: b.startTime, durationMinutes: b.durationMinutes })),
          weekdayRules: config.weekdayRules.map((r) => ({
            weekday: r.weekday,
            enabled: r.enabled,
            customStart: r.customStart,
            customEnd: r.customEnd,
          })),
        },
        holidays,
        userHolidays,
        today: now.today,
        nowMinutes: now.minutes,
      })
    : null;

  // WHERE da lista (aplica filtros).
  const dateField = por === "conclusao" ? "completedAt" : "deadline";
  const where: Prisma.TaskWhereInput = { userId: user.id };
  if (status === "ativas" || status === "atrasadas") where.status = { not: "CONCLUIDA" };
  else if (status === "concluidas") where.status = "CONCLUIDA";
  if (cat) where.category = cat;
  if (tipo) where.taskTypeId = tipo;
  if (pStart && pEnd) where[dateField] = { gte: pStart, lt: pEnd };
  // Atrasadas: prazo vencido (deadline < hoje), combinando com o período se houver.
  if (status === "atrasadas") {
    const existing = where.deadline && typeof where.deadline === "object" ? where.deadline : {};
    where.deadline = { ...existing, lt: today };
  }

  const orderBy: Prisma.TaskOrderByWithRelationInput[] =
    por === "conclusao"
      ? [{ completedAt: "desc" }]
      : [{ deadline: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }];

  const tasks = (await prisma.task.findMany({ where, orderBy })) as Task[];
  const listMin = tasks.reduce((s, t) => s + t.estimatedMinutes, 0);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Backlog</p>
          <h1 className="text-2xl font-semibold tracking-tight">Tarefas</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/tarefas/importar" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            <Upload className="mr-1.5 h-3.5 w-3.5" />
            Importar PDF
          </Link>
          <Link href="/tarefas/nova" className={cn(buttonVariants({ size: "sm" }))}>
            <FilePlus className="mr-1.5 h-3.5 w-3.5" />
            Nova tarefa
          </Link>
          <ClearAllTasks total={totalAll} />
        </div>
      </header>

      {/* Resumo de horas — agenda inteira */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi icon={<Clock className="h-4 w-4" />} label="Trabalho total estimado" value={fmtH(totalMinAll)} sub={`${totalAll} tarefa(s)`} />
        <Kpi icon={<Hourglass className="h-4 w-4" />} label="Restante a concluir" value={fmtH(remainingMin)} sub={`${pendAgg._count} pendente(s)`} accent />
        <Kpi icon={<CheckCircle2 className="h-4 w-4" />} label="Concluído" value={fmtH(doneMin)} sub={`${doneAgg._count} concluída(s) · ${pct}%`} />
      </div>
      <div className="mb-5 h-2 w-full overflow-hidden rounded-full bg-muted" title={`${pct}% concluído`}>
        <div className="h-full rounded-full bg-cat-rotina" style={{ width: `${pct}%` }} />
      </div>

      {/* Panorama do mês: horas do mês (total/restante) × trabalho e saldo livre */}
      <div className="mb-3">
        <MonthPanorama
          hasConfig={!!config}
          monthISO={monthCap?.month ?? null}
          totalWorkDays={monthCap?.totalWorkDays ?? 0}
          totalWorkMinutes={monthCap?.totalWorkMinutes ?? 0}
          remainingWorkDays={monthCap?.remainingWorkDays ?? 0}
          remainingWorkMinutes={monthCap?.remainingWorkMinutes ?? 0}
          totalEstimatedMinutes={totalMinAll}
          dueThisMonthMinutes={pendMonthMin}
          dueThisMonthCount={pendMonthCount}
        />
      </div>
      {config && (
        <div className="mb-3">
          <MonthDaysManager
            monthISO={monthCap?.month ?? null}
            defaultDate={now.dateISO}
            days={markedDays}
            holidays={nationalHolidaysThisMonth}
          />
        </div>
      )}
      {overdueCount > 0 && (
        <p className="mb-6 text-sm text-cat-urgente">
          ⚠️ Você tem <span className="font-semibold">{overdueCount}</span> tarefa(s) atrasada(s) (prazo
          vencido e ainda não concluídas). Elas aparecem no{" "}
          <Link href="/plano" className="underline">plano</Link>, nos próprios dias atrasados, para
          conclusão ou reagendamento.
        </p>
      )}

      <div className="mb-4">
        <TasksFilter por={por} status={status} cat={cat} tipo={tipo} mes={hasRange ? "" : mesMatch ? searchParams.mes! : ""} de={hasRange ? searchParams.de! : ""} ate={hasRange ? searchParams.ate! : ""} species={species} />
      </div>

      <p className="mb-3 text-sm text-muted-foreground">
        Mostrando <span className="font-medium tabular-nums">{tasks.length}</span> tarefa(s)
        {periodLabel ? ` · ${periodLabel}` : ""} ·{" "}
        <span className="font-medium tabular-nums">{fmtH(listMin)}</span> estimadas
      </p>

      {tasks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-muted/30 p-10 text-center">
          <p className="text-sm text-muted-foreground">
            {totalAll === 0
              ? "Nenhuma tarefa cadastrada. Comece adicionando manualmente ou importando um PDF da sua agenda."
              : "Nenhuma tarefa corresponde aos filtros atuais."}
          </p>
          {totalAll === 0 && (
            <div className="mt-4 flex justify-center gap-2">
              <Link href="/tarefas/importar" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                <Upload className="mr-1.5 h-3.5 w-3.5" />
                Importar PDF
              </Link>
              <Link href="/tarefas/nova" className={cn(buttonVariants({ size: "sm" }))}>
                <FilePlus className="mr-1.5 h-3.5 w-3.5" />
                Nova tarefa
              </Link>
            </div>
          )}
        </div>
      ) : (
        <BulkTaskList tasks={tasks} />
      )}
    </main>
  );
}

function Kpi({ icon, label, value, sub, accent }: { icon: React.ReactNode; label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className={cn("rounded-lg border bg-background p-3", accent ? "border-cat-prazo/40" : "border-border")}>
      <div className={cn("flex items-center gap-1.5 text-xs", accent ? "text-cat-prazo" : "text-muted-foreground")}>
        {icon}
        {label}
      </div>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
