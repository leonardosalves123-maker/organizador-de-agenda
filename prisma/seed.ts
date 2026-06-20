import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Catálogo padrão de espécies (TaskType). Idempotente via upsert por nome.
// O usuário também pode cadastrar/editar manualmente em /especies.
//   - Análises são sempre PRAZO. ANÁLISE INICIAL é a que mais demanda (180 min);
//     complementos/afins = 60 min. isAnalysis=true preserva "agenda de manhã".
//   - Prazos: peças judiciais com tempos padrão.
//   - Consultar/Verificar: tarefa recorrente curta (15 min).
const SPECIES_CATALOG: Array<{
  name: string;
  estimatedMinutes: number;
  category: "TAREFA" | "PRAZO" | "AUDIENCIA" | "EVENTO";
  isAnalysis?: boolean;
  keywords: string;
}> = [
  // Análises (PRAZO, isAnalysis)
  { name: "Análise inicial", estimatedMinutes: 180, category: "PRAZO", isAnalysis: true, keywords: "analise inicial" },
  { name: "Complemento de análise", estimatedMinutes: 60, category: "PRAZO", isAnalysis: true, keywords: "complemento de analise" },
  { name: "Análise complementar", estimatedMinutes: 60, category: "PRAZO", isAnalysis: true, keywords: "analise complementar" },
  { name: "Complemento à análise inicial", estimatedMinutes: 60, category: "PRAZO", isAnalysis: true, keywords: "complemento a analise inicial" },
  // Prazos (peças)
  { name: "Sentença", estimatedMinutes: 90, category: "PRAZO", keywords: "sentenca" },
  { name: "Acórdão", estimatedMinutes: 120, category: "PRAZO", keywords: "acordao" },
  { name: "Manifestação", estimatedMinutes: 60, category: "PRAZO", keywords: "manifestacao" },
  { name: "Réplica", estimatedMinutes: 90, category: "PRAZO", keywords: "replica" },
  { name: "Contrarrazões", estimatedMinutes: 60, category: "PRAZO", keywords: "contrarrazoes" },
  { name: "Proposta de acordo", estimatedMinutes: 60, category: "PRAZO", keywords: "proposta de acordo" },
  { name: "Recurso administrativo", estimatedMinutes: 180, category: "PRAZO", keywords: "recurso administrativo" },
  // Tarefa recorrente curta
  { name: "Consultar/Verificar", estimatedMinutes: 15, category: "TAREFA", keywords: "consultar,verificar" },
];

async function seedSpecies() {
  for (const s of SPECIES_CATALOG) {
    // Nome de espécie não é mais único globalmente (é por escritório). No seed,
    // casamos pelo nome via findFirst (catálogo base sem org definida).
    const existing = await prisma.taskType.findFirst({ where: { name: s.name } });
    await prisma.taskType.upsert({
      where: { id: existing?.id ?? "__none__" },
      update: {
        estimatedMinutes: s.estimatedMinutes,
        category: s.category,
        isAnalysis: s.isAnalysis ?? false,
        keywords: s.keywords,
      },
      create: {
        name: s.name,
        estimatedMinutes: s.estimatedMinutes,
        category: s.category,
        isAnalysis: s.isAnalysis ?? false,
        keywords: s.keywords,
      },
    });
  }
  console.log(`Espécies sincronizadas: ${SPECIES_CATALOG.length}`);
}

async function seedAdminUser() {
  const email = "admin@local";
  const password = "admin123";

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Usuário default já existe: ${email}`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: {
      email,
      name: "Admin",
      passwordHash,
    },
  });

  console.log("");
  console.log("======================================================");
  console.log("  Usuário default criado para testes:");
  console.log(`    E-mail:  ${user.email}`);
  console.log(`    Senha:   ${password}`);
  console.log("  TROQUE A SENHA OU REGISTRE OUTRO USUÁRIO EM /registrar");
  console.log("======================================================");
  console.log("");
}

async function main() {
  await seedSpecies();
  await seedAdminUser();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
