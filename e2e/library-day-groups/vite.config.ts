// Стенд только для проверки вёрстки «Библиотеки»: без маршрутов и бэкенда.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

const src = path.resolve(__dirname, "../../src");
const startStub = path.resolve(__dirname, "start-stub.ts");

export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: "@tanstack/react-start/server", replacement: startStub },
      { find: "@tanstack/react-start-server", replacement: startStub },
      { find: "@tanstack/start-server-core", replacement: startStub },
      { find: "@tanstack/react-start", replacement: startStub },
      { find: "@", replacement: src },
    ],
  },
  optimizeDeps: {
    exclude: [
      "@tanstack/react-start",
      "@tanstack/react-start-server",
      "@tanstack/start-server-core",
    ],
  },
  server: { fs: { allow: [path.resolve(__dirname, "../..")] } },
  preview: { fs: { allow: [path.resolve(__dirname, "../..")] } },
});
