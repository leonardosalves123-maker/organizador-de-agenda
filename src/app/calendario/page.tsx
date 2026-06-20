import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { CalendarMonth, type CalDay } from "@/components/calendar-month";
import { holidaysMap } from "@/lib/holidays";
import { CATEGORIES_ORDER, CATEGORY_META } from "@/lib/categories";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type StatusFilter = "todas" | "concluir" | "concluidas" | "atrasadas";
const STATUS_LABELS: Record<StatusFilter, string> = {
  todas: "Todas",
  concluir: "A concluir",
  atrasadas: "Atrasadas",
  concluidas: "Concluídas",
};

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function utcISO(d: Date) {
  return d.toISOString().slice(0, 10);
}

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: { mes?: string; status?: string };
}) {
  const user = await getActiveUser();

  const status: StatusFilter =
    searchParams.status === "concluir" ||
    searchParams.status === "concluidas" ||
    searchParams.status === "atrasadas"
      ? searchParams.status
      : "todas";

  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const statusWhere =
    status === "concluidas"
      ? { status: "CONCLUIDA" as const }
      : status === "concluir"
        ? { NOT: { status: "CONCLUIDA" as const } }
        : status === "atrasadas"
          ? { NOT: { status: "CONCLUIDA" as const }, deadline: { lt: todayStart } }
          : {};
  const parsed = searchParams.mes?.match(/^(\d{4})-(\d{2})$/);
  const year = parsed ? Number(parsed[1]) : now.getUTCFullYear();
  const month0 = parsed ? Number(parsed[2]) - 1 : now.getUTCMonth(); // 0-index

  // Grade do mês (semanas começando no domingo)
  const firstOfMonth = new Date(Date.UTC(year, month0, 1));
  const startWeekday = firstOfMonth.getUTCDay(); // 0=Dom
  const gridStart = new Date(Date.UTC(year, month0, 1 - startWeekday));
  const daysInMonth = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
  const gridEnd = new Date(Date.UTC(year, month0, 1 - startWeekday + totalCells));

  // "Agenda real": cada atividade aparece na DATA REAL que consta dela — o prazo
  // (data-limite legal). É a visão da agenda como ela é, independente de para qual
  // dia o plano resolveu antecipá-la. (O calendário "por plano" fica dentro do
  // Plano.) Tarefas legadas sem prazo caem no dia agendado, se houver.
  const tasks = await prisma.task.findMany({
    where: {
      userId: user.id,
      ...statusWhere,
      OR: [
        { deadline: { gte: gridStart, lt: gridEnd } },
        { AND: [{ deadline: null }, { dayAssigned: { gte: gridStart, lt: gridEnd } }] },
      ],
    },
    orderBy: [{ startTime: "asc" }, { deadline: "asc" }],
    select: {
      id: true, name: true, category: true, deadline: true, dayAssigned: true,
      startTime: true, fixedSlot: true, fixedDay: true, status: true,
    },
  });

  const byDay = new Map<string, CalDay["tasks"]>();
  for (const t of tasks) {
    const effective = t.deadline ?? t.dayAssigned;
    if (!effective) continue;
    const key = utcISO(effective);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key)!.push({
      id: t.id,
      name: t.name,
      category: t.category,
      startTime: t.startTime,
      fixedSlot: t.fixedSlot,
      fixedDay: t.fixedDay,
      completed: t.status === "CONCLUIDA",
    });
  }

  // Sem data alguma (sem prazo e sem dia): não têm onde aparecer no calendário.
  const noDate = await prisma.task.count({
    where: {
      userId: user.id,
      deadline: null,
      dayAssigned: null,
      status: { in: ["PENDENTE", "EM_ANDAMENTO"] },
    },
  });

  const holidays = holidaysMap([gridStart.getUTCFullYear(), gridEnd.getUTCFullYear()]);
  const todayISO = utcISO(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));

  const days: CalDay[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cell = new Date(Date.UTC(year, month0, 1 - startWeekday + i));
    const iso = utcISO(cell);
    days.push({
      iso,
      day: cell.getUTCDate(),
      inMonth: cell.getUTCMonth() === month0,
      isToday: iso === todayISO,
      holiday: holidays.get(iso) ?? null,
      tasks: byDay.get(iso) ?? [],
    });
  }

  const monthParam = `${year}-${String(month0 + 1).padStart(2, "0")}`;
  const prevMonth = month0 === 0 ? `${year - 1}-12` : `${year}-${String(month0).padStart(2, "0")}`;
  const nextMonth = month0 === 11 ? `${year + 1}-01` : `${year}-${String(month0 + 2).padStart(2, "0")}`;
  // Preserva o filtro de status na navegação e no retorno da edição de tarefa.
  const statusQS = status === "todas" ? "" : `&status=${status}`;
  const monthHref = (mes: string) => `/calendario?mes=${mes}${statusQS}`;
  const backHref = monthHref(monthParam);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Visão geral</p>
          <h1 className="text-2xl font-semibold tracking-tight">Agenda real</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Cada tarefa aparece na <strong>data real que consta dela</strong> (o prazo) — não no dia
            para onde o plano a antecipou. Para ver a distribuição do plano, use a aba
            <strong> Calendário</strong> dentro de <strong>Plano</strong>. Clique num dia para ver,
            adicionar, editar ou excluir tarefas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={monthHref(prevMonth)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-muted"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="min-w-[140px] text-center text-sm font-semibold">
            {MONTH_NAMES[month0]} {year}
          </span>
          <Link
            href={monthHref(nextMonth)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-muted"
            aria-label="Próximo mês"
          >
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {/* Filtro de status */}
        <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
          {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((s) => (
            <Link
              key={s}
              href={`/calendario?mes=${monthParam}${s === "todas" ? "" : `&status=${s}`}`}
              className={cn(
                "rounded px-2.5 py-1 transition-colors",
                status === s ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50",
              )}
            >
              {STATUS_LABELS[s]}
            </Link>
          ))}
        </div>
        {/* Legenda de categorias */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {CATEGORIES_ORDER.map((c) => (
            <span key={c} className="inline-flex items-center gap-1">
              <span className={cn("h-2.5 w-2.5 rounded-full", CATEGORY_META[c].color)} />
              {CATEGORY_META[c].label}
            </span>
          ))}
        </div>
      </div>

      {noDate > 0 && (
        <p className="mb-3 text-xs text-muted-foreground">
          {noDate} tarefa(s) ativa(s) sem prazo e sem dia não aparecem no calendário.
        </p>
      )}

      <CalendarMonth days={days} backHref={backHref} />
    </main>
  );
}
