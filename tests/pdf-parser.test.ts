import { describe, it, expect } from "vitest";
import { parseAgendaText } from "@/lib/pdf-parser";

describe("parseAgendaText", () => {
  it("categoriza linhas com palavras-chave de prazo como PRAZO", () => {
    const tasks = parseAgendaText("Intimação processo 0001234-56 - prazo 20/05/2026");
    expect(tasks).toHaveLength(1);
    expect(tasks[0].category).toBe("PRAZO");
  });

  it("categoriza linhas com 'análise' ou 'minuta' como PRAZO (análises são prazos)", () => {
    const tasks = parseAgendaText(
      [
        "Elaborar minuta de petição inicial para autor X",
        "Análise do contrato firmado entre as partes",
      ].join("\n"),
    );
    expect(tasks).toHaveLength(2);
    expect(tasks[0].category).toBe("PRAZO");
    expect(tasks[1].category).toBe("PRAZO");
  });

  it("categoriza linhas com 'audiência' como AUDIENCIA", () => {
    const tasks = parseAgendaText("Audiência de conciliação do processo do cliente");
    expect(tasks[0].category).toBe("AUDIENCIA");
  });

  it("usa TAREFA como fallback quando não há palavra-chave reconhecida", () => {
    const tasks = parseAgendaText("Enviar e-mail confirmando recebimento dos documentos");
    expect(tasks[0].category).toBe("TAREFA");
  });

  it("extrai prazo no formato DD/MM/YYYY", () => {
    const tasks = parseAgendaText("Audiência marcada para 25/06/2026");
    expect(tasks[0].deadline).toBe("2026-06-25");
  });

  it("descarta linhas curtas, paginação e cabeçalhos", () => {
    const tasks = parseAgendaText(
      [
        "Página 1 / 10",
        "Relatório de tarefas Astrea",
        "===================",
        "1234",
        "Elaborar parecer sobre o caso de João da Silva",
        "Página 2",
      ].join("\n"),
    );
    expect(tasks).toHaveLength(1);
    expect(tasks[0].name).toMatch(/Elaborar parecer/);
  });

  it("deduplica linhas idênticas", () => {
    const tasks = parseAgendaText(
      [
        "Análise do processo 123",
        "Análise do processo 123",
        "Análise do processo 456",
      ].join("\n"),
    );
    expect(tasks).toHaveLength(2);
  });

  it("aplica estimativa default por categoria", () => {
    const tasks = parseAgendaText(
      ["Análise contratual do caso", "Enviar relatório semanal"].join("\n"),
    );
    // "análise" → PRAZO (default 90 min); "Enviar relatório" → TAREFA (default 30 min)
    expect(tasks[0].category).toBe("PRAZO");
    expect(tasks[0].estimatedMinutes).toBe(90);
    expect(tasks[1].category).toBe("TAREFA");
    expect(tasks[1].estimatedMinutes).toBe(30);
  });
});

describe("durações-padrão por tipo de tarefa", () => {
  const dur = (text: string) => parseAgendaText(text)[0].estimatedMinutes;

  it("consultar / verificar / acompanhar = 15 min", () => {
    expect(dur("Consultar o andamento do processo do cliente")).toBe(15);
    expect(dur("Verificar a juntada de documentos no feito")).toBe(15);
    expect(dur("Acompanhar o desfecho do tema repetitivo")).toBe(15);
  });

  it("ciência = 10 min", () => {
    expect(dur("Dar ciência ao cliente sobre a decisão")).toBe(10);
  });

  it("sentença/acórdão divididos ('verificar se é caso de...') = 1h cada", () => {
    expect(dur("Verificar se é caso de embargos de declaração")).toBe(60);
    expect(dur("Verificar se é caso de recurso inominado")).toBe(60);
  });

  it("preparar sustentação oral / audiência = 2h", () => {
    expect(dur("Preparar-se para sustentação oral no TRF")).toBe(120);
    expect(dur("Preparar-se para audiência de instrução")).toBe(120);
  });

  it("audiência (evento) = 1h", () => {
    expect(dur("Audiência de conciliação do processo")).toBe(60);
  });

  it("'tirar lista...' e 'verificar recurso administrativo' = 30 min (prioridade)", () => {
    expect(dur("Tirar lista Eproc e verificar necessidade de manifestação")).toBe(30);
    expect(dur("Tirar lista e verificar casos de incidente e sustentação oral")).toBe(30);
    expect(dur("Tirar lista e verificar casos de sustentação oral")).toBe(30);
    expect(dur("Verificar recurso administrativo no INSS")).toBe(30);
  });

  it("peças jurídicas (tags) com tempos definidos", () => {
    expect(dur("Analisar a sentença proferida nos autos")).toBe(120);
    expect(dur("Estudar o acórdão do tribunal")).toBe(120);
    expect(dur("Apresentar réplica à contestação")).toBe(120);
    expect(dur("Elaborar recurso administrativo ao INSS")).toBe(120);
    expect(dur("Protocolar manifestação sobre os documentos")).toBe(60);
    expect(dur("Apresentar contrarrazões ao recurso")).toBe(60);
    expect(dur("Formular proposta de acordo com a parte")).toBe(60);
  });
});

