import { TaskForm } from "@/components/task-form";
import { createTask } from "@/app/tarefas/actions";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";

export const dynamic = "force-dynamic";

export default async function NovaTarefaPage({
  searchParams,
}: {
  searchParams: { prazo?: string; from?: string };
}) {
  // Permite abrir o formulário já com um prazo (ex.: "+ Adicionar tarefa neste dia" no calendário).
  const prazo = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.prazo ?? "") ? searchParams.prazo! : "";
  const returnTo = /^\/(?!\/)/.test(searchParams.from ?? "") ? searchParams.from! : "/tarefas";
  const user = await getActiveUser();
  const species = await prisma.taskType.findMany({
    where: { active: true, orgId: user.orgId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, estimatedMinutes: true, category: true },
  });
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Tarefas</p>
        <h1 className="text-2xl font-semibold tracking-tight">Nova tarefa</h1>
      </header>
      <TaskForm
        action={createTask}
        values={{ name: "", category: "TAREFA", estimatedMinutes: 60, deadline: prazo, notes: "", fixedDay: false, startTime: null, taskTypeId: null }}
        submitLabel="Criar tarefa"
        species={species}
        returnTo={returnTo}
      />
    </main>
  );
}
