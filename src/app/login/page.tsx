import Link from "next/link";
import { LoginForm } from "@/components/login-form";

export const dynamic = "force-dynamic";

export default function LoginPage({ searchParams }: { searchParams: { from?: string } }) {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-md flex-col justify-center px-4 py-10">
      <header className="mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Organizador de Agenda</h1>
        <p className="mt-1 text-sm text-muted-foreground">Entre para acessar suas tarefas e plano.</p>
      </header>
      <LoginForm from={searchParams.from} />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        É um novo escritório?{" "}
        <Link href="/registrar" className="font-medium text-primary hover:underline">
          Criar conta do escritório
        </Link>
      </p>
    </main>
  );
}
