import Link from "next/link";
import { CalendarOff, LayoutGrid, Clock, CalendarDays } from "lucide-react";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { PlanControls } from "@/components/plan-controls";
import { PlanReserveDay } from "@/components/plan-reserve-day";
import { PlanCapacityUntil } from "@/components/plan-capacity-until";
import { PlanDayCard, type PlanSegment } from "@/components/plan-day-card";
import { PlanDragScroll } from "@/components/plan-drag-scroll";
import { PlanTimeline } from "@/components/plan-timeline";
import { CalendarMonth, type CalDay } from "@/components/calendar-month";
import { ShowMore } from "@/components/show-more";
import { CategoryBadge } from "@/components/ui/badge";
import { buildPreviewDiagnostics, analyzeOverload } from "@/lib/plan-preview";
import { holidaysMap } from "@/lib/holidays";
import { nowInZone } from "@/lib/tz";
import { CATEGORY_META } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import type { Task } from "@/lib/types";

export const dynamic = "force-dynamic";

function toISODate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function localISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

type View = "cards" | "timeline" | "calendario";

// Grade do mês (semanas começando no domingo) a partir das tarefas do plano,
// para a visualização em calendário dentro da aba Plano.
function buildPlanMonthGrid(
  ref: Date,
  tasksByDayISO: Map<string, CalDay["tasks"]>,
  holidays: Map<string, string>,
  todayISO: string,
): CalDay[] {
  const year = ref.getFullYear();
  const month0 = ref.getMonth();
  const firstWeekday = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const out: CalDay[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cell = new Date(Date.UTC(year, month0, 1 - firstWeekday + i));
    const iso = cell.toISOString().slice(0, 10);
    out.push({
      iso,
      day: cell.getUTCDate(),
      inMonth: cell.getUTCMonth() === month0,
      isToday: iso === todayISO,
      holiday: holidays.get(iso) ?? null,
      tasks: tasksByDayISO.get(iso) ?? [],
    });
  }
  return out;
}

