-- Backfill único: marca a data de conclusão das tarefas já concluídas
-- (aproximada pelo updatedAt) para que apareçam no dashboard de produtividade.
UPDATE "Task"
SET "completedAt" = "updatedAt"
WHERE "status" = 'CONCLUIDA' AND "completedAt" IS NULL;
