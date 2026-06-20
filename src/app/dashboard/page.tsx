import Link from "next/link";
import { ChevronLeft, ChevronRight, CheckCircle2, Clock, CalendarRange, Users, Filter, AlertTriangle } from "lucide-react";
import { prisma } from "@/lib/db";
import { getCurrentUser, isUserAdmin } from "@/lib/user";
import { CATEGORIES_ORDER, CATEGORY_META } from "@/lib/categories";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TeamComparison } from "@/components/team-comparison";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Prisma } from "@prisma/client";
import type { TaskCategory } from "@/lib/types";

export const dynamic = "force-dynamic";

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function fmtH(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}
function monthParam(year: number, m0: number) {
  return `${year}-${String(m0 + 1).padStart(2, "0")}`;
}
function fmtBR(d: Date) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(d);
}
function validISO(s?: string) {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

type Mode = "concluidas" | "pendentes" | "ambos";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: {
    mes?: string; de?: string; ate?: string; userId?: string; cat?: string; tipo?: string; modo?: string; equipe?: string;
  };
}) {
  const me = await getCurrentUser();
  const admin = isUserAdmin(me);
  // Pode VER os relatórios comparativos de produção do setor: admin OU usuário com
  // a permissão concedida. (Gerência de usuários/espécies continua só para admin.)
  const canSeeReports = admin || me.canViewReports;

  const now = new Date();
  const mode: Mode =
    searchParams.modo === "pendentes" ? "pendentes" : searchParams.modo === "ambos" ? "ambos" : "concluidas";

  // Período: intervalo livre (de/até) tem prioridade sobre o mês.
  const hasRange = validISO(searchParams.de) && validISO(searchParams.ate);
  let start: Date;
  let end: Date;
  let periodLabel: string;
  const mesMatch = searchParams.mes?.match(/^(\d{4})-(\d{2})$/);
  const year = mesMatch ? Number(mesMatch[1]) : now.getUTCFullYear();
  const month0 = mesMatch ? Number(mesMatch[2]) - 1 : now.getUTCMonth();
  if (hasRange) {
    start = new Date(searchParams.de + "T00:00:00Z");
    end = new Date(searchParams.ate + "T00:00:00Z");
    end.setUTCDate(end.getUTCDate() + 1); // inclusivo
    periodLabel = `${fmtBR(start)} – ${fmtBR(new Date(end.getTime() - 86400000))}`;
  } else {
    start = new Date(Date.UTC(year, month0, 1));
    end = new Date(Date.UTC(year, month0 + 1, 1));
    periodLabel = `${MONTH_NAMES[month0]} ${year}`;
  }
  const rangeDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));

  const scopeUserId = canSeeReports ? searchParams.userId ?? "all" : me.id;
  const cat = searchParams.cat && (CATEGORIES_ORDER as readonly string[]).includes(searchParams.cat) ? searchParams.cat : "";
  const tipo = searchParams.tipo ?? "";

  // Catálogos para filtros e nomes — TUDO restrito ao escritório (orgId) do admin.
  const [species, allUsers, teams] = await Promise.all([
    prisma.taskType.findMany({ where: { orgId: me.orgId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    canSeeReports
      ? prisma.user.findMany({ where: { orgId: me.orgId }, orderBy: [{ name: "asc" }], select: { id: true, name: true, email: true, teamId: true } })
      : Promise.resolve([] as { id: string; name: string | null; email: string; teamId: string | null }[]),
    canSeeReports
      ? prisma.team.findMany({ where: { orgId: me.orgId }, orderBy: { name: "asc" }, select: { id: true, name: true } })
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);
  const speciesName = new Map(species.map((s) => [s.id, s.name]));

  // IDs dos usuários do escritório — TODA consulta de tarefa fica restrita a eles,
  // garantindo que nenhum dado de outro escritório apareça (isolamento).
  const orgUserIds = canSeeReports ? allUsers.map((u) => u.id) : [me.id];

  // Filtro de equipe: restringe as visões aos membros da equipe.
  const teamId = canSeeReports && teams.some((t) => t.id === searchParams.equipe) ? searchParams.equipe! : "";
  const teamName = teams.find((t) => t.id === teamId)?.name ?? "";
  const teamMemberIds = teamId ? allUsers.filter((u) => u.teamId === teamId).map((u) => u.id) : [];
  // Usuários considerados nas listas/comparativos (filtrados pela equipe, se houver).
  const users = teamId ? allUsers.filter((u) => u.teamId === teamId) : allUsers;
  // Valida o usuário escolhido: precisa ser do próprio escritório.
  const scopeIsValid =
    scopeUserId === "all" || (canSeeReports ? orgUserIds.includes(scopeUserId) : scopeUserId === me.id);
  const effScopeUserId = scopeIsValid ? scopeUserId : "all";
  // Recorte por usuário/equipe para o WHERE. Em "Equipe (todos)" NUNCA fica sem
  // filtro: cai para os ids do escritório (orgUserIds).
  const userScope: Prisma.TaskWhereInput =
    effScopeUserId !== "all"
      ? { userId: effScopeUserId }
      : teamId
        ? { userId: { in: teamMemberIds } }
        : { userId: { in: orgUserIds } };
  // Escopo do escritório para as visões de equipe (comparativo/variância/tabela).
  const orgTeamScope: Prisma.TaskWhereInput = teamId
    ? { userId: { in: teamMemberIds } }
    : { userId: { in: orgUserIds } };

  // WHERE comum (escopo + filtros), sem o recorte de data/status (que muda por modo).
  const baseWhere: Prisma.TaskWhereInput = {
    ...userScope,
    ...(cat ? { category: cat } : {}),
    ...(tipo ? { taskTypeId: tipo } : {}),
  };

  // Recorte de status/data por modo. "ambos" = concluídas (por data de conclusão)
  // OU pendentes (por prazo) no período.
  const modeClause = (m: Mode): Prisma.TaskWhereInput =>
    m === "concluidas"
      ? { status: "CONCLUIDA", completedAt: { gte: start, lt: end } }
      : m === "pendentes"
        ? { status: { in: ["PENDENTE", "EM_ANDAMENTO"] }, deadline: { gte: start, lt: end } }
        : {
            OR: [
              { status: "CONCLUIDA", completedAt: { gte: start, lt: end } },
              { status: { in: ["PENDENTE", "EM_ANDAMENTO"] }, deadline: { gte: start, lt: end } },
            ],
          };
  // Data "efetiva" de cada tarefa para o gráfico por dia: conclusão (concluídas)
  // ou prazo (pendentes); no modo "ambos" depende do status da própria tarefa.
  const whenOf = (t: { status: string; completedAt: Date | null; deadline: Date | null }) =>
    mode === "concluidas"
      ? t.completedAt
      : mode === "pendentes"
        ? t.deadline
        : t.status === "CONCLUIDA"
          ? t.completedAt
          : t.deadline;

  const where: Prisma.TaskWhereInput = { ...baseWhere, ...modeClause(mode) };

  const items = await prisma.task.findMany({
    where,
    select: { status: true, category: true, estimatedMinutes: true, completedAt: true, deadline: true, taskTypeId: true },
  });

  const totalCount = items.length;
  const totalMinutes = items.reduce((s, t) => s + t.estimatedMinutes, 0);
  const todayMid = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  // Atrasadas: pendentes com prazo vencido (relevante em "pendentes" e "ambos").
  const overdue = mode !== "concluidas"
    ? items.filter((t) => t.status !== "CONCLUIDA" && t.deadline && t.deadline.getTime() < todayMid).length
    : 0;

  // Por dia (do período)
  const daily = new Array(rangeDays).fill(0) as number[];
  for (const t of items) {
    const when = whenOf(t);
    if (!when) continue;
    const idx = Math.floor((Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), when.getUTCDate()) - start.getTime()) / 86400000);
    if (idx >= 0 && idx < rangeDays) daily[idx]++;
  }
  const maxDaily = Math.max(1, ...daily);
  const activeDays = daily.filter((n) => n > 0).length;

  // Por categoria
  const byCat = new Map<string, { count: number; minutes: number }>();
  for (const t of items) {
    const c = byCat.get(t.category) ?? { count: 0, minutes: 0 };
    c.count++; c.minutes += t.estimatedMinutes; byCat.set(t.category, c);
  }

  // Por espécie
  const bySpecies = new Map<string, { count: number; minutes: number }>();
  for (const t of items) {
    const key = t.taskTypeId ?? "__none__";
    const c = bySpecies.get(key) ?? { count: 0, minutes: 0 };
    c.count++; c.minutes += t.estimatedMinutes; bySpecies.set(key, c);
  }
  const speciesRows = [...bySpecies.entries()]
    .map(([id, v]) => ({ name: id === "__none__" ? "Sem espécie" : speciesName.get(id) ?? "(removida)", ...v }))
    .sort((a, b) => b.count - a.count);

  // Tabela por usuário do setor — respeita modo + filtros (exceto usuário).
  let team: { id: string; name: string; count: number; minutes: number }[] = [];
  if (canSeeReports) {
    const teamScope = orgTeamScope;
    const teamWhere: Prisma.TaskWhereInput = {
      ...teamScope,
      ...(cat ? { category: cat } : {}),
      ...(tipo ? { taskTypeId: tipo } : {}),
      ...modeClause(mode),
    };
    const grouped = await prisma.task.groupBy({
      by: ["userId"],
      where: teamWhere,
      _count: { _all: true },
      _sum: { estimatedMinutes: true },
    });
    const stats = new Map(grouped.map((g) => [g.userId, { count: g._count._all, minutes: g._sum.estimatedMinutes ?? 0 }]));
    team = users
      .map((u) => ({ id: u.id, name: u.name?.trim() || u.email, count: stats.get(u.id)?.count ?? 0, minutes: stats.get(u.id)?.minutes ?? 0 }))
      .sort((a, b) => b.count - a.count || b.minutes - a.minutes);
  }

  // Variância de tempo (só admin, só concluídas): quanto cada um demorou ALÉM
  // do tempo padrão da atividade (estimatedMinutes − standardMinutes). Só conta
  // tarefas com padrão registrado (standardMinutes não nulo).
  let variance: { id: string; name: string; over: number; count: number }[] = [];
  if (admin && mode !== "pendentes") {
    const vTasks = await prisma.task.findMany({
      where: {
        ...orgTeamScope,
        ...(cat ? { category: cat } : {}),
        ...(tipo ? { taskTypeId: tipo } : {}),
        status: "CONCLUIDA",
        completedAt: { gte: start, lt: end },
        standardMinutes: { not: null },
      },
      select: { userId: true, estimatedMinutes: true, standardMinutes: true },
    });
    const vm = new Map<string, { over: number; count: number }>();
    for (const t of vTasks) {
      const over = t.estimatedMinutes - (t.standardMinutes ?? 0);
      const cur = vm.get(t.userId) ?? { over: 0, count: 0 };
      cur.over += over;
      cur.count++;
      vm.set(t.userId, cur);
    }
    variance = users
      .map((u) => ({
        id: u.id,
        name: u.name?.trim() || u.email,
        over: vm.get(u.id)?.over ?? 0,
        count: vm.get(u.id)?.count ?? 0,
      }))
      .filter((v) => v.count > 0)
      .sort((a, b) => b.over - a.over);
  }

  // Comparação de colaboradores (admin): série por dia + totais por usuário, para
  // o gráfico de linhas/barras. Só para períodos razoáveis (<= 62 dias).
  const dayLabels: string[] = [];
  const dayDates: string[] = [];
  for (let i = 0; i < rangeDays; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    dayLabels.push(String(d.getUTCDate()));
    dayDates.push(d.toISOString().slice(0, 10));
  }
  let teamSeries: { id: string; name: string; daily: number[]; count: number; minutes: number }[] = [];
  if (canSeeReports && rangeDays <= 62) {
    const teamFilter = { ...orgTeamScope, ...(cat ? { category: cat } : {}), ...(tipo ? { taskTypeId: tipo } : {}) };
    const teamItems = await prisma.task.findMany({
      where: { ...teamFilter, ...modeClause(mode) },
      select: { userId: true, status: true, completedAt: true, deadline: true, estimatedMinutes: true },
    });
    const sm = new Map<string, { daily: number[]; count: number; minutes: number }>();
    for (const t of teamItems) {
      const when = whenOf(t);
      if (!when) continue;
      const idx = Math.floor(
        (Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), when.getUTCDate()) - start.getTime()) / 86400000,
      );
      if (idx < 0 || idx >= rangeDays) continue;
      let s = sm.get(t.userId);
      if (!s) {
        s = { daily: new Array(rangeDays).fill(0), count: 0, minutes: 0 };
        sm.set(t.userId, s);
      }
      s.daily[idx]++;
      s.count++;
      s.minutes += t.estimatedMinutes;
    }
    teamSeries = users
      .map((u) => {
        const s = sm.get(u.id);
        return {
          id: u.id,
          name: u.name?.trim() || u.email,
          daily: s?.daily ?? new Array(rangeDays).fill(0),
          count: s?.count ?? 0,
          minutes: s?.minutes ?? 0,
        };
      })
      .filter((s) => s.count > 0)
      .sort((a, b) => b.count - a.count);
  }

  // Navegação de mês preservando filtros (zera de/até).
  const navParams = (y: number, m0: number) => {
    const p = new URLSearchParams({ mes: monthParam(y, m0), modo: mode });
    if (canSeeReports && scopeUserId !== "all") p.set("userId", scopeUserId);
    if (teamId) p.set("equipe", teamId);
    if (cat) p.set("cat", cat);
    if (tipo) p.set("tipo", tipo);
    return `/dashboard?${p.toString()}`;
  };
  const prevM0 = month0 === 0 ? 11 : month0 - 1;
  const prevY = month0 === 0 ? year - 1 : year;
  const nextM0 = month0 === 11 ? 0 : month0 + 1;
  const nextY = month0 === 11 ? year + 1 : year;

  const scopeName =
    scopeUserId === "all"
      ? teamName
        ? `Equipe ${teamName} (todos)`
        : "Equipe (todos)"
      : team.find((t) => t.id === scopeUserId)?.name ?? "Você";
  const countLabel = mode === "concluidas" ? "Concluídas" : mode === "pendentes" ? "Pendentes" : "Tarefas";

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Produtividade</p>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "concluidas" ? "Tarefas concluídas" : mode === "pendentes" ? "Tarefas pendentes" : "Concluídas + pendentes"} · {periodLabel}
            {canSeeReports ? ` · ${scopeName}` : ""}
          </p>
        </div>
        {!hasRange && (
          <div className="flex items-center gap-2">
            <Link href={navParams(prevY, prevM0)} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-muted" aria-label="Mês anterior">
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <span className="min-w-[140px] text-center text-sm font-semibold">{MONTH_NAMES[month0]} {year}</span>
            <Link href={navParams(nextY, nextM0)} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-muted" aria-label="Próximo mês">
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </header>

      {/* Filtros (formulário GET) */}
      <form action="/dashboard" method="get" className="mb-6 grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3 md:grid-cols-4 lg:grid-cols-7">
        <div className="col-span-2 flex items-center gap-1.5 text-sm font-medium text-muted-foreground md:col-span-4 lg:col-span-7">
          <Filter className="h-4 w-4" /> Filtros
        </div>
        {canSeeReports && teams.length > 0 && (
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">Equipe</span>
            <Select name="equipe" defaultValue={teamId}>
              <option value="">Todas as equipes</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
          </label>
        )}
        {canSeeReports && (
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">Usuário</span>
            <Select name="userId" defaultValue={scopeUserId}>
              <option value="all">{teamName ? `${teamName} (todos)` : "Equipe (todos)"}</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name?.trim() || u.email}</option>
              ))}
            </Select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground">Visão</span>
          <Select name="modo" defaultValue={mode}>
            <option value="concluidas">Concluídas (produzido)</option>
            <option value="pendentes">Pendentes (a fazer)</option>
            <option value="ambos">Ambos (concluídas + pendentes)</option>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground">Categoria</span>
          <Select name="cat" defaultValue={cat}>
            <option value="">Todas</option>
            {CATEGORIES_ORDER.map((c) => (
              <option key={c} value={c}>{CATEGORY_META[c].label}</option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground">Espécie</span>
          <Select name="tipo" defaultValue={tipo}>
            <option value="">Todas</option>
            {species.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground">De</span>
          <Input type="date" name="de" defaultValue={hasRange ? searchParams.de : ""} className="h-9" />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground">Até</span>
          <Input type="date" name="ate" defaultValue={hasRange ? searchParams.ate : ""} className="h-9" />
        </label>
        {!hasRange && <input type="hidden" name="mes" value={monthParam(year, month0)} />}
        <div className="col-span-2 flex items-end gap-2 md:col-span-4 lg:col-span-1">
          <button type="submit" className={cn(buttonVariants({ size: "sm" }), "w-full")}>Aplicar</button>
          <Link href="/dashboard" className={cn(buttonVariants({ size: "sm", variant: "ghost" }))}>Limpar</Link>
        </div>
      </form>

      {/* KPIs */}
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon={<CheckCircle2 className="h-4 w-4" />} label={countLabel} value={String(totalCount)} />
        <Kpi icon={<Clock className="h-4 w-4" />} label="Tempo estimado" value={fmtH(totalMinutes)} />
        {mode === "pendentes" ? (
          <Kpi icon={<AlertTriangle className="h-4 w-4" />} label="Atrasadas" value={String(overdue)} accent={overdue > 0} />
        ) : (
          <Kpi icon={<CalendarRange className="h-4 w-4" />} label="Dias com entrega" value={`${activeDays} / ${rangeDays}`} />
        )}
        <Kpi icon={<CheckCircle2 className="h-4 w-4" />} label="Média por dia ativo" value={activeDays ? (totalCount / activeDays).toFixed(1) : "0"} />
      </div>

      {/* Por dia */}
      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {mode === "concluidas" ? "Concluídas por dia" : mode === "pendentes" ? "Prazos por dia" : "Tarefas por dia (conclusão/prazo)"}
        </h2>
        {totalCount === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            Nada para {periodLabel} com os filtros atuais.
          </p>
        ) : rangeDays > 62 ? (
          <p className="rounded-lg border border-border bg-muted/20 p-3 text-sm text-muted-foreground">
            Período longo ({rangeDays} dias) — gráfico por dia omitido. Veja os totais por categoria/espécie abaixo.
          </p>
        ) : (
          <div className="flex items-end gap-0.5 rounded-lg border border-border bg-background p-3" style={{ height: 140 }}>
            {daily.map((n, i) => (
              <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1" title={`Dia ${i + 1}: ${n}`}>
                <div className={cn("w-full rounded-t", n === 0 ? "bg-muted" : mode === "pendentes" ? "bg-cat-prazo" : "bg-primary/80")} style={{ height: `${(n / maxDaily) * 100}%`, minHeight: n > 0 ? 4 : 1 }} />
                {(i + 1) % 5 === 0 && <span className="text-[9px] text-muted-foreground">{i + 1}</span>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Por categoria + por espécie lado a lado */}
      {totalCount > 0 && (
        <div className="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Por categoria</h2>
            <div className="space-y-2 rounded-lg border border-border bg-background p-4">
              {CATEGORIES_ORDER.filter((c) => byCat.has(c)).map((c) => {
                const meta = CATEGORY_META[c as TaskCategory];
                const stat = byCat.get(c)!;
                const pct = Math.round((stat.count / totalCount) * 100);
                return (
                  <div key={c} className="flex items-center gap-3 text-sm">
                    <span className="flex w-28 flex-shrink-0 items-center gap-1.5">
                      <span className={cn("h-2.5 w-2.5 rounded-full", meta?.color)} />
                      {meta?.label ?? c}
                    </span>
                    <div className="h-3 flex-1 overflow-hidden rounded bg-muted">
                      <div className={cn("h-full rounded", meta?.color)} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-24 flex-shrink-0 text-right tabular-nums text-muted-foreground">{stat.count} · {fmtH(stat.minutes)}</span>
                  </div>
                );
              })}
            </div>
          </section>
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Por espécie</h2>
            <div className="space-y-2 rounded-lg border border-border bg-background p-4">
              {speciesRows.map((s) => {
                const pct = Math.round((s.count / totalCount) * 100);
                return (
                  <div key={s.name} className="flex items-center gap-3 text-sm">
                    <span className="w-32 flex-shrink-0 truncate" title={s.name}>{s.name}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded bg-muted">
                      <div className="h-full rounded bg-primary/70" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-24 flex-shrink-0 text-right tabular-nums text-muted-foreground">{s.count} · {fmtH(s.minutes)}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Comparar colaboradores — seleção + linhas e barras */}
      {canSeeReports && teamSeries.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            <Users className="h-4 w-4" /> Comparar colaboradores
            {tipo ? ` · ${speciesName.get(tipo) ?? "espécie"}` : cat ? ` · ${CATEGORY_META[cat as TaskCategory]?.label}` : ""}
          </h2>
          <TeamComparison series={teamSeries} dayLabels={dayLabels} dayDates={dayDates} metricLabel={countLabel} mode={mode} />
          <p className="mt-2 text-xs text-muted-foreground">
            Selecione as pessoas para comparar o rendimento. Linha = evolução no período (acumulado/diário);
            barras = total de tarefas {mode === "concluidas" ? "concluídas" : mode === "pendentes" ? "pendentes" : "(concluídas + pendentes)"} e tempo estimado.
            Filtre por espécie/categoria acima para comparar por função.
          </p>
        </section>
      )}
      {canSeeReports && rangeDays > 62 && (
        <p className="mb-8 rounded-lg border border-border bg-muted/20 p-3 text-sm text-muted-foreground">
          Período longo ({rangeDays} dias) — comparativo gráfico omitido. Use um intervalo de até ~2 meses
          para comparar colaboradores.
        </p>
      )}

      {/* Variância de tempo (admin, concluídas) — tempo além do padrão */}
      {admin && mode !== "pendentes" && variance.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            <Clock className="h-4 w-4" /> Tempo além do padrão (por usuário)
          </h2>
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Usuário</th>
                  <th className="px-3 py-2 text-right font-medium">Tarefas medidas</th>
                  <th className="px-3 py-2 text-right font-medium">Além do padrão (total)</th>
                  <th className="px-3 py-2 text-right font-medium">Média/tarefa</th>
                </tr>
              </thead>
              <tbody>
                {variance.map((v) => {
                  const avg = v.count ? Math.round(v.over / v.count) : 0;
                  const sign = (n: number) => (n > 0 ? `+${fmtH(n)}` : n < 0 ? `-${fmtH(-n)}` : "0");
                  const tone = (n: number) =>
                    n > 0 ? "text-cat-urgente" : n < 0 ? "text-cat-rotina" : "text-muted-foreground";
                  return (
                    <tr key={v.id} className="border-t border-border">
                      <td className="px-3 py-2">{v.name}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{v.count}</td>
                      <td className={cn("px-3 py-2 text-right tabular-nums font-medium", tone(v.over))}>{sign(v.over)}</td>
                      <td className={cn("px-3 py-2 text-right tabular-nums", tone(avg))}>{sign(avg)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Quanto cada um demorou a mais (ou a menos) do que o tempo padrão da atividade. Só conta
            tarefas concluídas com tempo padrão registrado. Visível apenas para administradores.
          </p>
        </section>
      )}

      {/* Por usuário do setor (admin ou usuário com permissão de relatórios) */}
      {canSeeReports && (
        <section>
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            <Users className="h-4 w-4" /> Por usuário {teamName ? `· Equipe ${teamName}` : "(setor)"}
          </h2>
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Usuário</th>
                  <th className="px-3 py-2 text-right font-medium">{countLabel}</th>
                  <th className="px-3 py-2 text-right font-medium">Tempo estimado</th>
                  <th className="px-3 py-2 text-right font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {team.map((u) => {
                  const p = new URLSearchParams({ modo: mode, userId: u.id });
                  if (!hasRange) p.set("mes", monthParam(year, month0));
                  else { p.set("de", searchParams.de!); p.set("ate", searchParams.ate!); }
                  if (teamId) p.set("equipe", teamId);
                  if (cat) p.set("cat", cat);
                  if (tipo) p.set("tipo", tipo);
                  return (
                    <tr key={u.id} className={cn("border-t border-border", scopeUserId === u.id && "bg-primary/5")}>
                      <td className="px-3 py-2">{u.name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{u.count}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{fmtH(u.minutes)}</td>
                      <td className="px-3 py-2 text-right">
                        <Link href={`/dashboard?${p.toString()}`} className="text-xs text-primary hover:underline">Ver</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}

function Kpi({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string; accent?: boolean }) {
  return (
    <div className={cn("rounded-lg border bg-background p-4", accent ? "border-cat-urgente/40" : "border-border")}>
      <div className={cn("flex items-center gap-1.5 text-xs", accent ? "text-cat-urgente" : "text-muted-foreground")}>
        {icon}
        {label}
      </div>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", accent && "text-cat-urgente")}>{value}</p>
    </div>
  );
}
