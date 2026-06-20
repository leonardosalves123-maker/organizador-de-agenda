import Link from "next/link";
import { CalendarRange, Clock3, Hourglass, Briefcase, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function fmtH(min: number) {
  const sign = min < 0 ? "−" : "";
  const a = Math.abs(Math.round(min));
  const h = Math.floor(a / 60);
  const m = a % 60;
  return m === 0 ? `${sign}${h}h` : `${sign}${h}h${String(m).padStart(2, "0")}`;
}

function monthLabel(monthISO: string | null) {
  if (!monthISO) return "";
  const [y, m] = monthISO.split("-");
  return `${MONTH_NAMES[Number(m) - 1]} de ${y}`;
}

// Panorama do mês: confronta as HORAS LÍQUIDAS do mês (total e o que ainda resta,
// considerando só os dias úteis faltantes e a hora atual de hoje) com o TRABALHO
// (total estimado e o que falta entregar). O saldo livre = horas que restam no mês
// − trabalho que falta entregar até o fim do mês — evita "horas livres falsas".
export function MonthPanorama({
  hasConfig,
  monthISO,
  totalWorkDays,
  totalWorkMinutes,
  remainingWorkDays,
  remainingWorkMinutes,
  totalEstimatedMinutes,
  dueThisMonthMinutes,
  dueThisMonthCount,
}: {
  hasConfig: boolean;
  monthISO: string | null;
  totalWorkDays: number;
  totalWorkMinutes: number;
  remainingWorkDays: number;
  remainingWorkMinutes: number;
  totalEstimatedMinutes: number;
  dueThisMonthMinutes: number;
  dueThisMonthCount: number;
}) {
  if (!hasConfig) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground">
        Defina seu expediente em{" "}
        <Link href="/configuracoes" className="text-primary underline">
          Configurações
        </Link>{" "}
        para ver o panorama de horas do mês (horas líquidas, restante e saldo).
      </div>
    );
  }

  // Saldo livre = horas que restam no mês − trabalho que falta entregar no mês.
  const freeMin = remainingWorkMinutes - dueThisMonthMinutes;
  const over = freeMin < 0;

  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold">
          <CalendarRange className="h-4 w-4 text-primary" /> Panorama de {monthLabel(monthISO)}
        </h2>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Carga horária do mês baseada nos <strong>dias úteis</strong> (seu expediente − feriados
        nacionais). Reservar um dia/horário no <Link href="/plano" className="text-primary hover:underline">Plano</Link>{" "}
        não altera estas horas — o trabalho é compensado em outro dia.
      </p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric
          icon={<Clock3 className="h-4 w-4" />}
          label="Horas do mês"
          value={fmtH(totalWorkMinutes)}
          sub={`${totalWorkDays} dia(s) útil/úteis`}
        />
        <Metric
          icon={<Hourglass className="h-4 w-4" />}
          label="Horas restantes"
          value={fmtH(remainingWorkMinutes)}
          sub={`faltam ${remainingWorkDays} dia(s) útil/úteis`}
          accent="prazo"
        />
        <Metric
          icon={<Briefcase className="h-4 w-4" />}
          label="Trabalho total estimado"
          value={fmtH(totalEstimatedMinutes)}
          sub="pendente + concluído"
        />
        <Metric
          icon={<Briefcase className="h-4 w-4" />}
          label="Falta entregar (no mês)"
          value={fmtH(dueThisMonthMinutes)}
          sub={`${dueThisMonthCount} tarefa(s) até o fim do mês`}
          accent="prazo"
        />
      </div>

      {/* Saldo livre estimado do mês */}
      <div
        className={cn(
          "mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border p-3",
          over ? "border-cat-urgente/40 bg-cat-urgente/5" : "border-cat-rotina/40 bg-cat-rotina/5",
        )}
      >
        <div className="flex items-center gap-2 text-sm">
          <Wallet className={cn("h-4 w-4", over ? "text-cat-urgente" : "text-cat-rotina")} />
          <span className="font-medium">Saldo livre estimado no mês</span>
          <span className="text-xs text-muted-foreground">
            (horas restantes − falta entregar)
          </span>
        </div>
        <div className="text-right">
          <p className={cn("text-lg font-semibold tabular-nums", over ? "text-cat-urgente" : "text-cat-rotina")}>
            {fmtH(freeMin)}
          </p>
          <p className="text-xs text-muted-foreground">
            {over
              ? "o que falta entregar não cabe nas horas restantes do mês"
              : "horas livres após o que falta entregar"}
          </p>
        </div>
      </div>
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  accent?: "prazo";
}) {
  return (
    <div className="rounded-md border border-border bg-muted/20 p-3">
      <div className={cn("flex items-center gap-1.5 text-xs", accent === "prazo" ? "text-cat-prazo" : "text-muted-foreground")}>
        {icon}
        {label}
      </div>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
