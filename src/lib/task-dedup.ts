// ---------------------------------------------------------------------------
// Deduplicação de tarefas na importação (processo + ação = nome).
// Objetivo: errar MENOS em duplicatas. Tolera variações comuns entre exports:
//   - acentuação e maiúsculas
//   - datas entre parênteses no fim do nome ("(12/03/2026)")
//   - reticências de truncamento ("…") de versões antigas
//   - nome antigo truncado vs. nome completo novo (casa por prefixo)
// ---------------------------------------------------------------------------

// Comprimento mínimo para aceitar match por prefixo. Evita que nomes curtos
// genéricos ("Ciência", "Despacho") colidam por engano.
const MIN_PREFIX = 18;

export function normNameForDedup(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // remove acentos
    .replace(/…/g, " ") // reticências de truncamento
    .replace(/\(\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s*\)/g, " ") // datas entre parênteses
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Verifica se duas chaves normalizadas correspondem ao mesmo ato:
// iguais, ou uma é prefixo da outra (com guarda de comprimento mínimo).
function keysMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter.length >= MIN_PREFIX && longer.startsWith(shorter);
}

// Verifica se `key` (nome normalizado) corresponde a algo já existente.
export function matchesExisting(key: string, existingKeys: Iterable<string>): boolean {
  if (!key) return false;
  for (const e of existingKeys) if (keysMatch(key, e)) return true;
  return false;
}

// Como matchesExisting, mas retorna o id do primeiro registro que casa
// (ou null). Usado na reimportação para permitir sobrepor a tarefa existente.
export function findExistingId(
  key: string,
  existing: Iterable<{ id: string; key: string }>,
): string | null {
  if (!key) return null;
  for (const e of existing) if (keysMatch(key, e.key)) return e.id;
  return null;
}
