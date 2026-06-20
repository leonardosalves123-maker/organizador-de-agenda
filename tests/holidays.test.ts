import { describe, it, expect } from "vitest";
import { nationalHolidays, holidaysMap } from "@/lib/holidays";

describe("feriados nacionais", () => {
  it("inclui os feriados fixos", () => {
    const map = new Map(nationalHolidays(2026).map((h) => [h.iso, h.name]));
    expect(map.get("2026-01-01")).toBe("Confraternização Universal");
    expect(map.get("2026-04-21")).toBe("Tiradentes");
    expect(map.get("2026-05-01")).toBe("Dia do Trabalho");
    expect(map.get("2026-09-07")).toBe("Independência do Brasil");
    expect(map.get("2026-10-12")).toBe("Nossa Senhora Aparecida");
    expect(map.get("2026-11-02")).toBe("Finados");
    expect(map.get("2026-11-15")).toBe("Proclamação da República");
    expect(map.get("2026-11-20")).toBe("Consciência Negra");
    expect(map.get("2026-12-25")).toBe("Natal");
  });

  it("calcula os feriados móveis a partir da Páscoa (2026: Páscoa 05/04)", () => {
    const map = new Map(nationalHolidays(2026).map((h) => [h.iso, h.name]));
    // Corpus Christi 2026 = 04/06 (confere com o PDF do Astrea)
    expect(map.get("2026-06-04")).toBe("Corpus Christi");
    // Sexta-feira Santa = 03/04
    expect(map.get("2026-04-03")).toBe("Sexta-feira Santa");
    // Carnaval terça = 17/02
    expect(map.get("2026-02-17")).toBe("Carnaval");
  });

  it("calcula a Páscoa corretamente em outros anos", () => {
    // Páscoa 2025 = 20/04 → Corpus Christi = 19/06
    expect(new Map(nationalHolidays(2025).map((h) => [h.iso, h.name])).get("2025-06-19")).toBe("Corpus Christi");
    // Páscoa 2024 = 31/03 → Sexta-feira Santa = 29/03
    expect(new Map(nationalHolidays(2024).map((h) => [h.iso, h.name])).get("2024-03-29")).toBe("Sexta-feira Santa");
  });

  it("holidaysMap combina vários anos", () => {
    const m = holidaysMap([2025, 2026]);
    expect(m.get("2025-12-25")).toBe("Natal");
    expect(m.get("2026-12-25")).toBe("Natal");
  });
});
