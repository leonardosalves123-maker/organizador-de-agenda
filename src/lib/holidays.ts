// Feriados nacionais brasileiros (fixos + móveis baseados na Páscoa).
// Cálculo da Páscoa: algoritmo de Meeus/Jones/Butcher (Gregoriano).

export type Holiday = { iso: string; name: string };

function easterSundayUTC(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = março, 4 = abril
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function shift(d: Date, days: number): Date {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + days);
  return r;
}

const FIXED: Array<[number, number, string]> = [
  [1, 1, "Confraternização Universal"],
  [4, 21, "Tiradentes"],
  [5, 1, "Dia do Trabalho"],
  [9, 7, "Independência do Brasil"],
  [10, 12, "Nossa Senhora Aparecida"],
  [11, 2, "Finados"],
  [11, 15, "Proclamação da República"],
  [11, 20, "Consciência Negra"],
  [12, 25, "Natal"],
];

export function nationalHolidays(year: number): Holiday[] {
  const easter = easterSundayUTC(year);
  const list: Holiday[] = FIXED.map(([m, d, name]) => ({
    iso: toISO(new Date(Date.UTC(year, m - 1, d))),
    name,
  }));
  // Móveis (recesso forense / amplamente observados)
  list.push({ iso: toISO(shift(easter, -48)), name: "Carnaval" });
  list.push({ iso: toISO(shift(easter, -47)), name: "Carnaval" });
  list.push({ iso: toISO(shift(easter, -2)), name: "Sexta-feira Santa" });
  list.push({ iso: toISO(shift(easter, 60)), name: "Corpus Christi" });
  return list.sort((a, b) => a.iso.localeCompare(b.iso));
}

// Mapa iso -> nome para vários anos.
export function holidaysMap(years: number[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const y of years) for (const h of nationalHolidays(y)) m.set(h.iso, h.name);
  return m;
}
