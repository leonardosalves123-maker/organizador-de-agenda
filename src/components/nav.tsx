import Link from "next/link";
import { Calendar, ListChecks, Settings, LogOut, Eye, RotateCcw } from "lucide-react";
import { auth, signOut } from "@/lib/auth";
import { getImpersonation, isSuperAdmin } from "@/lib/user";
import { clearActingAs } from "@/app/usuarios/actions";
import { NavLinks } from "./nav-links";

export async function Nav() {
  const session = await auth();
  if (!session?.user) return null;

  const imp = await getImpersonation();

  async function handleSignOut() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <nav className="border-b border-border bg-background">
      <div className="mx-auto flex max-w-6xl items-center gap-1 px-4 py-2">
        <Link href="/tarefas" className="mr-4 font-semibold tracking-tight">
          Organizador
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">jurídico</span>
        </Link>
        <NavLinks isAdmin={imp.isAdmin} isSuperAdmin={isSuperAdmin(imp.real)} />
        <div className="ml-auto flex items-center gap-3 text-sm">
          <span className="hidden text-muted-foreground sm:inline">
            {imp.real.name ?? imp.real.email}
          </span>
          <form action={handleSignOut}>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Sair"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </form>
        </div>
      </div>

      {imp.isImpersonating && (
        <div className="border-t border-cat-prazo/30 bg-cat-prazo/10">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <Eye className="h-3.5 w-3.5" />
              Você está vendo a agenda de{" "}
              <strong>{imp.active.name ?? imp.active.email}</strong>
            </span>
            <form action={clearActingAs}>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 font-medium hover:bg-muted"
              >
                <RotateCcw className="h-3 w-3" /> Voltar para a minha agenda
              </button>
            </form>
          </div>
        </div>
      )}
    </nav>
  );
}

export const NAV_ICONS = { ListChecks, Calendar, Settings };
