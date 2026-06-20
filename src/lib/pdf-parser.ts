import type { TaskCategory, TaskStatus } from "@/lib/types";

export type ParsedTask = {
  name: string;
  category: TaskCategory;
  estimatedMinutes: number;
  deadline: string | null; // YYYY-MM-DD
  notes: string | null;
  source: string;
  // Campos extras (Astrea)
  client: string | null;
  fixedStart: string | null; // "HH:MM" se for compromisso com horário
  fixedEnd: string | null; // "HH:MM"
  fullDay: boolean; // feriado / bloqueio de dia inteiro
  // Situação do ato lida do PDF (coluna de status do Astrea):
  status: TaskStatus; // PENDENTE | EM_ANDAMENTO | AGUARDANDO | CONCLUIDA
  statusLabel: string | null; // rótulo legível p/ a tela (ex.: "Concluído", "Cancelado")
  cancelled: boolean; // ato cancelado no Astrea (tratado como concluído por padrão)
  completedAtISO: string | null; // data de cumprimento (YYYY-MM-DD), quando concluído
};

// Mapeia o texto bruto do status do Astrea para a situação interna. Vocabulário
// do Astrea: "Concluído"(+prioridade colada, ex.: "ConcluídoBaixa"), "Em andamento",
// "Cancelado", "Aguardando", "Pendente". Decisão do escritório: atos CANCELADOS
// entram como concluídos (ficam registrados, fora do plano).
function detectStatus(raw: string): {
  status: TaskStatus;
  cancelled: boolean;
  label: string | null;
} {
  const p = raw.toLowerCase();
  if (/cancelad/.test(p)) return { status: "CONCLUIDA", cancelled: true, label: "Cancelado" };
  if (/conclu[íi]d|cumprid|realizad|finalizad|efetuad/.test(p))
    return { status: "CONCLUIDA", cancelled: false, label: "Concluído" };
  if (/andamento/.test(p)) return { status: "EM_ANDAMENTO", cancelled: false, label: "Em andamento" };
  if (/aguardando/.test(p)) return { status: "AGUARDANDO", cancelled: false, label: "Aguardando" };
  if (/pendente/.test(p)) return { status: "PENDENTE", cancelled: false, label: "Pendente" };
  return { status: "PENDENTE", cancelled: false, label: null };
}

// ---------------------------------------------------------------------------
// Categorização por palavra-chave (vocabulário jurídico BR). Específico primeiro.
// ---------------------------------------------------------------------------
// ORDEM IMPORTA — mais específico primeiro. AUDIENCIA antes de PRAZO porque
// audiências/perícias têm vocabulário próprio. "consultar/verificar/acompanhar"
// NÃO entram em PRAZO: são TAREFA (15 min, via fallback + DURATION_RULES).
const CATEGORY_RULES: Array<{ category: TaskCategory; pattern: RegExp }> = [
  {
    category: "AUDIENCIA",
    pattern: /\b(audi[êe]ncia|sustenta[çc][ãa]o|per[íi]cia|despacho presencial)\b/i,
  },
  {
    category: "PRAZO",
    pattern:
      /\b(an[áa]lise|analisar|parecer|estudo|minuta|peti[çc][ãa]o|elabora[rç]|redigir|reda[çc][ãa]o|avalia[rç]|revisar|revis[ãa]o|projeç|hist[óo]rico|prazo|intima[çc][ãa]o|cita[çc][ãa]o|recurso|vencimento|vence em|publica[çc][ãa]o|tr[âa]nsito em julgado|embarg[ao]s?|contestar|impugnar|manifest[ae]|peticionar|protocol|r[ée]plica|contrarraz[õo]es|proposta de acordo|senten[çc]a|ac[óo]rd[ãa]o)\b/i,
  },
  {
    category: "EVENTO",
    pattern: /\b(reuni[ãa]o|atendimento)\b/i,
  },
];

function suggestCategory(text: string): TaskCategory {
  for (const rule of CATEGORY_RULES) if (rule.pattern.test(text)) return rule.category;
  return "TAREFA";
}

const DEFAULT_ESTIMATES: Record<TaskCategory, number> = {
  TAREFA: 30,
  PRAZO: 90,
  AUDIENCIA: 60,
  EVENTO: 60,
};

