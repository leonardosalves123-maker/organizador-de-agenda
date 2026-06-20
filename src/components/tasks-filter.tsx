import { Filter } from "lucide-react";
import Link from "next/link";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CATEGORIES_ORDER, CATEGORY_META } from "@/lib/categories";

// Formulário GET — sem JS de cliente; cada "Aplicar" recarrega /tarefas com os filtros.
export function TasksFilter({
  por,
  status,
  cat,
  tipo,
  mes,
  de,
  ate,
  species,
}: {
  por: "prazo" | "conclusao";
  status: "ativas" | "concluidas" | "ambas" | "atrasadas";
  cat: string;
  tipo: string;
  mes: string;
  de: string;
  ate: string;
  species: { id: string; name: string }[];
}) {
  return (
    <form action="/tarefas" method="get" className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3 md:grid-cols-3 lg:grid-cols-7">
      <div className="col-span-2 flex items-center gap-1.5 text-sm font-medium text-muted-foreground md:col-span-3 lg:col-span-7">
        <Filter className="h-4 w-4" /> Filtros
      </div>

      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Status</span>
        <Select name="status" defaultValue={status}>
          <option value="ativas">A concluir</option>
          <option value="atrasadas">Atrasadas</option>
          <option value="concluidas">Concluídas</option>
          <option value="ambas">Ambas</option>
        </Select>
      </label>

      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Categoria</span>
        <Select name="cat" defaultValue={cat}>
          <option value="">Todas</option>
          {CATEGORIES_ORDER.map((c) => (
            <option key={c} value={c}>{CATEGORY_META[c].label}</option>
          ))}
        </Select>
      </label>

      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Espécie</span>
        <Select name="tipo" defaultValue={tipo}>
          <option value="">Todas</option>
          {species.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </Select>
      </label>

      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Data por</span>
        <Select name="por" defaultValue={por}>
          <option value="prazo">Prazo</option>
          <option value="conclusao">Conclusão</option>
        </Select>
      </label>

      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Mês</span>
        <Input type="month" name="mes" defaultValue={mes} className="h-9" />
      </label>

      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">De</span>
        <Input type="date" name="de" defaultValue={de} className="h-9" />
      </label>

      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Até</span>
        <Input type="date" name="ate" defaultValue={ate} className="h-9" />
      </label>

      <div className="col-span-2 flex items-end gap-2 md:col-span-3 lg:col-span-7">
        <button type="submit" className={cn(buttonVariants({ size: "sm" }))}>Aplicar filtros</button>
        <Link href="/tarefas" className={cn(buttonVariants({ size: "sm", variant: "ghost" }))}>Limpar</Link>
        <span className="text-xs text-muted-foreground self-center">
          Use o mês <strong>ou</strong> um intervalo (de/até). O intervalo tem prioridade.
        </span>
      </div>
    </form>
  );
}