export default async function PlanoPage({
  searchParams,
}: {
  searchParams: { from?: string; dias?: string; view?: string; modo?: string; de?: string; ate?: string; status?: string };
}) {
  const user = await getActiveUser();

  // "Hoje" no fuso do usuário (o servidor roda em UTC) — base do mês corrente,
  // das atrasadas e do destaque do dia atual.
  const tzConfig = await prisma.userConfig.findUnique({
    where: { userId: user.id },
    select: { timezone: true },
  });
  const today = nowInZone(tzConfig?.timezone ?? "America/Sao_Paulo").today;

  // Tarefas atrasadas (prazo vencido e ainda não concluídas) — para o aviso. Elas
  // continuam alocadas no plano, no dia em que estão (que pode ser um dia já
  // passado); o colapso dos cards é ajustado abaixo para começar no dia atrasado
  // mais antigo, de modo que apareçam no horizonte, nos próprios dias atrasados.
  const overdueCount = await prisma.task.count({
    where: { userId: user.id, status: { in: ["PENDENTE", "EM_ANDAMENTO"] }, deadline: { lt: today } },
  });
  // Por padrão, o plano projeta o MÊS CORRENTE inteiro (dia 1 ao último dia).
  // O usuário escolhe outro início/horizonte nos controles, se quiser.
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const defaultStart = monthStart;
  const defaultDias = daysInMonth;

  // Modo "periodo": o usuário informa o PERÍODO das tarefas (por prazo) e em
  // quantos dias quer distribuí-las; o sistema projeta a dedicação diária.
  // Modo "horizonte" (padrão): início + nº de dias.
  const isISO = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  // Entra no modo período só pelo parâmetro (para os campos aparecerem mesmo sem
  // datas ainda). A projeção só é calculada quando as datas são válidas.
  const modo: "horizonte" | "periodo" = searchParams.modo === "periodo" ? "periodo" : "horizonte";
  const hasPeriod = modo === "periodo" && isISO(searchParams.de) && isISO(searchParams.ate);

  const startDate =
    modo === "periodo"
      ? today
      : searchParams.from
        ? new Date(searchParams.from + "T00:00:00")
        : defaultStart;
  const numDays = Math.max(1, Math.min(90, Number(searchParams.dias) || (modo === "periodo" ? 7 : defaultDias)));
  const endDate = addDays(startDate, numDays);

  // Projeção do modo período: tarefas ativas com prazo dentro do intervalo.
  let projection: { count: number; totalMinutes: number; perDayMinutes: number; deISO: string; ateISO: string } | null = null;
  if (hasPeriod) {
    const deStart = new Date(searchParams.de + "T00:00:00");
    const ateEnd = new Date(searchParams.ate + "T00:00:00");
    ateEnd.setDate(ateEnd.getDate() + 1); // inclusivo
    const periodTasks = await prisma.task.findMany({
      where: {
        userId: user.id,
        status: { in: ["PENDENTE", "EM_ANDAMENTO"] },
        deadline: { gte: deStart, lt: ateEnd },
      },
      select: { estimatedMinutes: true },
    });
    const totalMinutes = periodTasks.reduce((s, t) => s + t.estimatedMinutes, 0);
    projection = {
      count: periodTasks.length,
      totalMinutes,
      perDayMinutes: Math.ceil(totalMinutes / numDays),
      deISO: searchParams.de!,
      ateISO: searchParams.ate!,
    };
  }
  const view: View =
    searchParams.view === "timeline"
      ? "timeline"
      : searchParams.view === "calendario"
        ? "calendario"
        : "cards";

  // Filtro de status: por padrão mostra só "a concluir" — ao concluir uma tarefa
  // ela some da tela. O usuário pode ver concluídas, atrasadas ou todas.
  type StatusFilter = "ativas" | "concluidas" | "todas" | "atrasadas";
  const statusFilter: StatusFilter =
    searchParams.status === "concluidas"
      ? "concluidas"
      : searchParams.status === "todas"
        ? "todas"
        : searchParams.status === "atrasadas"
          ? "atrasadas"
          : "ativas";
  // Decide se um compromisso aparece, conforme o filtro. "atrasada" = não concluída
  // e com prazo vencido (deadline < hoje).
  const showSeg = (completed: boolean, overdue = false) =>
    statusFilter === "todas"
      ? true
      : statusFilter === "concluidas"
        ? completed
        : statusFilter === "atrasadas"
          ? overdue
          : !completed;

  const [config, scheduledTasks, unassignedTasks, reservedDays, demandTasks, dayBlocks, planSegments] = await Promise.all([
    prisma.userConfig.findUnique({
      where: { userId: user.id },
      include: { breaks: true, weekdayRules: true },
    }),
    prisma.task.findMany({
      where: {
        userId: user.id,
        dayAssigned: { gte: startDate, lt: endDate },
      },
      orderBy: [{ dayAssigned: "asc" }, { startTime: "asc" }],
    }),
    prisma.task.findMany({
      where: {
        userId: user.id,
        status: { in: ["PENDENTE", "EM_ANDAMENTO"] },
        dayAssigned: null,
      },
      orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    }),
    prisma.dayConfig.findMany({
      where: { userId: user.id },
      orderBy: { date: "asc" },
    }),
    prisma.task.findMany({
      where: {
        userId: user.id,
        status: { in: ["PENDENTE", "EM_ANDAMENTO"] },
        deadline: { lt: endDate },
      },
      select: { deadline: true, estimatedMinutes: true, status: true },
    }),
    prisma.dayBlock.findMany({ where: { userId: user.id }, orderBy: [{ date: "asc" }, { startTime: "asc" }] }),
    // Segmentos do plano no horizonte (fracionamento): uma tarefa pode ter pedaços
    // em dias/horários diferentes.
    prisma.taskSegment.findMany({
      where: { task: { userId: user.id }, date: { gte: startDate, lt: endDate } },
      include: {
        task: { select: { id: true, name: true, category: true, status: true, fixedSlot: true, fixedDay: true, deadline: true } },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    }),
  ]);

  // available=false = dia reservado (bloqueado); available=true = feriado liberado.
  const reserved = reservedDays
    .filter((d) => !d.available)
    .map((d) => ({ date: localISO(d.date), reason: d.notes }));

  // Faixas de horário reservadas (reserva parcial): mapa p/ diagnostics + lista p/ UI.
  const blocksByISO = new Map<string, { startTime: string; durationMinutes: number }[]>();
  for (const b of dayBlocks) {
    const iso = toISODate(b.date);
    const arr = blocksByISO.get(iso) ?? [];
    arr.push({ startTime: b.startTime, durationMinutes: b.durationMinutes });
    blocksByISO.set(iso, arr);
  }
  const reservedHours = dayBlocks.map((b) => ({
    id: b.id,
    date: localISO(b.date),
    startTime: b.startTime,
    durationMinutes: b.durationMinutes,
    reason: b.notes,
  }));

  // Bloqueios do horizonte: feriados nacionais (automático) + reservas do usuário.
  const horizonYears = new Set<number>();
  for (let i = 0; i < numDays; i++) {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    horizonYears.add(d.getFullYear());
  }
  const holidayNames = holidaysMap([...horizonYears]); // iso -> nome do feriado
  const blocked = new Map<string, string>();
  for (const [iso, name] of holidayNames) blocked.set(iso, `Feriado: ${name}`);
  const liberated = new Map<string, string>(); // feriados liberados p/ trabalho (iso -> nome)
  // Dias liberados para trabalho mesmo sem expediente (feriado/fim de semana/dia off).
  const workable = new Map<string, { customStart: string | null; customEnd: string | null }>();
  for (const r of reservedDays) {
    const iso = toISODate(r.date);
    if (r.available) {
      blocked.delete(iso);
      workable.set(iso, { customStart: r.customStart, customEnd: r.customEnd });
      const hn = holidayNames.get(iso);
      if (hn) liberated.set(iso, hn);
    } else {
      blocked.set(iso, r.notes ? `Reservado: ${r.notes}` : "Reservado");
    }
  }

  if (!config) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <div className="rounded-lg border border-dashed border-border bg-muted/30 p-8 text-center">
          <CalendarOff className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h1 className="text-lg font-semibold">Sem configuração</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Antes de gerar um plano, defina seus parâmetros pessoais (horários, intervalos,
            restrições semanais).
          </p>
          <Link href="/configuracoes" className={cn(buttonVariants({ size: "sm" }), "mt-4")}>
            Ir para configurações
          </Link>
        </div>
      </main>
    );
  }

  const typedScheduled = scheduledTasks as unknown as Task[];
  const typedUnassigned = unassignedTasks as unknown as Task[];

  // Segmentos por dia (cards/timeline), respeitando o filtro de status.
  // allocatedByISO = TODOS os segmentos (carga planejada, base da capacidade);
  // remainingByISO = só os NÃO concluídos (o que ainda falta dedicar no dia).
  const segmentsByDay = new Map<string, PlanSegment[]>();
  const allocatedByISO = new Map<string, number>();
  const remainingByISO = new Map<string, number>();
  // Dia (ISO) atrasado mais antigo com tarefa pendente alocada — usado para que o
  // colapso dos cards comece nele (e não em hoje), trazendo as atrasadas ao
  // horizonte visível, nos próprios dias já passados.
  let earliestOverdueISO: string | null = null;
  for (const s of planSegments) {
    const key = toISODate(s.date);
    const completed = s.task.status === "CONCLUIDA";
    const overdue = !completed && !!s.task.deadline && s.task.deadline.getTime() < today.getTime();
    allocatedByISO.set(key, (allocatedByISO.get(key) ?? 0) + s.minutes);
    if (!completed) remainingByISO.set(key, (remainingByISO.get(key) ?? 0) + s.minutes);
    if (overdue && (earliestOverdueISO === null || key < earliestOverdueISO)) earliestOverdueISO = key;
    if (!showSeg(completed, overdue)) continue;
    if (!segmentsByDay.has(key)) segmentsByDay.set(key, []);
    segmentsByDay.get(key)!.push({
      id: s.id,
      taskId: s.taskId,
      name: s.task.name,
      category: s.task.category,
      startTime: s.startTime,
      minutes: s.minutes,
      part: s.part,
      parts: s.parts,
      completed,
      fixedSlot: s.task.fixedSlot,
      fixedDay: s.task.fixedDay,
    });
  }

  const diagnostics = buildPreviewDiagnostics({
    config,
    allocatedByISO,
    startDate,
    numDays,
    blocked,
    workable,
    dayBlocks: blocksByISO,
  });

  const overload = analyzeOverload(diagnostics, demandTasks);
  const fmtH = (min: number) => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  };
  const fmtBR = (iso: string) => {
    const [y, mo, d] = iso.split("-");
    return `${d}/${mo}/${y}`;
  };
  // Calendário (view DENTRO do Plano): reflete a distribuição DO PLANO — cada
  // tarefa aparece nos dias em que o plano a alocou (segmentos), no horário do
  // plano. Tarefas ainda sem alocação não aparecem aqui (estão em "Sem alocação").
  // A visão por data real (prazo) fica na aba "Agenda real" (/calendario).
  const calTasksByDay = new Map<string, CalDay["tasks"]>();
  if (view === "calendario") {
    const calStart = new Date(Date.UTC(startDate.getFullYear(), startDate.getMonth(), 1));
    const calEnd = new Date(Date.UTC(startDate.getFullYear(), startDate.getMonth() + 1, 1));
    const calSegments = await prisma.taskSegment.findMany({
      where: { task: { userId: user.id }, date: { gte: calStart, lt: calEnd } },
      include: {
        task: {
          select: {
            id: true, name: true, category: true, deadline: true,
            fixedSlot: true, fixedDay: true, status: true,
          },
        },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });
    // Uma tarefa fracionada tem vários segmentos no mesmo dia/dias diferentes;
    // mostramos uma vez por dia (o 1º segmento daquele dia define o horário).
    const seenPerDay = new Set<string>();
    for (const s of calSegments) {
      const completed = s.task.status === "CONCLUIDA";
      const overdue = !completed && !!s.task.deadline && s.task.deadline.getTime() < today.getTime();
      if (!showSeg(completed, overdue)) continue;
      const key = toISODate(s.date);
      const dedupKey = `${key}:${s.taskId}`;
      if (seenPerDay.has(dedupKey)) continue;
      seenPerDay.add(dedupKey);
      if (!calTasksByDay.has(key)) calTasksByDay.set(key, []);
      calTasksByDay.get(key)!.push({
        id: s.task.id,
        name: s.task.name,
        category: s.task.category,
        startTime: s.startTime,
        fixedSlot: s.task.fixedSlot,
        fixedDay: s.task.fixedDay,
        completed,
      });
    }
  }
  const todayISOForGrid = toISODate(today);
  // Índice do dia de HOJE no horizonte (para colapsar os cards a partir de hoje,
  // mantendo a tela curta — o usuário expande para ver os demais dias).
  const todayCardIndex = Math.max(0, diagnostics.findIndex((d) => toISODate(d.date) === todayISOForGrid));
  // Início do colapso: se há tarefas atrasadas alocadas em dias já passados, começa
  // no dia atrasado mais antigo (assim elas ficam visíveis no horizonte, nos próprios
  // dias); senão, em hoje. A contagem de cards estica para cobrir do início até hoje
  // + a janela padrão de 9 dias à frente.
  const overdueCardIndex =
    earliestOverdueISO !== null
      ? Math.max(0, diagnostics.findIndex((d) => toISODate(d.date) === earliestOverdueISO))
      : todayCardIndex;
  const planStartIndex = Math.min(todayCardIndex, overdueCardIndex);
  const planCardCount = Math.max(9, todayCardIndex - planStartIndex + 9);

  const buildLink = (v: View) => {
    const params = new URLSearchParams();
    if (modo === "periodo") {
      params.set("modo", "periodo");
      if (searchParams.de) params.set("de", searchParams.de);
      if (searchParams.ate) params.set("ate", searchParams.ate);
    } else {
      params.set("from", toISODate(startDate));
    }
    params.set("dias", String(numDays));
    params.set("view", v);
    if (statusFilter !== "ativas") params.set("status", statusFilter);
    return `/plano?${params.toString()}`;
  };
  // Link preservando tudo, trocando só o status (para o filtro de status).
  const buildStatusLink = (s: StatusFilter) => {
    const params = new URLSearchParams();
    if (modo === "periodo") {
      params.set("modo", "periodo");
      if (searchParams.de) params.set("de", searchParams.de);
      if (searchParams.ate) params.set("ate", searchParams.ate);
    } else {
      params.set("from", toISODate(startDate));
    }
    params.set("dias", String(numDays));
    params.set("view", view);
    if (s !== "ativas") params.set("status", s);
    return `/plano?${params.toString()}`;
  };
  // Para onde a edição de uma tarefa deve voltar (preserva período e view do plano).
  const planoReturn = buildLink(view);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Distribuição</p>
          <h1 className="text-2xl font-semibold tracking-tight">Plano</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Distribuição automática das tarefas pendentes respeitando capacidade líquida e
            restrições semanais.
          </p>
        </div>
        <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-sm">
          <Link
            href={buildLink("cards")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs transition-colors",
              view === "cards" ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50",
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Cards
          </Link>
          <Link
            href={buildLink("timeline")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs transition-colors",
              view === "timeline" ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50",
            )}
          >
            <Clock className="h-3.5 w-3.5" />
            Timeline
          </Link>
          <Link
            href={buildLink("calendario")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs transition-colors",
              view === "calendario" ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50",
            )}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Calendário
          </Link>
        </div>
      </header>

      <div className="mb-6">
        <PlanControls
          mode={modo}
          defaultFrom={toISODate(startDate)}
          defaultDias={numDays}
          defaultDe={searchParams.de ?? ""}
          defaultAte={searchParams.ate ?? ""}
        />
      </div>

      {projection && (
        <div className="mb-6 rounded-lg border border-primary/40 bg-primary/5 p-4">
          <p className="text-sm font-semibold text-primary">
            Dedicação diária projetada
          </p>
          <p className="mt-1 text-sm text-foreground">
            {projection.count} tarefa(s) com prazo entre {fmtBR(projection.deISO)} e{" "}
            {fmtBR(projection.ateISO)} somam{" "}
            <span className="font-medium">{fmtH(projection.totalMinutes)}</span>. Distribuídas em{" "}
            <span className="font-medium">{numDays} dia(s)</span>, exigem cerca de{" "}
            <span className="font-semibold text-primary">{fmtH(projection.perDayMinutes)} por dia</span>.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Use essa projeção para dimensionar a jornada — concentrar esforço em alguns dias e
            liberar outros (folga), mantendo os prazos.
          </p>
        </div>
      )}

      <div className="mb-6">
        <PlanReserveDay
          reserved={reserved}
          reservedHours={reservedHours}
          from={toISODate(startDate)}
          dias={numDays}
          monthISO={`${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, "0")}`}
        />
      </div>

      <div className="mb-6">
        <PlanCapacityUntil />
      </div>

      {overdueCount > 0 && (
        <div className="mb-6 rounded-lg border border-cat-urgente/40 bg-cat-urgente/10 p-4">
          <p className="text-sm text-foreground">
            <span className="font-semibold text-cat-urgente">⚠️ {overdueCount} tarefa(s) atrasada(s)</span>{" "}
            (prazo vencido e ainda não concluídas). Elas aparecem no horizonte abaixo,{" "}
            <strong>nos próprios dias atrasados</strong> (já passados); conclua ou arraste para outro
            dia para regularizar.
          </p>
        </div>
      )}

      {overload && (
        <div className="mb-8 rounded-lg border border-cat-urgente/40 bg-cat-urgente/10 p-4">
          <p className="text-sm font-semibold text-cat-urgente">
            ⚠️ Sobrecarga até {fmtBR(overload.deadlineISO)}
          </p>
          <p className="mt-1 text-sm text-foreground">
            As tarefas com prazo até {fmtBR(overload.deadlineISO)} somam{" "}
            <span className="font-medium">{fmtH(overload.demandMinutes)}</span>, mas você só tem{" "}
            <span className="font-medium">{fmtH(overload.capacityMinutes)}</span> disponíveis nesse
            período ({overload.workDays} dia(s) útil/úteis) — faltam{" "}
            <span className="font-medium">{fmtH(overload.deficitMinutes)}</span>.
          </p>
          <p className="mt-1 text-sm text-foreground">
            Para dar conta, seria necessário trabalhar cerca de{" "}
            <span className="font-semibold text-cat-urgente">
              +{fmtH(overload.extraPerDayMinutes)} por dia
            </span>{" "}
            além do previsto, antecipar tarefas, ou renegociar prazos.
          </p>
        </div>
      )}

      <section className="mb-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Horizonte ({numDays} dia{numDays > 1 ? "s" : ""})
          </h2>
          <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
            {([
              ["ativas", "A concluir"],
              ["atrasadas", "Atrasadas"],
              ["concluidas", "Concluídas"],
              ["todas", "Todas"],
            ] as const).map(([s, label]) => (
              <Link
                key={s}
                href={buildStatusLink(s)}
                className={cn(
                  "rounded px-2.5 py-1 transition-colors",
                  statusFilter === s ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50",
                )}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
        {view === "cards" ? (
          <>
            <PlanDragScroll />
            <ShowMore
              gridClassName="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
              // No filtro padrão ("ativas") colapsa a partir do dia atrasado mais
              // antigo (ou de hoje, se não houver atraso), mantendo a tela curta mas
              // trazendo as atrasadas ao horizonte. Ao revisar atrasadas/concluídas/
              // todas, o usuário precisa enxergar todo o passado — mostra o mês inteiro.
              initialStart={statusFilter === "ativas" ? planStartIndex : 0}
              initialCount={statusFilter === "ativas" ? planCardCount : diagnostics.length}
              expandLabel={`Ver todos os ${diagnostics.length} dias`}
              collapseLabel="Ver menos dias"
            >
              {diagnostics.map((d) => (
                <PlanDayCard
                  key={toISODate(d.date)}
                  date={d.date}
                  dateISO={toISODate(d.date)}
                  from={toISODate(startDate)}
                  dias={numDays}
                  weekday={d.weekday}
                  enabled={d.enabled}
                  blockedReason={d.blockedReason}
                  liberatedHoliday={liberated.get(toISODate(d.date)) ?? null}
                  manuallyWorkable={workable.has(toISODate(d.date))}
                  capacityMinutes={d.capacityMinutes}
                  allocatedMinutes={d.allocatedMinutes}
                  remainingMinutes={remainingByISO.get(toISODate(d.date)) ?? 0}
                  forbiddenCategories={d.forbiddenCategories.map((c) => CATEGORY_META[c].label)}
                  segments={segmentsByDay.get(toISODate(d.date)) ?? []}
                  workEnd={config.workEnd}
                  returnTo={planoReturn}
                />
              ))}
            </ShowMore>
          </>
        ) : view === "calendario" ? (
          <CalendarMonth
            days={buildPlanMonthGrid(startDate, calTasksByDay, holidayNames, todayISOForGrid)}
            backHref={planoReturn}
          />
        ) : (
          <PlanTimeline
            days={diagnostics.map((d) => ({
              date: d.date,
              weekday: d.weekday,
              enabled: d.enabled,
              forbiddenCategories: d.forbiddenCategories.map((c) => CATEGORY_META[c].label),
              segments: segmentsByDay.get(toISODate(d.date)) ?? [],
            }))}
            workStart={config.workStart}
            workEnd={config.workEnd}
            lunchStart={config.lunchStart}
            lunchEnd={config.lunchEnd}
            breaks={config.breaks.map((b) => ({
              startTime: b.startTime,
              durationMinutes: b.durationMinutes,
            }))}
            returnTo={planoReturn}
          />
        )}
      </section>

      {statusFilter !== "concluidas" && typedUnassigned.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Sem alocação ({typedUnassigned.length})
          </h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Tarefas ativas que não foram alocadas no horizonte atual — gere o plano novamente ou
            amplie o horizonte para tentar encaixar.
          </p>
          <div className="space-y-1.5">
            {typedUnassigned.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-3 rounded-md border border-border bg-background p-3"
              >
                <Link
                  href={`/tarefas/${t.id}?from=${encodeURIComponent(planoReturn)}`}
                  className="flex-1 truncate font-medium hover:underline"
                >
                  {t.name}
                </Link>
                <CategoryBadge category={t.category} />
                <span className="text-xs text-muted-foreground tabular-nums">
                  {t.estimatedMinutes}min
                </span>
                {t.deadline && (
                  <span className="text-xs text-cat-urgente">
                    Prazo:{" "}
                    {new Intl.DateTimeFormat("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                      timeZone: "UTC",
                    }).format(t.deadline)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
