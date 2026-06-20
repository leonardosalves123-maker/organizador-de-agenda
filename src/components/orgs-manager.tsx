"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Pencil, Power, PowerOff, Users, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { setOrgActive, renameOrg, deleteOrg } from "@/app/escritorios/actions";

type OrgRow = {
  id: string;
  name: string;
  active: boolean;
  userCount: number;
  createdISO: string;
};

function fmtBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function OrgsManager({ orgs, selfOrgId }: { orgs: OrgRow[]; selfOrgId: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  // Trava de confirmação: para excluir, o super-admin precisa DIGITAR o nome exato
  // do escritório. Ação destrutiva e irreversível (apaga usuários, tarefas, tudo).
  function del(o: OrgRow) {
    const typed = window.prompt(
      `EXCLUIR DEFINITIVAMENTE o escritório "${o.name}"?\n\n` +
        `Isso apaga TODOS os ${o.userCount} usuário(s) e todas as tarefas/dados dele. ` +
        `Esta ação NÃO pode ser desfeita.\n\n` +
        `Para confirmar, digite exatamente o nome do escritório:`,
    );
    if (typed == null) return; // cancelou
    if (typed.trim() !== o.name.trim()) {
      window.alert("O nome digitado não confere. Exclusão cancelada.");
      return;
    }
    start(async () => {
      const res = await deleteOrg(o.id, typed.trim());
      if (!res.ok) window.alert(res.message ?? "Não foi possível excluir.");
      router.refresh();
    });
  }

  function toggle(o: OrgRow) {
    const verb = o.active ? "SUSPENDER" : "REATIVAR";
    if (!confirm(`${verb} o acesso do escritório "${o.name}"? ${o.active ? "Os usuários dele não conseguirão logar." : ""}`)) return;
    start(async () => {
      await setOrgActive(o.id, !o.active);
      router.refresh();
    });
  }
  function saveName(id: string) {
    const name = editName.trim();
    if (name.length < 2) return;
    start(async () => {
      await renameOrg(id, name);
      setEditingId(null);
      router.refresh();
    });
  }

  if (orgs.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhum escritório cadastrado ainda.</p>;
  }

  return (
    <div className="space-y-2">
      {orgs.map((o) => (
        <div
          key={o.id}
          className={cn(
            "flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3",
            o.active ? "border-border" : "border-cat-urgente/40 bg-cat-urgente/5",
          )}
        >
          <Building2 className={cn("h-5 w-5 flex-shrink-0", o.active ? "text-primary" : "text-cat-urgente")} />
          <div className="min-w-0 flex-1">
            {editingId === o.id ? (
              <div className="flex items-center gap-2">
                <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-8 max-w-xs" autoFocus />
                <Button type="button" size="sm" onClick={() => saveName(o.id)} disabled={pending}>Salvar</Button>
                <button type="button" onClick={() => setEditingId(null)} className="text-xs text-muted-foreground hover:underline">cancelar</button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{o.name}</span>
                {!o.active && (
                  <span className="rounded bg-cat-urgente/15 px-1.5 py-0.5 text-[10px] font-medium text-cat-urgente">suspenso</span>
                )}
                <button
                  type="button"
                  onClick={() => { setEditingId(o.id); setEditName(o.name); }}
                  title="Renomear"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
              <Users className="h-3 w-3" /> {o.userCount} usuário(s) · criado em {fmtBR(o.createdISO)}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={o.active ? "ghost" : "outline"}
            onClick={() => toggle(o)}
            disabled={pending}
            className={o.active ? "text-cat-urgente hover:bg-cat-urgente/10" : "text-cat-rotina"}
          >
            {o.active ? <PowerOff className="mr-1.5 h-3.5 w-3.5" /> : <Power className="mr-1.5 h-3.5 w-3.5" />}
            {o.active ? "Suspender" : "Reativar"}
          </Button>
          {/* Excluir — indisponível para o próprio escritório (evita auto-exclusão). */}
          {o.id !== selfOrgId ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => del(o)}
              disabled={pending}
              title="Excluir escritório (definitivo)"
              className="text-cat-urgente hover:bg-cat-urgente/10"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Excluir
            </Button>
          ) : (
            <span className="text-[10px] text-muted-foreground" title="Você não pode excluir o seu próprio escritório">
              (seu escritório)
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
