import { describe, it, expect } from "vitest";
import { scheduleTasks } from "@/lib/scheduler";
import { baseConfig, task, MONDAY } from "./helpers";

describe("scheduleTasks", () => {
  it("retorna vazio quando não há tarefas", () => {
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [],
      startDate: MONDAY,
      numDays: 5,
    });
    expect(result.assignments).toHaveLength(0);
    expect(result.unscheduled).toHaveLength(0);
    expect(result.diagnostics).toHaveLength(5);
  });

  it("aloca tarefas pequenas no mesmo dia", () => {
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "a", estimatedMinutes: 60, category: "TAREFA" }),
        task({ id: "b", estimatedMinutes: 60, category: "TAREFA" }),
        task({ id: "c", estimatedMinutes: 60, category: "TAREFA" }),
      ],
      startDate: MONDAY,
      numDays: 5,
    });
    expect(result.assignments).toHaveLength(3);
    expect(result.unscheduled).toHaveLength(0);
    const datesUsed = new Set(result.assignments.map((a) => a.date.toDateString()));
    expect(datesUsed.size).toBe(1);
    expect(datesUsed.has(MONDAY.toDateString())).toBe(true);
  });

  it("distribui tarefas grandes em múltiplos dias respeitando capacidade líquida", () => {
    // Capacidade: 10h bruto - 1h almoço = 9h = 540min por dia útil
    // 4 tarefas de 4h cada (240min) = 960min total
    // Cabem 2 por dia (480min), então precisa de 2 dias
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "a", estimatedMinutes: 240, category: "PRAZO" }),
        task({ id: "b", estimatedMinutes: 240, category: "PRAZO" }),
        task({ id: "c", estimatedMinutes: 240, category: "PRAZO" }),
        task({ id: "d", estimatedMinutes: 240, category: "PRAZO" }),
      ],
      startDate: MONDAY,
      numDays: 5,
    });
    expect(result.assignments).toHaveLength(4);
    const days = new Set(result.assignments.map((a) => a.date.toDateString()));
    expect(days.size).toBeGreaterThanOrEqual(2);
  });

  it("incremental: mantém as tarefas já alocadas e encaixa só as novas", () => {
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "a", estimatedMinutes: 60, dayAssigned: MONDAY, startTime: "08:00" }),
        task({ id: "b", estimatedMinutes: 60 }), // nova, sem dia
      ],
      startDate: MONDAY,
      numDays: 5,
      incremental: true,
    });
    const ids = result.assignments.map((x) => x.taskId);
    expect(ids).toContain("b"); // a nova foi encaixada
    // a existente permanece exatamente onde estava (segmento no mesmo dia/horário)
    const a = result.assignments.find((x) => x.taskId === "a")!;
    expect(a.startTime).toBe("08:00");
    expect(a.date.toDateString()).toBe(MONDAY.toDateString());
    const b = result.assignments.find((x) => x.taskId === "b")!;
    expect(b.startTime).not.toBe("08:00"); // não pega o horário já ocupado por 'a'
  });

  it("reserva de dia inteiro: redistribui as tarefas para os dias seguintes", () => {
    // 3 tarefas que normalmente caberiam todas na segunda.
    const tasks = [
      task({ id: "a", estimatedMinutes: 60 }),
      task({ id: "b", estimatedMinutes: 60 }),
      task({ id: "c", estimatedMinutes: 60 }),
    ];
    const result = scheduleTasks({
      config: baseConfig(),
      tasks,
      startDate: MONDAY,
      numDays: 5,
      dayOverrides: [
        { dateISO: "2026-05-18", available: false, customStart: null, customEnd: null }, // segunda reservada
      ],
    });
    expect(result.assignments).toHaveLength(3);
    // Nenhuma alocação na segunda (dia reservado)
    expect(result.assignments.some((a) => a.date.toDateString() === MONDAY.toDateString())).toBe(false);
    // Segunda fica com capacidade 0 e desabilitada
    const seg = result.diagnostics.find((d) => d.date.toDateString() === MONDAY.toDateString());
    expect(seg?.enabled).toBe(false);
    expect(seg?.capacityMinutes).toBe(0);
  });

  it("fixedDay: mantém a tarefa no seu dia (não antecipa para um dia livre anterior)", () => {
    const wednesday = new Date(2026, 4, 20); // MONDAY (18) + 2 = quarta
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({
          id: "a",
          estimatedMinutes: 60,
          fixedDay: true,
          dayAssigned: wednesday,
          deadline: wednesday,
        }),
      ],
      startDate: MONDAY,
      numDays: 5,
    });
    expect(result.assignments).toHaveLength(1);
    // Apesar de segunda estar livre, fica na quarta (dia ancorado).
    expect(result.assignments[0].date.toDateString()).toBe(wednesday.toDateString());
  });

  it("fixedDay SEM dia (dayAssigned nulo) mas COM prazo ancora no dia do prazo", () => {
    // Regressão (compromissos "manter no dia" sumindo): uma fixedDay cujo
    // dayAssigned se perdeu (ex.: limpar plano antigo) ficava órfã — fora da
    // ancoragem (sem dia) E da fila de flexíveis (filtro !fixedDay). Agora recai
    // no dia do PRAZO (a intenção do "manter no dia"), com segmento — não some.
    const wednesday = new Date(2026, 4, 20);
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "orfa", estimatedMinutes: 60, fixedDay: true, dayAssigned: null, deadline: wednesday }),
      ],
      startDate: MONDAY,
      numDays: 5,
    });
    expect(result.unscheduled).toHaveLength(0);
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].taskId).toBe("orfa");
    // Ancorada exatamente no dia do prazo (não antecipada para um dia livre antes).
    expect(result.assignments[0].date.toDateString()).toBe(wednesday.toDateString());
  });

  it("regra de ouro: fixedDay SEM dia E SEM prazo é distribuída, não some", () => {
    // Sem nenhuma data para ancorar, a fixedDay órfã é tratada como flexível e
    // entra no plano (regra de ouro), em vez de sumir.
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "orfa", estimatedMinutes: 60, fixedDay: true, dayAssigned: null, deadline: null }),
      ],
      startDate: MONDAY,
      numDays: 5,
    });
    expect(result.unscheduled).toHaveLength(0);
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].taskId).toBe("orfa");
  });

  it("today: não distribui tarefas flexíveis em dias já passados", () => {
    // Horizonte começa numa segunda passada; hoje é quarta. Tarefa flexível só
    // pode cair em quarta/quinta/sexta (não em segunda/terça já passadas).
    const wednesday = new Date(2026, 4, 20); // MONDAY (18) + 2
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "flex", estimatedMinutes: 60, category: "TAREFA" })],
      startDate: MONDAY,
      numDays: 5,
      today: wednesday,
    });
    expect(result.assignments).toHaveLength(1);
    const placed = result.assignments[0].date;
    expect(placed.getTime()).toBeGreaterThanOrEqual(wednesday.getTime());
  });

  it("today: tarefa 'manter no dia' permanece num dia passado", () => {
    // fixedDay ancorada numa segunda passada (hoje é quarta) continua na segunda.
    const wednesday = new Date(2026, 4, 20);
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "manter", estimatedMinutes: 60, fixedDay: true, dayAssigned: MONDAY, deadline: MONDAY }),
      ],
      startDate: MONDAY,
      numDays: 5,
      today: wednesday,
    });
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].date.toDateString()).toBe(MONDAY.toDateString());
  });

  it("today: atrasada flexível NÃO volta para o passado — vai para hoje/futuro", () => {
    // Horizonte começa segunda (18); hoje é quarta (20); prazo cai na terça (19),
    // já vencido e no passado. Tarefa flexível (sem fixedDay/fixedSlot) não pode
    // aparecer na terça (passado) — deve ser realocada para hoje (quarta) ou depois.
    const tuesday = new Date(2026, 4, 19);
    const wednesday = new Date(2026, 4, 20);
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "atrasada", estimatedMinutes: 60, deadline: tuesday })],
      startDate: MONDAY,
      numDays: 5,
      today: wednesday,
    });
    expect(result.unscheduled).toHaveLength(0);
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].taskId).toBe("atrasada");
    // Nunca antes de hoje; e não na terça (passada).
    expect(result.assignments[0].date.getTime()).toBeGreaterThanOrEqual(wednesday.getTime());
    expect(result.assignments[0].date.toDateString()).not.toBe(tuesday.toDateString());
  });

  it("today: não atrasada com dia do prazo bloqueado NÃO cai em dia pretérito", () => {
    // Regressão (prazo deslocado / dias pretéritos): hoje é quarta (20); o prazo
    // é HOJE (quarta) mas a categoria está proibida na quarta. As únicas datas
    // <= prazo seriam segunda/terça (passado). A tarefa NÃO pode voltar ao
    // passado — deve ser empurrada para um dia útil de hoje em diante (quinta).
    const wednesday = new Date(2026, 4, 20); // hoje e prazo
    const tuesday = new Date(2026, 4, 19);
    const monday = new Date(2026, 4, 18);
    const config = baseConfig();
    config.weekdayRules[3].forbiddenCategories = ["PRAZO"]; // quarta proíbe PRAZO
    const result = scheduleTasks({
      config,
      tasks: [task({ id: "x", estimatedMinutes: 60, category: "PRAZO", deadline: wednesday })],
      startDate: monday,
      numDays: 5, // seg, ter, qua, qui, sex
      today: wednesday,
    });
    expect(result.assignments).toHaveLength(1);
    const placed = result.assignments[0].date;
    expect(placed.getTime()).toBeGreaterThanOrEqual(wednesday.getTime());
    expect(placed.toDateString()).not.toBe(tuesday.toDateString());
    expect(placed.toDateString()).not.toBe(monday.toDateString());
  });

  it("today: atrasada 'manter no dia' (fixedDay) PODE permanecer no passado", () => {
    // Diferente da flexível: uma tarefa ancorada ao dia (fixedDay) com prazo
    // vencido continua no seu dia, mesmo no passado — é uma exceção desejada.
    const tuesday = new Date(2026, 4, 19);
    const wednesday = new Date(2026, 4, 20);
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "manter", estimatedMinutes: 60, fixedDay: true, dayAssigned: tuesday, deadline: tuesday }),
      ],
      startDate: MONDAY,
      numDays: 5,
      today: wednesday,
    });
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].date.toDateString()).toBe(tuesday.toDateString());
  });

  it("força tarefa atrasada (prazo antes do horizonte) como hora extra no 1º dia útil", () => {
    // Comportamento da fase de sobrecarga: tarefa com prazo já vencido é forçada
    // no primeiro dia viável (como hora extra) para o cronograma refletir o
    // vencimento — em vez de sumir. O usuário então realoca/regulariza.
    const yesterday = new Date(MONDAY);
    yesterday.setDate(yesterday.getDate() - 1);
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "atrasada", estimatedMinutes: 60, deadline: yesterday })],
      startDate: MONDAY,
      numDays: 5,
    });
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].taskId).toBe("atrasada");
    expect(result.assignments[0].date.toDateString()).toBe(MONDAY.toDateString());
    expect(result.unscheduled).toHaveLength(0);
  });

  it("regra de ouro: força a alocação mesmo sem dia viável (categoria proibida no único dia)", () => {
    // Apenas quarta no horizonte e quarta proíbe PRAZO. Antes ficava "sem alocação";
    // agora a regra de ouro força a tarefa no dia (último/único possível), como hora
    // extra — nada fica sem alocação.
    const wednesday = new Date(MONDAY);
    wednesday.setDate(wednesday.getDate() + 2);
    const config = baseConfig();
    config.weekdayRules[3].forbiddenCategories = ["PRAZO"];

    const result = scheduleTasks({
      config,
      tasks: [task({ id: "analise", estimatedMinutes: 60, category: "PRAZO" })],
      startDate: wednesday,
      numDays: 1,
    });
    expect(result.unscheduled).toHaveLength(0);
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].date.toDateString()).toBe(wednesday.toDateString());
  });

  it("regra de ouro: tarefa com prazo no dia proibido é FORÇADA nesse dia (último possível)", () => {
    // Horizonte só com a quarta (que proíbe PRAZO); prazo é a própria quarta.
    // Deve ser forçada na quarta (dia do prazo), não some.
    const wednesday = new Date(2026, 4, 20); // quarta
    const config = baseConfig();
    config.weekdayRules[3].forbiddenCategories = ["PRAZO"];
    const result = scheduleTasks({
      config,
      tasks: [task({ id: "x", estimatedMinutes: 120, category: "PRAZO", deadline: wednesday })],
      startDate: wednesday,
      numDays: 1,
      today: wednesday,
    });
    expect(result.unscheduled).toHaveLength(0);
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].date.toDateString()).toBe(wednesday.toDateString());
  });

  it("reserva de horário (dayBlock) recorta a faixa: tarefa não cai no intervalo bloqueado", () => {
    // Bloqueia 14:00–16:00 na segunda. Tarde fica 13:00–14:00 e 16:00–18:00.
    // Tarefa de 90min não cabe em 13:00–14:00 → vai para 16:00.
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "a", estimatedMinutes: 90, category: "TAREFA" })],
      startDate: MONDAY,
      numDays: 1,
      dayBlocks: [{ dateISO: "2026-05-18", startTime: "14:00", durationMinutes: 120 }],
    });
    expect(result.assignments).toHaveLength(1);
    expect(result.assignments[0].startTime).toBe("16:00");
  });

  it("desloca tarefa de PRAZO quando a quarta proíbe e a quinta está disponível", () => {
    const wednesday = new Date(MONDAY);
    wednesday.setDate(wednesday.getDate() + 2);
    const thursday = new Date(MONDAY);
    thursday.setDate(thursday.getDate() + 3);
    const config = baseConfig();
    config.weekdayRules[3].forbiddenCategories = ["PRAZO"];

    const result = scheduleTasks({
      config,
      tasks: [task({ id: "analise", estimatedMinutes: 60, category: "PRAZO" })],
      startDate: wednesday,
      numDays: 2, // só quarta e quinta
    });
    const analise = result.assignments.find((a) => a.taskId === "analise");
    expect(analise).toBeDefined();
    expect(analise!.date.toDateString()).toBe(thursday.toDateString());
  });

  it("prefere bloco da manhã para categorias de alta energia", () => {
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "a", estimatedMinutes: 60, category: "PRAZO" })],
      startDate: MONDAY,
      numDays: 1,
    });
    expect(result.assignments).toHaveLength(1);
    // Janela da manhã começa às 08:00
    expect(result.assignments[0].startTime).toBe("08:00");
  });

  it("prefere bloco da tarde para TAREFA", () => {
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "a", estimatedMinutes: 60, category: "TAREFA" })],
      startDate: MONDAY,
      numDays: 1,
    });
    expect(result.assignments).toHaveLength(1);
    // Tarde começa após o almoço (13:00)
    expect(result.assignments[0].startTime).toBe("13:00");
  });

  it("fraciona tarefa grande em pedaços (>=60min) ao longo de dias diferentes", () => {
    // 600min num dia de 540 de capacidade: 540 hoje (240+300) + 60 amanhã.
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "grande", estimatedMinutes: 600, category: "TAREFA", deadline: null })],
      startDate: MONDAY,
      numDays: 5,
    });
    const segs = result.assignments.filter((a) => a.taskId === "grande");
    expect(segs.reduce((s, a) => s + a.minutes, 0)).toBe(600); // total preservado
    const days = new Set(segs.map((a) => a.date.toDateString()));
    expect(days.size).toBeGreaterThanOrEqual(2); // espalhada em 2+ dias
    // Nenhum pedaço menor que 60 (a não ser que fosse o resto final — aqui é 60).
    expect(segs.every((a) => a.minutes >= 60)).toBe(true);
    expect(result.unscheduled).toHaveLength(0);
  });

  it("não fraciona quando a tarefa cabe inteira num dia", () => {
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "media", estimatedMinutes: 180, category: "TAREFA" })],
      startDate: MONDAY,
      numDays: 5,
    });
    const segs = result.assignments.filter((a) => a.taskId === "media");
    expect(segs).toHaveLength(1); // 1 segmento só (não fracionou)
    expect(segs[0].minutes).toBe(180);
  });

  it("buffer limita a capacidade normal; o excedente vira hora extra (fracionado)", () => {
    // 9h líquidas - 3h de buffer = 6h = 360min de capacidade normal num dia.
    // Tarefa de 7h (420min) em 1 dia: 360 distribuídos + 60 como hora extra.
    const result = scheduleTasks({
      config: baseConfig({ bufferMinutes: 180 }),
      tasks: [task({ id: "grande", estimatedMinutes: 420, category: "PRAZO" })],
      startDate: MONDAY,
      numDays: 1,
    });
    const segs = result.assignments.filter((a) => a.taskId === "grande");
    const total = segs.reduce((s, a) => s + a.minutes, 0);
    expect(total).toBe(420); // tarefa totalmente alocada (nada perdido)
    expect(result.unscheduled).toHaveLength(0);
    // Há excedente como hora extra (algum segmento começa às/depois das 18:00).
    expect(segs.some((a) => a.startTime >= "18:00")).toBe(true);
  });

  it("preserva tarefa pinada e bloqueia a janela em torno dela", () => {
    const fixed = task({
      id: "pinada",
      estimatedMinutes: 120,
      category: "EVENTO",
      fixedSlot: true,
      dayAssigned: MONDAY,
      startTime: "10:00",
    });
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        fixed,
        // Esta de 3h só cabe entre 08:00–10:00 (2h) e 13:00+ (5h) — vai pra tarde
        task({ id: "outra", estimatedMinutes: 180, category: "PRAZO" }),
      ],
      startDate: MONDAY,
      numDays: 1,
    });
    // A pinada aparece em assignments no seu próprio horário (segmento 10:00, 120min).
    const pinada = result.assignments.find((a) => a.taskId === "pinada");
    expect(pinada).toBeDefined();
    expect(pinada!.startTime).toBe("10:00");
    expect(pinada!.minutes).toBe(120);
    // A outra (segmentos) não pode começar dentro do slot 10:00-12:00.
    const outraSegs = result.assignments.filter((a) => a.taskId === "outra");
    expect(outraSegs.length).toBeGreaterThan(0);
    for (const o of outraSegs) {
      const startHour = parseInt(o.startTime.split(":")[0], 10);
      expect(startHour < 10 || startHour >= 12).toBe(true);
    }
  });

  it("pula dias da semana desabilitados", () => {
    // Domingo (weekday 0) e sábado (6) desabilitados por default
    // Começa numa sexta-feira (weekday 5), próximas opções: sexta, segunda, ...
    const friday = new Date(MONDAY);
    friday.setDate(friday.getDate() - 3); // 2026-05-15 é sexta
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "sex", estimatedMinutes: 540, category: "TAREFA" }),
        task({ id: "sab_ou_seg", estimatedMinutes: 60, category: "TAREFA" }),
      ],
      startDate: friday,
      numDays: 4, // sexta, sábado, domingo, segunda
    });
    const segunda = result.assignments.find((a) => a.taskId === "sab_ou_seg");
    expect(segunda).toBeDefined();
    // Não pode ser sábado nem domingo
    expect(segunda!.date.getDay()).not.toBe(0);
    expect(segunda!.date.getDay()).not.toBe(6);
  });

  it("aplica first-fit-decreasing ordenando tarefas longas primeiro", () => {
    // Capacidade 540min/dia. Tarefas: 300+240 cabem juntas; 200+200+200 também.
    // FFD garante que a de 300 vai primeiro e não é deslocada por menores.
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "p1", estimatedMinutes: 200, category: "TAREFA" }),
        task({ id: "p2", estimatedMinutes: 200, category: "TAREFA" }),
        task({ id: "grande", estimatedMinutes: 300, category: "TAREFA" }),
      ],
      startDate: MONDAY,
      numDays: 1,
    });
    expect(result.assignments.length).toBeGreaterThanOrEqual(2);
    // A grande tem que estar alocada
    expect(result.assignments.find((a) => a.taskId === "grande")).toBeDefined();
  });

  it("incremental: tarefa movida (fixedDay, sem horário) ancora no dia alvo e preserva o resto", () => {
    const TUESDAY = new Date(2026, 4, 19);
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        // já alocada (tem segmentos persistidos) — deve ficar parada
        task({
          id: "a",
          estimatedMinutes: 60,
          dayAssigned: MONDAY,
          startTime: "08:00",
          segments: [{ dateISO: "2026-05-18", startTime: "08:00", minutes: 60 }],
        }),
        // movida para terça: tem dia+fixedDay mas SEM horário/segmentos (foi "solta")
        task({ id: "m", estimatedMinutes: 60, fixedDay: true, dayAssigned: TUESDAY }),
      ],
      startDate: MONDAY,
      numDays: 5,
      incremental: true,
    });
    const a = result.assignments.find((x) => x.taskId === "a")!;
    expect(a.date.toDateString()).toBe(MONDAY.toDateString());
    expect(a.startTime).toBe("08:00");
    const m = result.assignments.find((x) => x.taskId === "m")!;
    expect(m.date.toDateString()).toBe(TUESDAY.toDateString());
  });

  it("não some: fixedSlot sem horário (arrastada) é ancorada ao dia, não descartada", () => {
    // Regressão: um atendimento (EVENTO) com horário cravado é arrastado para
    // outro dia; o horário foi limpo mas fixedSlot ficou true e sem segmentos.
    // O motor deve ancorá-lo ao dia (não deixá-lo sumir).
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "atend", estimatedMinutes: 60, category: "EVENTO", fixedSlot: true, dayAssigned: MONDAY, startTime: null }),
      ],
      startDate: MONDAY,
      numDays: 5,
    });
    const a = result.assignments.find((x) => x.taskId === "atend");
    expect(a).toBeDefined();
    expect(a!.date.toDateString()).toBe(MONDAY.toDateString());
    expect(result.unscheduled.find((u) => u.taskId === "atend")).toBeUndefined();
  });

  it("não some: fixedSlot sem horário é resgatada também no modo incremental", () => {
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [
        task({ id: "ok", estimatedMinutes: 60, dayAssigned: MONDAY, startTime: "08:00", segments: [{ dateISO: "2026-05-18", startTime: "08:00", minutes: 60 }] }),
        task({ id: "atend", estimatedMinutes: 60, category: "EVENTO", fixedSlot: true, dayAssigned: MONDAY, startTime: null }),
      ],
      startDate: MONDAY,
      numDays: 5,
      incremental: true,
    });
    expect(result.assignments.find((x) => x.taskId === "atend")).toBeDefined();
  });

  it("nowMinutes: hoje só distribui a partir do horário atual", () => {
    // Hoje = segunda, agora 10:00 (600min). A janela da manhã vira [10:00,12:00].
    // Um PRAZO (prefere manhã) deve começar às 10:00, não às 08:00.
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "p", estimatedMinutes: 60, category: "PRAZO" })],
      startDate: MONDAY,
      numDays: 5,
      today: MONDAY,
      nowMinutes: 600,
    });
    const a = result.assignments.find((x) => x.taskId === "p")!;
    expect(a.date.toDateString()).toBe(MONDAY.toDateString());
    expect(a.startTime).toBe("10:00");
  });

  it("nowMinutes: sem o corte, a mesma tarefa começaria às 08:00", () => {
    const result = scheduleTasks({
      config: baseConfig(),
      tasks: [task({ id: "p", estimatedMinutes: 60, category: "PRAZO" })],
      startDate: MONDAY,
      numDays: 5,
      today: MONDAY,
    });
    const a = result.assignments.find((x) => x.taskId === "p")!;
    expect(a.startTime).toBe("08:00");
  });
});
