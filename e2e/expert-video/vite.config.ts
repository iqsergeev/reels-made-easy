import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

const stub = path.resolve(__dirname, "stubs.ts");

export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: "@/lib/content.functions", replacement: stub },
      { find: "@/lib/credits.functions", replacement: stub },
      { find: "@/lib/expert-video.functions", replacement: stub },
      { find: "@/lib/chat-attachments", replacement: stub },
      { find: "@/integrations/supabase/client", replacement: stub },
      { find: "@", replacement: path.resolve(__dirname, "../../src") },
    ],
  },
  server: { fs: { allow: [path.resolve(__dirname, "../..")] } },
});
