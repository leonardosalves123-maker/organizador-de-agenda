// Utilidades de fuso horário. O servidor (Vercel) roda em UTC; o usuário pode
// estar em outro fuso (ex.: America/Sao_Paulo, UTC-3). Estas funções derivam a
// data e a hora "agora" no fuso do usuário, para o motor saber a partir de qual
// horário as tarefas de HOJE ainda podem ser distribuídas.

const FALLBACK_TZ = "America/Sao_Paulo";

// Partes de data/hora "agora" no fuso informado.
function partsInZone(timeZone: string, when: Date) {
  let tz = timeZone || FALLBACK_TZ;
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    // Fuso inválido: cai no padrão.
    tz = FALLBACK_TZ;
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
  const map: Record<string, string> = {};
  for (const p of fmt.formatToParts(when)) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const year = Number(map.year);
  const month = Number(map.month); // 1-12
  const day = Number(map.day);
  let hour = Number(map.hour);
  if (hour === 24) hour = 0; // alguns ambientes formatam meia-noite como "24"
  const minute = Number(map.minute);
  return { year, month, day, hour, minute };
}

// Data/hora "agora" no fuso do usuário, em formato útil para o motor.
//   dateISO  : "YYYY-MM-DD" do dia local de hoje
//   minutes  : minutos desde a meia-noite local (hora atual)
//   today    : Date cuja parte local (getFullYear/Month/Date) corresponde a hoje
//              no fuso — compatível com o scheduler, que usa getDate() local.
export function nowInZone(timeZone: string, when: Date = new Date()) {
  const { year, month, day, hour, minute } = partsInZone(timeZone, when);
  const dateISO = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const today = new Date(year, month - 1, day);
  return { dateISO, minutes: hour * 60 + minute, today };
}

// Lista de fusos oferecidos na configuração (cobre o Brasil + alguns comuns).
export const TIMEZONE_OPTIONS: { value: string; label: string }[] = [
  { value: "America/Sao_Paulo", label: "Brasília (São Paulo) — UTC−3" },
  { value: "America/Manaus", label: "Manaus / Cuiabá — UTC−4" },
  { value: "America/Rio_Branco", label: "Acre (Rio Branco) — UTC−5" },
  { value: "America/Noronha", label: "Fernando de Noronha — UTC−2" },
  { value: "America/Belem", label: "Belém / Fortaleza — UTC−3" },
  { value: "UTC", label: "UTC (sem fuso)" },
  { value: "America/New_York", label: "Nova York — UTC−5/−4" },
  { value: "Europe/Lisbon", label: "Lisboa — UTC±0/+1" },
];