// Durações-padrão por tipo de tarefa (palavra-chave → minutos).
// ORDEM IMPORTA: o primeiro padrão que casar vence (mais específico primeiro).
const DURATION_RULES: Array<{ pattern: RegExp; minutes: number }> = [
  // "Tirar lista..." e "verificar recurso administrativo" → 30 min (alta prioridade)
  { pattern: /tirar lista/i, minutes: 30 },
  { pattern: /verificar\s+recursos?\s+administrativos?/i, minutes: 30 },
  // Sentença/acórdão divididos em duas verificações → 1h cada
  { pattern: /verificar se [ée] caso de (embargos|recurso)/i, minutes: 60 },
  // Preparação para sustentação oral / audiência → 2h
  { pattern: /preparar[\s\S]{0,30}(sustenta[çc][ãa]o|audi[êe]ncia)/i, minutes: 120 },
  // Peças jurídicas (tags)
  { pattern: /\bsenten[çc]a\b/i, minutes: 120 },
  { pattern: /\bac[óo]rd[ãa]os?\b/i, minutes: 120 },
  { pattern: /\br[ée]plicas?\b/i, minutes: 120 },
  { pattern: /recursos?\s+administrativos?/i, minutes: 120 },
  { pattern: /\bmanifesta[çc][ãa]o\b/i, minutes: 60 },
  { pattern: /contrarraz[õo]es/i, minutes: 60 },
  { pattern: /proposta de acordo/i, minutes: 60 },
  // Sustentação oral (evento) → 2h
  { pattern: /sustenta[çc][ãa]o oral/i, minutes: 120 },
  // Audiência (evento) → 1h
  { pattern: /audi[êe]ncia/i, minutes: 60 },
  // Ciência → 10min
  { pattern: /\bci[êe]ncia\b/i, minutes: 10 },
  // Consultar / verificar / acompanhar → 15min
  { pattern: /\b(consultar|verificar|acompanhar)\b/i, minutes: 15 },
];

