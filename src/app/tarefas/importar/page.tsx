import { PdfImport } from "@/components/pdf-import";

export default function ImportarTarefasPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Tarefas</p>
        <h1 className="text-2xl font-semibold tracking-tight">Importar PDF</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Faça upload de um relatório de agenda em PDF. O sistema vai extrair as linhas, sugerir
          categoria e prazo, e deixar você revisar antes de criar as tarefas.
        </p>
      </header>
      <PdfImport />
    </main>
  );
}
