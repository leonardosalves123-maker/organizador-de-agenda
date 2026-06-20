"use client";

import { useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { UserPlus, Trash2, KeyRound, Eye, ShieldCheck, ShieldOff, AlertCircle, Check, Lock, LockOpen, Users2, Pencil, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  adminCreateUser,
  adminDeleteUser,
  adminResetPassword,
  adminToggleAdmin,
  adminSetMonthLock,
  adminSetMonthLockAll,
  adminSetReportAccess,
  adminCreateTeam,
  adminRenameTeam,
  adminDeleteTeam,
  adminSetUserTeam,
  setActingAs,
  type AdminFormState,
} from "@/app/usuarios/actions";

type TeamRow = { id: string; name: string; memberCount: number };

type UserRow = {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  lockUnfinishedMonths: boolean;
  canViewReports: boolean;
  teamId: string | null;
  taskCount: number;
};

export function UsersManager({
  users,
  teams,
  meId,
}: {
  users: UserRow[];
  teams: TeamRow[];
  meId: string;
}) {
  const [state, formAction] = useFormState<AdminFormState, FormData>(adminCreateUser, null);
  const router = useRouter();
  const [batchPending, startBatch] = useTransition();
  const lockedCount = users.filter((u) => u.lockUnfinishedMonths).length;

  function applyLockAll(locked: boolean) {
    const verb = locked ? "ATIVAR" : "DESATIVAR";
    if (!confirm(`${verb} a trava de fechamento de mês para TODOS os ${users.length} usuário(s)?`)) return;
    startBatch(async () => {
      await adminSetMonthLockAll(locked);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Criar usuário */}
      <div className="rounded-lg border border-border bg-background p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <UserPlus className="h-4 w-4" /> Adicionar usuário
        </h2>
        <form action={formAction} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="name">Nome</Label>
              <Input id="name" name="name" required minLength={2} placeholder="Ex: Arthur" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="email">E-mail</Label>
              <Input id="email" name="email" type="email" required placeholder="arthur@escritorio.com" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="password">Senha inicial</Label>
              <Input id="password" name="password" type="text" required minLength={6} placeholder="mín. 6 caracteres" />
            </div>
            <div className="flex items-end">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" name="isAdmin" className="h-4 w-4" />
                Administrador
              </label>
            </div>
          </div>
          {state && (
            <div
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm",
                state.ok
                  ? "border border-cat-rotina/30 bg-cat-rotina/10 text-cat-rotina"
                  : "border border-cat-urgente/30 bg-cat-urgente/10 text-cat-urgente",
              )}
            >
              {state.ok ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
              {state.message}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            A senha inicial é definida por você e compartilhada com a pessoa (ela pode trocar depois).
          </p>
          <CreateButton />
        </form>
      </div>

      {/* Trava de fechamento de mês — controle em lote */}
      <div className="rounded-lg border border-border bg-muted/30 p-4">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <Lock className="h-4 w-4" /> Trava de fechamento de mês
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Quando ativa para um usuário, ele não pode avançar (criar tarefas ou gerar plano em mês
          novo) enquanto houver um mês anterior em aberto com tarefas pendentes. Ative por usuário
          abaixo ou em lote. Atualmente <strong>{lockedCount}</strong> de {users.length} com trava.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => applyLockAll(true)} disabled={batchPending}>
            <Lock className="mr-1.5 h-3.5 w-3.5" /> Ativar para todos
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => applyLockAll(false)} disabled={batchPending}>
            <LockOpen className="mr-1.5 h-3.5 w-3.5" /> Desativar para todos
          </Button>
        </div>
      </div>

      {/* Equipes */}
      <TeamsSection teams={teams} />

      {/* Lista de usuários */}
      <div className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Equipe ({users.length})
        </h2>
        {users.map((u) => (
          <UserCard key={u.id} user={u} teams={teams} isSelf={u.id === meId} />
        ))}
      </div>
    </div>
  );
}

function TeamsSection({ teams }: { teams: TeamRow[] }) {
  const [state, formAction] = useFormState<AdminFormState, FormData>(adminCreateTeam, null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  function rename(id: string) {
    const name = editName.trim();
    if (name.length < 2) return;
    start(async () => {
      await adminRenameTeam(id, name);
      setEditingId(null);
      router.refresh();
    });
  }
  function remove(t: TeamRow) {
    if (!confirm(`Excluir a equipe "${t.name}"? Os ${t.memberCount} membro(s) ficam sem equipe (as tarefas e dados são mantidos).`)) return;
    start(async () => {
      await adminDeleteTeam(t.id);
      router.refresh();
    });
  }

  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <Users2 className="h-4 w-4" /> Equipes
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Agrupe colaboradores em equipes para comparar a produtividade entre os membros de uma mesma
        equipe no <strong>Dashboard</strong>. Atribua cada pessoa a uma equipe na lista abaixo.
      </p>
      <form
        action={(fd) => {
          formAction(fd);
          router.refresh();
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <div className="space-y-1">
          <Label htmlFor="teamName" className="text-xs">Nova equipe</Label>
          <Input id="teamName" name="teamName" required minLength={2} maxLength={60} placeholder="Ex: Cível" className="h-8 w-[200px]" />
        </div>
        <CreateTeamButton />
      </form>
      {state && (
        <div
          className={cn(
            "mt-2 flex items-center gap-2 rounded-md px-3 py-2 text-sm",
            state.ok
              ? "border border-cat-rotina/30 bg-cat-rotina/10 text-cat-rotina"
              : "border border-cat-urgente/30 bg-cat-urgente/10 text-cat-urgente",
          )}
        >
          {state.ok ? <Check className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {state.message}
        </div>
      )}
      {teams.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {teams.map((t) => (
            <li key={t.id} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/30 px-2 py-1 text-xs">
              {editingId === t.id ? (
                <>
                  <Input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-6 w-[140px] text-xs"
                    autoFocus
                  />
                  <button type="button" onClick={() => rename(t.id)} disabled={pending} className="text-cat-rotina hover:underline">salvar</button>
                  <button type="button" onClick={() => setEditingId(null)} className="text-muted-foreground hover:underline">cancelar</button>
                </>
              ) : (
                <>
                  <span className="font-medium">{t.name}</span>
                  <span className="text-muted-foreground">· {t.memberCount}</span>
                  <button
                    type="button"
                    onClick={() => { setEditingId(t.id); setEditName(t.name); }}
                    disabled={pending}
                    title="Renomear"
                    className="ml-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(t)}
                    disabled={pending}
                    title="Excluir equipe"
                    className="text-muted-foreground hover:text-cat-urgente"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CreateTeamButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" variant="outline" disabled={pending}>
      <Users2 className="mr-1.5 h-3.5 w-3.5" />
      {pending ? "Criando..." : "Criar equipe"}
    </Button>
  );
}

function CreateButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" disabled={pending}>
      <UserPlus className="mr-1.5 h-3.5 w-3.5" />
      {pending ? "Criando..." : "Criar usuário"}
    </Button>
  );
}

function UserCard({ user, teams, isSelf }: { user: UserRow; teams: TeamRow[]; isSelf: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [showReset, setShowReset] = useState(false);

  function changeTeam(teamId: string) {
    start(async () => {
      await adminSetUserTeam(user.id, teamId || null);
      router.refresh();
    });
  }

  function viewAgenda() {
    start(async () => {
      await setActingAs(user.id);
      router.push("/tarefas");
    });
  }
  function toggleAdmin() {
    start(async () => {
      await adminToggleAdmin(user.id, !user.isAdmin);
      router.refresh();
    });
  }
  function toggleLock() {
    start(async () => {
      await adminSetMonthLock(user.id, !user.lockUnfinishedMonths);
      router.refresh();
    });
  }
  function toggleReports() {
    start(async () => {
      await adminSetReportAccess(user.id, !user.canViewReports);
      router.refresh();
    });
  }
  function remove() {
    if (!confirm(`Excluir o usuário "${user.name || user.email}" e toda a agenda dele? Isso não pode ser desfeito.`)) return;
    start(async () => {
      await adminDeleteUser(user.id);
      router.refresh();
    });
  }

  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{user.name || "(sem nome)"}</span>
            {user.isAdmin && (
              <span className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                <ShieldCheck className="h-3 w-3" /> admin
              </span>
            )}
            {isSelf && <span className="text-[10px] text-muted-foreground">(você)</span>}
            {user.lockUnfinishedMonths && (
              <span className="inline-flex items-center gap-1 rounded bg-cat-audiencia/15 px-1.5 py-0.5 text-[10px] font-medium text-cat-audiencia">
                <Lock className="h-3 w-3" /> trava mês
              </span>
            )}
            {user.canViewReports && !user.isAdmin && (
              <span className="inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                <BarChart3 className="h-3 w-3" /> relatórios
              </span>
            )}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {user.email} · {user.taskCount} tarefa(s)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1 text-xs text-muted-foreground" title="Equipe do colaborador">
            <Users2 className="h-3.5 w-3.5" />
            <Select
              value={user.teamId ?? ""}
              onChange={(e) => changeTeam(e.target.value)}
              disabled={pending}
              className="h-8 w-[130px]"
              aria-label="Equipe"
            >
              <option value="">Sem equipe</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
          </label>
          <Button type="button" size="sm" variant="outline" onClick={viewAgenda} disabled={pending}>
            <Eye className="mr-1 h-3.5 w-3.5" /> Ver agenda
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setShowReset((v) => !v)} disabled={pending}>
            <KeyRound className="mr-1 h-3.5 w-3.5" /> Senha
          </Button>
          {!isSelf && (
            <Button type="button" size="sm" variant="ghost" onClick={toggleAdmin} disabled={pending}>
              {user.isAdmin ? <ShieldOff className="mr-1 h-3.5 w-3.5" /> : <ShieldCheck className="mr-1 h-3.5 w-3.5" />}
              {user.isAdmin ? "Remover admin" : "Tornar admin"}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={toggleLock}
            disabled={pending}
            title={user.lockUnfinishedMonths ? "Desativar trava de fechamento" : "Ativar trava de fechamento"}
          >
            {user.lockUnfinishedMonths ? <LockOpen className="mr-1 h-3.5 w-3.5" /> : <Lock className="mr-1 h-3.5 w-3.5" />}
            {user.lockUnfinishedMonths ? "Destravar mês" : "Travar mês"}
          </Button>
          {/* Admin já vê relatórios; o toggle vale para colaboradores comuns. */}
          {!user.isAdmin && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={toggleReports}
              disabled={pending}
              title={user.canViewReports ? "Remover acesso aos relatórios comparativos" : "Permitir ver os relatórios comparativos de produção do setor"}
              className={user.canViewReports ? "text-primary" : ""}
            >
              <BarChart3 className="mr-1 h-3.5 w-3.5" />
              {user.canViewReports ? "Tirar relatórios" : "Dar relatórios"}
            </Button>
          )}
          {!isSelf && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={remove}
              disabled={pending}
              className="text-cat-urgente hover:bg-cat-urgente/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      {showReset && (
        <form
          action={async (fd) => {
            await adminResetPassword(user.id, fd);
            setShowReset(false);
            router.refresh();
          }}
          className="mt-3 flex items-end gap-2 border-t border-border pt-3"
        >
          <div className="space-y-1">
            <Label htmlFor={`pw-${user.id}`} className="text-xs">Nova senha</Label>
            <Input id={`pw-${user.id}`} name="password" type="text" required minLength={6} className="h-8 w-[200px]" placeholder="mín. 6 caracteres" />
          </div>
          <Button type="submit" size="sm">Salvar senha</Button>
        </form>
      )}
    </div>
  );
}
