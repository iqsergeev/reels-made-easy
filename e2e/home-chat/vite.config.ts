// Отдельная сборка для скриншотов главного чата кабинета: без маршрутов и бэкенда, серверные функции подменены.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  root: __dirname,
  publicDir: path.resolve(__dirname, "../../public"),
  plugins: [
    {
      name: "stub-workshop-draft-request",
      enforce: "pre",
      resolveId(id) {
        if (id.includes("workshop-draft-request.server")) return path.resolve(__dirname, "draft-request-stub.ts");
        return null;
      },
    },
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: [
      { find: /^@tanstack\/react-start(\/server)?$/, replacement: path.resolve(__dirname, "react-start-stub.ts") },
      { find: /^@\/lib\/author-unpack\.functions$/, replacement: path.resolve(__dirname, "unpack-mock.ts") },
      { find: /^@\/lib\/cabinet-help\.functions$/, replacement: path.resolve(__dirname, "help-mock.ts") },
      { find: /^@\/lib\/onboarding-chat\.functions$/, replacement: path.resolve(__dirname, "history-mock.ts") },
      { find: "@", replacement: path.resolve(__dirname, "../../src") },
    ],
  },
  server: { fs: { allow: [path.resolve(__dirname, "../..")] } },
});
