import { describe, it, expect } from "vitest";
import { computeMonthCapacity, type MonthCapacityConfig } from "@/lib/month-capacity";

const config: MonthCapacityConfig = {
  workStart: "08:00",
  workEnd: "18:00", // 10h
  lunchStart: "12:00",
  lunchEnd: "13:00", // -1h
  bufferMinutes: 60, // -1h
  breaks: [],
  weekdayRules: [0, 1, 2, 3, 4, 5, 6].map((w) => ({
    weekday: w,
    enabled: w >= 1 && w <= 5, // seg–sex
    customStart: null,
    customEnd: null,
  })),
};
const DAILY = 480; // 10h - 1h almoço - 1h buffer = 8h

// Conta dias úteis (seg–sex) de um intervalo [from..to] do mês (independente).
function countWeekdays(year: number, month0: number, fromDay: number, toDay: number): number {
  let n = 0;
  for (let d = fromDay; d <= toDay; d++) {
    const wd = new Date(year, month0, d).getDay();
    if (wd >= 1 && wd <= 5) n++;
  }
  return n;
}

describe("computeMonthCapacity", () => {
  const today = new Date(2026, 5, 10); // 2026-06-10 (quarta)
  const daysInMonth = 30;
  const base = {
    config,
    holidays: new Map<string, string>(),
    today,
    nowMinutes: 0,
  };

  it("total do mês = dias úteis × capacidade diária", () => {
    const r = computeMonthCapacity(base);
    const wd = countWeekdays(2026, 5, 1, daysInMonth);
    expect(r.totalWorkDays).toBe(wd);
    expect(r.totalWorkMinutes).toBe(wd * DAILY);
    expect(r.month).toBe("2026-06");
  });

  it("restante = dias úteis de hoje até o fim do mês (hoje cheio com nowMinutes=0)", () => {
    const r = computeMonthCapacity(base);
    const wd = countWeekdays(2026, 5, 10, daysInMonth);
    expect(r.remainingWorkDays).toBe(wd);
    expect(r.remainingWorkMinutes).toBe(wd * DAILY);
  });

  it("hoje conta proporcional à hora atual (descarta o que já passou)", () => {
    // 13:00 = 780 min. Hoje (quarta) sobra 13:00–18:00 = 300 − buffer 60 = 240.
    const r = computeMonthCapacity({ ...base, nowMinutes: 780 });
    const wdRest = countWeekdays(2026, 5, 10, daysInMonth);
    expect(r.remainingWorkDays).toBe(wdRest); // hoje ainda tem 240 > 0
    expect(r.remainingWorkMinutes).toBe((wdRest - 1) * DAILY + 240);
  });

  it("feriado num dia útil reduz o total e o restante", () => {
    const holidays = new Map([["2026-06-11", "Feriado fictício"]]); // quinta (após hoje)
    const r = computeMonthCapacity({ ...base, holidays });
    const wdTotal = countWeekdays(2026, 5, 1, daysInMonth) - 1;
    const wdRest = countWeekdays(2026, 5, 10, daysInMonth) - 1;
    expect(r.totalWorkDays).toBe(wdTotal);
    expect(r.remainingWorkDays).toBe(wdRest);
  });

  it("dias não úteis do usuário (feriado municipal/ponto facultativo) descontam das horas", () => {
    // 12/06 (sexta, dia útil) marcado como ponto facultativo → desconta 1 dia.
    const r = computeMonthCapacity({ ...base, userHolidays: new Set(["2026-06-12"]) });
    const wdTotal = countWeekdays(2026, 5, 1, daysInMonth) - 1;
    const wdRest = countWeekdays(2026, 5, 10, daysInMonth) - 1;
    expect(r.totalWorkDays).toBe(wdTotal);
    expect(r.remainingWorkDays).toBe(wdRest);
  });

  it("dias úteis desabilitados por regra (ex.: não trabalha quarta) reduzem o total", () => {
    const cfgNoWed: MonthCapacityConfig = {
      ...config,
      weekdayRules: config.weekdayRules.map((r) =>
        r.weekday === 3 ? { ...r, enabled: false } : r,
      ),
    };
    const r = computeMonthCapacity({ ...base, config: cfgNoWed });
    // Conta seg/ter/qui/sex (exclui quarta=3).
    let wd = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const w = new Date(2026, 5, d).getDay();
      if (w >= 1 && w <= 5 && w !== 3) wd++;
    }
    expect(r.totalWorkDays).toBe(wd);
  });
});
