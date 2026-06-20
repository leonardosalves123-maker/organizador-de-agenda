import { defineConfig } from "vitest/config";
import path from "node:path";

// Alias explícito para "@/..." (evita o plugin vite-tsconfig-paths, que é
// ESM-only e não carrega sob o runner CJS do Node atual).
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
