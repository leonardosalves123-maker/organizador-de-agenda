import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser, isUserAdmin } from "@/lib/user";
import { TaskTypesManager } from "@/components/task-types-manager";

export const dynamic = "force-dynamic";

export default async function EspeciesPage() {
  const me = await getCurrentUser();
  if (!isUserAdmin(me)) redirect("/tarefas");

  const types = await prisma.taskType.findMany({
    where: { orgId: me.orgId },
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      estimatedMinutes: true,
      category: true,
      isAnalysis: true,
      keywords: true,
      active: true,
      _count: { select: { tasks: true } },
    },
  });

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Administração</p>
        <h1 className="text-2xl font-semibold tracking-tight">Espécies de tarefa</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cadastre os tipos de atividade do escritório com o tempo estimado padrão. Isso preenche
          automaticamente a duração ao criar/importar tarefas e alimenta as métricas por atividade no
          dashboard.
        </p>
      </header>
      <TaskTypesManager
        species={types.map((t) => ({
          id: t.id,
          name: t.name,
          estimatedMinutes: t.estimatedMinutes,
          category: t.category,
          isAnalysis: t.isAnalysis,
          keywords: t.keywords,
          active: t.active,
          taskCount: t._count.tasks,
        }))}
      />
    </main>
  );
}
