import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        border: "hsl(220 13% 91%)",
        background: "hsl(0 0% 100%)",
        foreground: "hsl(220 13% 18%)",
        muted: "hsl(220 13% 96%)",
        "muted-foreground": "hsl(220 9% 46%)",
        primary: "hsl(221 83% 53%)",
        "primary-foreground": "hsl(0 0% 100%)",
        // Categorias de tarefas: Tarefas, Prazos, Audiências, Eventos
        "cat-tarefa": "hsl(160 70% 40%)",
        "cat-prazo": "hsl(25 95% 53%)",
        "cat-audiencia": "hsl(262 80% 55%)",
        "cat-evento": "hsl(220 10% 50%)",
        // Paleta semântica de UI (erro/sucesso/neutro) — usada fora das categorias
        // (botões destrutivos, alertas de sobrecarga, estados). Mantida estável.
        "cat-urgente": "hsl(0 84% 60%)",
        "cat-rotina": "hsl(160 70% 40%)",
        "cat-bloqueado": "hsl(220 10% 50%)",
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
