"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setTaskStatus } from "@/app/tarefas/actions";
import { cn } from "@/lib/utils";

export function CalendarTaskChip({
  id,
  label,
  colorClass,
  completed,
  from,
  draggable,
}: {
  id: string;
  label: string;
  colorClass?: string;
  completed: boolean;
  from?: string;
  draggable?: boolean;
}) {
  const href = from ? `/tarefas/${id}?from=${encodeURIComponent(from)}` : `/tarefas/${id}`;
  const router = useRouter();
  const [pending, start] = useTransition();

  function toggle() {
    start(async () => {
      await setTaskStatus(id, completed ? "PENDENTE" : "CONCLUIDA");
      router.refresh();
    });
  }

  return (
    <div
      draggable={draggable}
      onDragStart={
        draggable
          ? (e) => {
              e.dataTransfer.setData("text/plain", id);
              e.dataTransfer.effectAllowed = "move";
            }
          : undefined
      }
      className={cn(
        "flex items-center gap-1 truncate rounded bg-muted/50 px-1 py-0.5 text-[10px] leading-tight",
        draggable && "cursor-grab active:cursor-grabbing",
        completed && "opacity-50",
        pending && "opacity-40",
      )}
    >
      <input
        type="checkbox"
        checked={completed}
        onChange={toggle}
        disabled={pending}
        title={completed ? "Marcar como pendente" : "Concluir"}
        className="h-2.5 w-2.5 flex-shrink-0 cursor-pointer"
      />
      <span className={cn("h-1.5 w-1.5 flex-shrink-0 rounded-full", colorClass)} />
      <Link
        href={href}
        title={label}
        className={cn("truncate hover:underline", completed && "line-through")}
      >
        {label}
      </Link>
    </div>
  );
}
