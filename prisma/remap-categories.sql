-- Remap único das categorias antigas para o novo conjunto
-- (TAREFA | PRAZO | AUDIENCIA | EVENTO). Mantém linhas existentes válidas.
-- A classificação definitiva vem da reimportação; este remap só evita valores
-- órfãos no banco. Rodar UMA vez após `prisma db push`.
--   ANALISE, PRAZO  -> PRAZO
--   BLOQUEADO       -> EVENTO
--   URGENTE, ROTINA -> TAREFA

UPDATE "Task"     SET "category" = 'PRAZO'  WHERE "category" IN ('ANALISE', 'PRAZO');
UPDATE "Task"     SET "category" = 'EVENTO' WHERE "category" = 'BLOQUEADO';
UPDATE "Task"     SET "category" = 'TAREFA' WHERE "category" IN ('URGENTE', 'ROTINA');

UPDATE "TaskType" SET "category" = 'PRAZO'  WHERE "category" IN ('ANALISE', 'PRAZO');
UPDATE "TaskType" SET "category" = 'EVENTO' WHERE "category" = 'BLOQUEADO';
UPDATE "TaskType" SET "category" = 'TAREFA' WHERE "category" IN ('URGENTE', 'ROTINA');

-- forbiddenCategories é CSV; troca token a token para não perder regras de dia.
UPDATE "WeekdayRule" SET "forbiddenCategories" =
  replace(replace(replace(replace("forbiddenCategories",
    'ANALISE', 'PRAZO'), 'URGENTE', 'TAREFA'), 'ROTINA', 'TAREFA'), 'BLOQUEADO', 'EVENTO');
