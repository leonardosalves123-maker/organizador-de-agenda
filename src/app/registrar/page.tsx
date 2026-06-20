import Link from "next/link";
import { RegisterForm } from "@/components/register-form";

export const dynamic = "force-dynamic";

export default function RegistrarPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-md flex-col justify-center px-4 py-10">
      <header className="mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Criar conta do escritório</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cadastre seu escritório e comece a organizar a agenda da sua equipe. Você será o
          administrador e poderá adicionar os colaboradores depois.
        </p>
      </header>
      <RegisterForm />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Já tem conta?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Entrar
        </Link>
      </p>
    </main>
  );
}
