"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth";

export type LoginState = { error?: string } | null;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const from = String(formData.get("from") ?? "/tarefas");
  if (!email || !password) return { error: "Informe e-mail e senha." };

  try {
    await signIn("credentials", {
      email,
      password,
      redirectTo: from && from.startsWith("/") ? from : "/tarefas",
    });
    return null;
  } catch (err) {
    if (err instanceof AuthError) {
      return { error: "E-mail ou senha incorretos." };
    }
    // Redirects do Next são lançados como erros — propaga
    throw err;
  }
}
