// Проверяем настоящие сетку, редактор и суфлёр. Другие редакторы и сеть не нужны.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

const project = path.resolve(__dirname, "../..");
export default defineConfig({
  root: __dirname,
  publicDir: path.join(project, "public"),
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "teleprompter-fixture",
      enforce: "pre",
      resolveId(id, importer) {
        if (
          importer?.endsWith("/ProductionStart.tsx") &&
          /^\.\/(?:ContentGenerationPanel|ImageStudio|CarouselEditor|VideoStudio)$/.test(id)
        )
          return "\0virtual:editors";
        if (id === "@/lib/content.functions") return "\0virtual:content";
        if (id === "@/integrations/supabase/client") return "\0virtual:auth";
      },
      load(id) {
        if (id === "\0virtual:editors")
          return "export const ContentGenerationPanel=()=>null,ImageStudio=()=>null,CarouselEditor=()=>null,VideoStudio=()=>null;";
        if (id === "\0virtual:content")
          return "export const listGeneratedContent=async()=>({ok:true,items:[]});";
        if (id === "\0virtual:auth") return "export const supabase={auth:{onAuthStateChange(){}}};";
      },
    },
  ],
  resolve: {
    alias: [
      {
        find: /^@tanstack\/react-start(\/server)?$/,
        replacement: path.join(project, "e2e/home-chat/react-start-stub.ts"),
      },
      { find: "@", replacement: path.join(project, "src") },
    ],
  },
  optimizeDeps: { noDiscovery: true, include: ["react", "react-dom/client"] },
  server: { fs: { allow: [project] } },
});
