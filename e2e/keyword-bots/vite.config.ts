// Отдельная сборка только для e2e-проверки вёрстки раздела «Кодовые слова»: без маршрутов, бэкенда и Zernio.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      {
        find: "@/lib/keyword-bots.functions",
        replacement: path.resolve(__dirname, "functions-stub.ts"),
      },
      { find: "@", replacement: path.resolve(__dirname, "../../src") },
    ],
  },
  server: { fs: { allow: [path.resolve(__dirname, "../..")] } },
});
