import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { getCurrentUser, isSuperAdmin } from "@/lib/user";
import { OrgsManager } from "@/components/orgs-manager";

export const dynamic = "force-dynamic";

// Painel do SUPER-ADMIN (dono do app): visão global de todos os escritórios.
// Área separada — não interfere no uso normal da própria agenda/escritório.
export default async function EscritoriosPage() {
  const me = await getCurrentUser();
  if (!isSuperAdmin(me)) redirect("/tarefas");

  const orgs = await prisma.organization.findMany({
    orderBy: [{ createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      active: true,
      createdAt: true,
      _count: { select: { users: true } },
    },
  });

  const totalUsers = orgs.reduce((s, o) => s + o._count.users, 0);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Super-administração</p>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Building2 className="h-6 w-6 text-primary" /> Escritórios
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Visão global de todos os escritórios cadastrados. Cada escritório é isolado: nenhum vê os
          dados do outro. Você pode <strong>suspender/reativar</strong> o acesso de cada um.
        </p>
        <p className="mt-2 text-sm">
          <span className="font-semibold tabular-nums">{orgs.length}</span> escritório(s) ·{" "}
          <span className="font-semibold tabular-nums">{totalUsers}</span> usuário(s) no total
        </p>
      </header>
      <OrgsManager
        selfOrgId={me.orgId}
        orgs={orgs.map((o) => ({
          id: o.id,
          name: o.name,
          active: o.active,
          userCount: o._count.users,
          createdISO: o.createdAt.toISOString().slice(0, 10),
        }))}
      />
    </main>
  );
}
