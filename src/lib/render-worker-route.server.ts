import { handleRenderWorker, type WorkerAction } from "@/lib/render-worker.server";

export function workerRequest(request: Request, action: WorkerAction) {
  return handleRenderWorker(request, action, {
    token: process.env["RENDER_WORKER_TOKEN"],
    store: async () => {
      const { createWorkerStore } = await import("@/lib/render-worker-store.server");
      return createWorkerStore();
    },
    hooks: async (niche, lang, count) => {
      const { generateNicheHooks } = await import("@/lib/niche-hooks.server");
      return generateNicheHooks(niche, lang, count);
    },
  });
}