describe("parseAgendaText — formato Astrea (blocos)", () => {
  const astrea = [
    "SEG", "01/06/2026", "-", "",
    "ANÁLISE INICIAL", "DEBORAH MARIA RONDINA", "x INSS PIRAJU",
    "Leonardo da", "Silva Alves", "Em", "andamento", "08/12/2025 -", "13:48",
    "QUI", "04/06/2026", "08:00 -", "18:00", "",
    "FERIADO - CORPUS CHRISTI",
    "Leonardo da", "Silva Alves", "Em", "andamento", "20/05/2026 -", "13:46",
    "TER", "02/06/2026", "-", "",
    "consultar", "REGINA ISABEL DE CAMPOS", "x INSS AVARÉ",
    "Leonardo da", "Silva Alves", "Em", "andamento", "Baixa", "25/11/2025 -", "13:34",
  ].join("\n");

  it("gera uma tarefa por bloco (dia da semana), não por linha", () => {
    const tasks = parseAgendaText(astrea);
    expect(tasks).toHaveLength(3);
  });

  it("extrai título (ação + cliente) e prazo do bloco", () => {
    const tasks = parseAgendaText(astrea);
    expect(tasks[0].name).toContain("Análise Inicial");
    expect(tasks[0].name).toContain("Deborah Maria Rondina");
    expect(tasks[0].deadline).toBe("2026-06-01");
    expect(tasks[2].name).toContain("Regina Isabel de Campos");
  });

  it("detecta feriado de dia inteiro com horário fixo e duração correta", () => {
    const tasks = parseAgendaText(astrea);
    const feriado = tasks[1];
    expect(feriado.fullDay).toBe(true);
    expect(feriado.fixedStart).toBe("08:00");
    expect(feriado.fixedEnd).toBe("18:00");
    expect(feriado.estimatedMinutes).toBe(600);
    expect(feriado.category).toBe("EVENTO");
  });

  it("extrai status 'Em andamento' (1 timestamp) sem data de conclusão", () => {
    const tasks = parseAgendaText(astrea);
    // 1º bloco do sample é "Em andamento".
    expect(tasks[0].status).toBe("EM_ANDAMENTO");
    expect(tasks[0].statusLabel).toBe("Em andamento");
    expect(tasks[0].completedAtISO).toBeNull();
  });

  it("extrai 'Concluído' com prioridade colada (ConcluídoBaixa) e data de cumprimento (2 timestamps)", () => {
    const input = [
      "SEG", "01/06/2026", "-", "",
      "Enviar relatório de atendimentos", "CLIENTE TESTE", "x INSS",
      "Leonardo da", "Silva Alves", "ConcluídoBaixa", "08/12/2025 -", "10:33", "01/06/2026 -", "06:56",
      "TER", "02/06/2026", "-", "",
      "Análise inicial", "OUTRO CLIENTE", "x INSS",
      "Leonardo da", "Silva Alves", "Em", "andamento", "20/05/2026 -", "13:46",
      "QUA", "03/06/2026", "-", "",
      "Mais uma tarefa qualquer", "TERCEIRO", "x INSS",
      "Leonardo da", "Silva Alves", "Concluído", "20/05/2026 -", "09:00", "29/05/2026 - 14:32",
    ].join("\n");
    const tasks = parseAgendaText(input);
    const concl = tasks.find((t) => /Enviar relat/i.test(t.name));
    expect(concl?.status).toBe("CONCLUIDA");
    expect(concl?.statusLabel).toBe("Concluído");
    // Data de cumprimento = ÚLTIMO timestamp (não o de criação).
    expect(concl?.completedAtISO).toBe("2026-06-01");
    // O status/prioridade/datas não devem vazar para o nome.
    expect(concl?.name).not.toMatch(/Conclu|Baixa|2025|10:33/);

    // Timestamp combinado "DD/MM/YYYY - HH:MM" numa linha só também é entendido.
    const combo = tasks.find((t) => /Mais uma tarefa/i.test(t.name));
    expect(combo?.status).toBe("CONCLUIDA");
    expect(combo?.completedAtISO).toBe("2026-05-29");
  });

  it("prazo com horário fixo permanece PRAZO (não vira EVENTO)", () => {
    const input = [
      "SEX", "05/06/2026", "14:00 -", "15:00", "",
      "Protocolar petição inicial", "CLIENTE TESTE", "x INSS",
      "Leonardo da", "Silva Alves", "Em", "andamento", "20/05/2026 -", "13:46",
      "SEG", "08/06/2026", "-", "",
      "Reunião com cliente", "FULANO", "x BANCO",
      "Leonardo da", "Silva Alves", "Em", "andamento", "20/05/2026 -", "13:46",
      "TER", "09/06/2026", "-", "",
      "Análise inicial", "BELTRANO", "x INSS",
      "Leonardo da", "Silva Alves", "Em", "andamento", "20/05/2026 -", "13:46",
    ].join("\n");
    const tasks = parseAgendaText(input);
    const prazo = tasks.find((t) => /Protocolar petição/i.test(t.name));
    expect(prazo?.fixedStart).toBe("14:00");
    expect(prazo?.category).toBe("PRAZO");
  });
});
