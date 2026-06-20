import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser, isUserAdmin } from "@/lib/user";
import { UsersManager } from "@/components/users-manager";

export const dynamic = "force-dynamic";

export default async function UsuariosPage() {
  const me = await getCurrentUser();
  if (!isUserAdmin(me)) redirect("/tarefas");

  // Isolamento: o admin só vê usuários e equipes do PRÓPRIO escritório.
  const [users, teams] = await Promise.all([
    prisma.user.findMany({
      where: { orgId: me.orgId },
      orderBy: [{ isAdmin: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        isAdmin: true,
        lockUnfinishedMonths: true,
        canViewReports: true,
        teamId: true,
        _count: { select: { tasks: true } },
      },
    }),
    prisma.team.findMany({
      where: { orgId: me.orgId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, _count: { select: { members: true } } },
    }),
  ]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Administração</p>
        <h1 className="text-2xl font-semibold tracking-tight">Usuários</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Crie, remova e redefina senhas da equipe. Como administrador, você também pode abrir a
          agenda de qualquer usuário em &ldquo;Ver agenda&rdquo;.
        </p>
      </header>
      <UsersManager
        users={users.map((u) => ({
          id: u.id,
          name: u.name ?? "",
          email: u.email,
          isAdmin: u.isAdmin,
          lockUnfinishedMonths: u.lockUnfinishedMonths,
          canViewReports: u.canViewReports,
          teamId: u.teamId,
          taskCount: u._count.tasks,
        }))}
        teams={teams.map((t) => ({ id: t.id, name: t.name, memberCount: t._count.members }))}
        meId={me.id}
      />
    </main>
  );
}
