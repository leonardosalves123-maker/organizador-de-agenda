// Migração única para multi-tenant: cria o Escritório nº 1 e coloca todos os
// usuários, equipes e espécies existentes (sem org) dentro dele. Idempotente:
// pode rodar várias vezes sem duplicar. Não imprime dados pessoais — só contagens.
//
//   npx tsx prisma/migrate-tenant.ts
import { prisma } from "../src/lib/db";

const ORG_NAME = "Paulino, Simini & Abdo Advogados";

async function main() {
  // Usa a primeira organização existente (se já criada) ou cria a nº 1.
  let org = await prisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
  if (!org) {
    org = await prisma.organization.create({ data: { name: ORG_NAME } });
    console.log(`Organização criada: "${org.name}"`);
  } else {
    console.log(`Organização já existente: "${org.name}"`);
  }

  const users = await prisma.user.updateMany({ where: { orgId: null }, data: { orgId: org.id } });
  const teams = await prisma.team.updateMany({ where: { orgId: null }, data: { orgId: org.id } });
  const types = await prisma.taskType.updateMany({ where: { orgId: null }, data: { orgId: org.id } });

  console.log(
    `Backfill → usuários: ${users.count} | equipes: ${teams.count} | espécies: ${types.count}`,
  );
  console.log("Concluído. Dados preservados; agora todos pertencem ao escritório nº 1.");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error("Falha na migração:", e);
    await prisma.$disconnect();
    process.exit(1);
  });
