"use client";

import { Children, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

// Mostra apenas os primeiros itens (a partir de `initialStart`) e um botão para
// "ver mais / ver menos" — evita telas muito longas com dezenas de cards de dia.
// Recebe os itens já renderizados como children e os reagrupa no `gridClassName`.
export function ShowMore({
  children,
  gridClassName,
  initialStart = 0,
  initialCount,
  expandLabel,
  collapseLabel = "Ver menos",
}: {
  children: React.ReactNode;
  gridClassName?: string;
  initialStart?: number;
  initialCount: number;
  expandLabel?: string;
  collapseLabel?: string;
}) {
  const items = Children.toArray(children);
  const [expanded, setExpanded] = useState(false);

  const start = Math.max(0, Math.min(initialStart, Math.max(0, items.length - initialCount)));
  const collapsed = items.slice(start, start + initialCount);
  const hidden = items.length - collapsed.length;
  const visible = expanded ? items : collapsed;

  return (
    <>
      <div className={gridClassName}>{visible}</div>
      {hidden > 0 && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" /> {collapseLabel}
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" /> {expandLabel ?? `Ver mais (${hidden})`}
              </>
            )}
          </button>
        </div>
      )}
    </>
  );
}
