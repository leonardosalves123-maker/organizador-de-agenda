"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteTask } from "@/app/tarefas/actions";

export function DeleteTaskButton({ id, name, returnTo = "/tarefas" }: { id: string; name: string; returnTo?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function handleDelete() {
    if (
      !confirm(
        `Excluir a tarefa "${name}"? Esta ação não pode ser desfeita e remove a tarefa também do calendário e do plano.`,
      )
    )
      return;
    start(async () => {
      await deleteTask(id);
      router.push(returnTo);
      router.refresh();
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleDelete}
      disabled={pending}
      className="text-cat-urgente hover:bg-cat-urgente/10"
    >
      <Trash2 className="mr-2 h-4 w-4" />
      {pending ? "Excluindo..." : "Excluir tarefa"}
    </Button>
  );
}