function keywordEstimate(text: string): number | null {
  for (const r of DURATION_RULES) if (r.pattern.test(text)) return r.minutes;
  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const WEEKDAY = /^(SEG|TER|QUA|QUI|SEX|S[ÁA]B|DOM)$/;
const CONNECTORS = new Set(["da", "de", "do", "dos", "das", "e"]);

const INVISIBLE = /[​ ﻿­  ⁠]/g;
const isDate = (l: string) => /^\d{1,2}\/\d{1,2}\/\d{4}\s*-?$/.test(l);
const isTime = (l: string) => /^\d{1,2}:\d{2}$/.test(l);
const toISO = (l: string): string | null => {
  const m = l.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(iso + "T00:00:00");
  return Number.isNaN(d.getTime()) ? null : iso;
};

const JUNK = [
  /^DATA\/HORA/i, /^https?:\/\//i, /astrea\.net\.br/i, /^\d+\s*\/\s*\d{1,3}\s*$/,
  /^Per[íi]odo:/i, /^Lista de compromissos/i, /^PAULINO/i, /^paulinoabdo/i,
  /^Contato:/i, /^ESCRIT[ÓO]RIO/i, /^SETOR DE/i, /^NOTIFICA[ÇC][ÃA]O DE/i,
  /^\d{2}\/\d{2}\/\d{4},\s*\d{1,2}:\d{2}/i, /^RECEBIDA$/i, /^PREV -/i,
  // Cabeçalhos/rodapés genéricos (PDFs não-Astrea)
  /^p[áa]gina\b/i, /^relat[óo]rio\b/i, /^astrea\b/i, /^projuris\b/i,
  /^={3,}$/, /^-{3,}$/, /^data de emiss[ãa]o/i, /^total de tarefas/i,
];
const isJunk = (l: string) => !l || !/[A-Za-zÀ-ÿ0-9]/.test(l) || JUNK.some((re) => re.test(l));

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w, idx) => {
      if (!w) return w;
      if (idx > 0 && CONNECTORS.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ")
    .trim();
}
function smartCase(s: string): string {
  if (!/[a-zà-ÿ]/.test(s)) return titleCase(s); // tudo MAIÚSCULO -> Title Case
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function cleanClient(cl: string): string {
  cl = cl.replace(/\(.*?\)/g, " ").split(/\s+-\s+|,|\bCPF\b|\bCNPJ\b|\bR\$\b/i)[0];
  cl = cl.replace(/\d.*$/, "").replace(/\s+/g, " ").trim();
  return titleCase(cl.split(/\s+/).slice(0, 6).join(" "));
}

function diffMinutes(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const d = eh * 60 + em - (sh * 60 + sm);
  return d > 0 ? d : 60;
}

// ---------------------------------------------------------------------------
// Parse de um bloco (1 compromisso = 1 tarefa)
// ---------------------------------------------------------------------------
function parseBlock(lines: string[]): ParsedTask | null {
  let i = 1; // [0] = dia da semana
  let deadline: string | null = null;
  if (lines[i] && isDate(lines[i])) {
    deadline = toISO(lines[i]);
    i++;
  }
  let fixedStart: string | null = null;
  let fixedEnd: string | null = null;
  if (lines[i] === "-") {
    i++;
  } else if (lines[i] && /^\d{1,2}:\d{2}\s*-?$/.test(lines[i])) {
    fixedStart = lines[i].match(/\d{1,2}:\d{2}/)![0];
    i++;
    if (lines[i] && isTime(lines[i])) {
      fixedEnd = lines[i];
      i++;
    }
  }

  let body = lines.slice(i).filter((l) => !isJunk(l));

  // --- Cauda do bloco (Astrea): [responsável] [status(+prioridade)] [data criação]
  //     [data conclusão?] [horas]. Itens "Em andamento" trazem 1 timestamp (criação);
  //     itens "Concluído" trazem 2 (criação + conclusão). Extraímos as datas e o
  //     status em vez de só descartá-los.
  // O Astrea às vezes coloca data e hora numa ÚNICA linha ("26/05/2026 - 13:59")
  // e às vezes separadas em duas ("26/05/2026 -" / "13:59"). Tratamos os dois.
  const isDateTime = (l: string) => /^\d{1,2}\/\d{1,2}\/\d{4}\s*-\s*\d{1,2}:\d{2}$/.test(l);
  const tailDates: string[] = []; // ISO na ordem original: [criação, (conclusão)]
  let guard = 0;
  while (body.length && guard++ < 6) {
    const last = body[body.length - 1];
    if (isDateTime(last)) {
      const iso = toISO(last);
      if (iso) tailDates.unshift(iso);
      body.pop();
      continue;
    }
    if (isTime(last)) {
      body.pop();
      if (body.length && isDate(body[body.length - 1])) {
        const iso = toISO(body[body.length - 1]);
        if (iso) tailDates.unshift(iso);
        body.pop();
      }
      continue;
    }
    if (isDate(last)) {
      const iso = toISO(last);
      if (iso) tailDates.unshift(iso);
      body.pop();
      continue;
    }
    break;
  }

  // Status + prioridade no fim do bloco. Podem vir colados ("ConcluídoBaixa") ou
  // separados ("Em" / "andamento" / "Baixa"). Removemos do corpo e guardamos o texto.
  const isStatusOrPriority = (l: string) =>
    /^(conclu[íi]d[oa]|cancelad[oa]|pendente|aguardando|recebid[ao]|distribu[íi]d[oa]|arquivad[oa]|realizad[oa]|finalizad[oa]|cumprid[oa])(baixa|alta|normal|m[ée]dia|alt[íi]ssima|urgente)?$/i.test(l) ||
    /^(em|andamento|baixa|alta|normal|m[ée]dia|alt[íi]ssima|urgente|n[ãa]o|iniciad[oa])$/i.test(l);
  const statusLines: string[] = [];
  let g2 = 0;
  while (body.length && g2++ < 4 && isStatusOrPriority(body[body.length - 1])) {
    statusLines.unshift(body.pop() as string);
  }
  const { status, cancelled, label: statusLabel } = detectStatus(statusLines.join(" "));
  // Data de cumprimento = último timestamp do bloco quando concluído/cancelado.
  const completedAtISO =
    (status === "CONCLUIDA" || cancelled) && tailDates.length
      ? tailDates[tailDates.length - 1]
      : null;

  const nameLike = (l: string) =>
    /^[A-ZÀ-Ýa-zà-ÿ][A-Za-zÀ-ÿ'.\s]+$/.test(l) &&
    !/\bx\b/.test(l) &&
    !/[A-ZÀ-Ý]{4,}/.test(l) &&
    l.split(/\s+/).length <= 4;
  for (let k = 0; k < 3; k++) {
    if (body.length && nameLike(body[body.length - 1])) body.pop();
    else break;
  }

  const joined = body.join(" ").replace(/\s+/g, " ").trim();
  if (!joined) return null;

  const isCapsWord = (w: string) => /^[A-ZÀ-Ÿ][A-ZÀ-Ÿ.'\-&]*$/.test(w) && w.replace(/[^A-ZÀ-Ÿ]/g, "").length >= 2;
  const isConn = (w: string) => CONNECTORS.has(w.toLowerCase());

  let action = "";
  let client = "";
  const xMatch = joined.search(/\sx\s/i);
  if (xMatch >= 0) {
    const before = joined.slice(0, xMatch).trim();
    const words = before.split(/\s+/);
    let k = words.length;
    while (k > 0 && (isCapsWord(words[k - 1]) || (isConn(words[k - 1]) && k > 1 && isCapsWord(words[k - 2])))) k--;
    let clientWords = words.slice(k);
    while (clientWords.length && isConn(clientWords[0])) clientWords.shift();
    let actionPart = words.slice(0, k).join(" ").trim();
    let clientStr = clientWords.join(" ");
    if (!actionPart) {
      actionPart = (body[0] || "").trim();
      clientStr = before.toUpperCase().startsWith(actionPart.toUpperCase())
        ? before.slice(actionPart.length)
        : before;
    }
    action = actionPart.replace(/^["“]/, "").replace(/\(\d{1,2}\/\d{1,2}\/\d{2,4}\)/g, "").trim();
    client = cleanClient(clientStr);
  } else {
    action = joined.replace(/^["“]/, "").trim();
  }

  const actDisp = smartCase(action);
  // Preserva o nome COMPLETO da tarefa (ação + cliente). Teto de 500 só por
  // segurança, alinhado ao limite do schema em bulkCreateTasks.
  let name = client ? `${actDisp} — ${client}` : actDisp;
  name = name.slice(0, 500);

  // Categoria / feriado / horário fixo.
  // Audiência vence (vocabulário próprio); itens com horário marcado ou de dia
  // inteiro que não sejam audiência são EVENTO (atendimento/compromisso).
  const fullDay = /\bferiado\b/i.test(joined);
  const suggested = suggestCategory(joined);
  let category: TaskCategory;
  // Sinais fortes (audiência ou prazo/análise) vencem o horário fixo. Só itens
  // sem categoria clara (TAREFA) com horário/feriado caem em EVENTO (atendimento).
  if (suggested === "AUDIENCIA" || suggested === "PRAZO") category = suggested;
  else if (fullDay || fixedStart) category = "EVENTO";
  else category = suggested;

  // Duração: regra por palavra-chave (tipo de tarefa) tem prioridade.
  // Casamos contra a AÇÃO (não o texto todo) para não pegar palavras das
  // observações (ex.: um "verificar" dentro de uma nota). Inclui o cliente
  // como reforço, mas a ação tem peso. Fallback: horário fixo / categoria.
  const kwMinutes = keywordEstimate(action) ?? keywordEstimate(name);
  let estimatedMinutes =
    kwMinutes ??
    (fixedStart && fixedEnd ? diffMinutes(fixedStart, fixedEnd) : DEFAULT_ESTIMATES[category]);

  const notesParts: string[] = [];
  if (fixedStart) notesParts.push(`Horário: ${fixedStart}${fixedEnd ? `–${fixedEnd}` : ""}`);
  notesParts.push(joined);
  const notes = notesParts.join(" | ").slice(0, 2000);

  return {
    name,
    category,
    estimatedMinutes,
    deadline,
    notes,
    source: joined.slice(0, 500),
    client: client || null,
    fixedStart,
    fixedEnd,
    fullDay,
    status,
    statusLabel,
    cancelled,
    completedAtISO,
  };
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------
export function parseAgendaText(text: string): ParsedTask[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim());

  // Formato Astrea: blocos delimitados por dia da semana (SEG/TER/...).
  const starts: number[] = [];
  for (let i = 0; i < lines.length; i++) if (WEEKDAY.test(lines[i])) starts.push(i);

  if (starts.length >= 3) {
    const tasks: ParsedTask[] = [];
    for (let s = 0; s < starts.length; s++) {
      const block = lines.slice(starts[s], starts[s + 1] ?? lines.length).filter((x) => x !== "");
      const t = parseBlock(block);
      if (t) tasks.push(t);
    }
    return tasks;
  }

  // Fallback (PDF não-Astrea): cada linha não-trivial vira uma tarefa.
  const seen = new Set<string>();
  const out: ParsedTask[] = [];
  for (const line of lines) {
    if (line.length < 8 || isJunk(line) || seen.has(line)) continue;
    seen.add(line);
    const category = suggestCategory(line);
    out.push({
      name: line.slice(0, 500),
      category,
      estimatedMinutes: keywordEstimate(line) ?? DEFAULT_ESTIMATES[category],
      deadline: toISO(line),
      notes: null,
      source: line,
      client: null,
      fixedStart: null,
      fixedEnd: null,
      fullDay: false,
      status: "PENDENTE",
      statusLabel: null,
      cancelled: false,
      completedAtISO: null,
    });
  }
  return out;
}
