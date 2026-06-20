import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { getMonthSummary } from "@/lib/month-close";
import { nowInZone } from "@/lib/tz";
import { MonthCloseList, type MonthCard } from "@/components/month-close-list";

export const dynamic = "force-dynamic";

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

// Mostra o mês corrente + os 5 anteriores.
const MONTHS_BACK = 5;

export default async function FechamentoPage() {
  const user = await getActiveUser();
  const tzConfig = await prisma.userConfig.findUnique({
    where: { userId: user.id },
    select: { timezone: true },
  });
  const today = nowInZone(tzConfig?.timezone ?? "America/Sao_Paulo").today;

  // Lista de chaves "YYYY-MM" do corrente para trás.
  const keys: { month: string; label: string }[] = [];
  for (let i = 0; i <= MONTHS_BACK; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    keys.push({ month, label: `${MONTH_NAMES[d.getMonth()]} de ${d.getFullYear()}` });
  }

  const summaries = await Promise.all(keys.map((k) => getMonthSummary(user.id, k.month)));
  const months: MonthCard[] = summaries.map((s, i) => ({
    month: s.month,
    label: keys[i].label,
    total: s.total,
    concluidas: s.concluidas,
    pendentes: s.pendentes,
    atrasadas: s.atrasadas,
    closed: s.closed,
    closedAt: s.closedAt ? s.closedAt.toISOString() : null,
  }));

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Encerramento</p>
        <h1 className="text-2xl font-semibold tracking-tight">Fechamento de mês</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Revise o resultado de cada mês (concluídas, pendentes e atrasadas) e feche o período. Fechar
          um mês é um marco de organização — não apaga tarefas. {" "}
          {user.lockUnfinishedMonths
            ? "A trava de fechamento está ativa para esta agenda."
            : "Por padrão, o fechamento é livre (apenas alerta sobre pendências)."}
        </p>
      </header>

      <MonthCloseList months={months} locked={user.lockUnfinishedMonths} />
    </main>
  );
}
