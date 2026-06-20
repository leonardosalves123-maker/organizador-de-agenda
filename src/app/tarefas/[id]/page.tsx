import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getActiveUser } from "@/lib/user";
import { TaskForm } from "@/components/task-form";
import { DeleteTaskButton } from "@/components/delete-task-button";
import { updateTask } from "@/app/tarefas/actions";

export default async function EditarTarefaPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { from?: string };
}) {
  const user = await getActiveUser();
  // Para onde voltar ao salvar/cancelar/excluir (ex.: veio do calendário).
  const returnTo = /^\/(?!\/)/.test(searchParams.from ?? "") ? searchParams.from! : "/tarefas";
  const task = await prisma.task.findFirst({
    where: { id: params.id, userId: user.id },
  });
  if (!task) notFound();

  const activeSpecies = await prisma.taskType.findMany({
    where: { active: true, orgId: user.orgId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, estimatedMinutes: true, category: true },
  });
  // Inclui a espécie atual da tarefa mesmo se estiver inativa (para não sumir do select).
  let species = activeSpecies;
  if (task.taskTypeId && !activeSpecies.some((s) => s.id === task.taskTypeId)) {
    const current = await prisma.taskType.findUnique({
      where: { id: task.taskTypeId },
      select: { id: true, name: true, estimatedMinutes: true, category: true },
    });
    if (current) species = [current, ...activeSpecies];
  }

  // .bind() é necessário para Next serializar a action passada para Client Component
  const action = updateTask.bind(null, task.id);

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Tarefas</p>
          <h1 className="text-2xl font-semibold tracking-tight">Editar tarefa</h1>
        </div>
        <DeleteTaskButton id={task.id} name={task.name} returnTo={returnTo} />
      </header>
      <TaskForm
        action={action}
        values={{
          name: task.name,
          category: task.category,
          estimatedMinutes: task.estimatedMinutes,
          deadline: task.deadline ? task.deadline.toISOString().slice(0, 10) : "",
          notes: task.notes ?? "",
          fixedDay: task.fixedDay,
          startTime: task.startTime,
          taskTypeId: task.taskTypeId,
        }}
        submitLabel="Salvar alterações"
        showRecurrence={false}
        species={species}
        returnTo={returnTo}
      />
    </main>
  );
}
