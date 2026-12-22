// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { requireBrowserSupabaseConfig } from "./ops/web-dry-run/browser-supabase";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Unique per build: shared by the client bundle and the /api/public/app-release response.
const gitSha = (() => {
  try { return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; }
})();
const BUILD_ID = [process.env["XREELS_BUILD_ID"] || gitSha || "build", Date.now().toString(36)].join("-").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64);

// The shared config keeps injecting only VITE_* values into browser code.
// Server routes also need their unprefixed environment values in development.
const serverEnvPlugin = (): Plugin => ({
  name: "load-server-env",
  enforce: "pre",
  config(_config, { command, mode }) {
    const serverEnv = loadEnv(mode, process.cwd(), "");
    if (command === "build") requireBrowserSupabaseConfig(serverEnv);
    Object.assign(process.env, serverEnv);
  },
});

export default defineConfig({
  vite: {
    plugins: [serverEnvPlugin()],
    define: { __XREELS_BUILD_ID__: JSON.stringify(BUILD_ID) },
    resolve: {
      alias: [
        {
          find: "entities/lib/decode.js",
          replacement: path.resolve(__dirname, "node_modules/entities/lib/decode.js"),
        },
        {
          find: "entities/lib/encode.js",
          replacement: path.resolve(__dirname, "node_modules/entities/lib/encode.js"),
        },
        { find: /^entities$/, replacement: path.resolve(__dirname, "node_modules/entities") },
      ],
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
