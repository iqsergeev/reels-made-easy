// Стенд вёрстки карточек хуков: без маршрутов и бэкенда.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "../../src") } },
  server: { fs: { allow: [path.resolve(__dirname, "../..")] }, port: 5299, strictPort: true },
});
