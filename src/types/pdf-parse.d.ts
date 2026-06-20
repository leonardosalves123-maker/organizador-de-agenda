// O código importa o módulo interno `pdf-parse/lib/pdf-parse.js` para evitar
// o bug do index.js do pacote (que tenta ler um arquivo de teste ao carregar).
// O @types/pdf-parse só declara o entrypoint principal, então declaramos o
// caminho interno aqui.
declare module "pdf-parse/lib/pdf-parse.js" {
  function pdfParse(
    data: Buffer | Uint8Array,
  ): Promise<{ text: string; numpages: number; info?: unknown; metadata?: unknown }>;
  export default pdfParse;
}
