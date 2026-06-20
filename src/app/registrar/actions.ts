"use server";

import { z } from "zod";
import bcrypt from "bcryptjs";
import { AuthError } from "next-auth";
import { prisma } from "@/lib/db";
import { signIn } from "@/lib/auth";

const schema = z.object({
  name: z.string().min(2, "Nome muito curto").max(100),
  orgName: z.string().min(2, "Nome do escritório muito curto").max(120),
  email: z.string().email("E-mail inválido"),
  password: z.string().min(6, "Senha deve ter no mínimo 6 caracteres").max(72),
});

export type RegisterState = { error?: string } | null;

// Auto-cadastro aberto: cria um NOVO escritório (organização) e o primeiro usuário
// como ADMIN dele. Cada escritório é isolado dos demais. Colegas são adicionados
// depois pelo admin, dentro de "Usuários".
export async function registerAction(
  _prev: RegisterState,
  formData: FormData,
): Promise<RegisterState> {
  const parsed = schema.safeParse({
    name: formData.get("name"),
    orgName: String(formData.get("orgName") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) return { error: "Já existe uma conta com esse e-mail." };

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  // Cria o escritório e o primeiro usuário (admin dele) numa transação.
  await prisma.organization.create({
    data: {
      name: parsed.data.orgName,
      users: {
        create: {
          name: parsed.data.name,
          email: parsed.data.email,
          passwordHash,
          isAdmin: true,
        },
      },
    },
  });

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: "/configuracoes",
    });
    return null;
  } catch (err) {
    if (err instanceof AuthError) {
      return { error: "Conta criada, mas falha no login automático. Tente entrar manualmente." };
    }
    throw err;
  }
}
