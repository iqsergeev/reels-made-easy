/**
 * Адреса воркера для «Нарезки видео» (/api/public/worker/cuts-*), тот же RENDER_WORKER_TOKEN.
 * cuts-claim    - берёт задачу и сразу отдаёт одноразовые ссылки на загрузку клипов 1..5.
 * cuts-complete - клипы загружены: сайт пишет подписи (ИИ) и переводит задачу в ready.
 * cuts-fail     - не получилось (YouTube не отдал ролик, слишком длинный и т. п.).
 * Подписанные ссылки не логируем.
 */
import { z } from "zod";
import { authorizedWorker } from "./reach-worker.server";
import { CUT_CLIPS_MAX, CUT_CLIP_MAX_SEC, cutClipPath, fallbackCutCaption } from "./video-cuts";

export type CutsWorkerAction = "cuts-claim" | "cuts-complete" | "cuts-fail";

export type CutJobRow = {
  id: string;
  user_id: string;
  source_url: string;
  video_id: string | null;
  status: string;
  attempts: number;
};

export type CutCaptionInput = {
  title: string;
  description: string;
  clips: { sequence: number; transcript: string }[];
};
export type CutCaptionResult = {
  captions: Map<number, string>;
  usage: Record<string, number> | null;
  model: string | null;
};

export interface CutsWorkerStore {
  claim(): Promise<CutJobRow | null>;
  job(id: string): Promise<CutJobRow | null>;
  upload(path: string): Promise<string>;
  /** Какие из путей уже лежат в бакете. */
  existing(paths: string[]): Promise<Set<string>>;
  complete(
    job: CutJobRow,
    input: CompleteCutsInput,
    captions: Map<number, string>,
    extraStats: Record<string, unknown>,
  ): Promise<boolean>;
  fail(id: string, error: string, code: string): Promise<boolean>;
}

export const FAIL_CODES = [
  "download_blocked",
  "unavailable",
  "too_long",
  "too_short",
  "render",
  "other",
] as const;

export const completeCutsInput = z.object({
  job_id: z.string().uuid(),
  title: z.string().max(300).optional().default(""),
  description: z.string().max(5000).optional().default(""),
  duration_sec: z.number().min(0).max(100000).optional(),
  clips: z
    .array(
      z.object({
        sequence: z.number().int().min(1).max(CUT_CLIPS_MAX),
        start_sec: z.number().min(0).max(100000),
        end_sec: z.number().min(0).max(100000),
        transcript: z.string().max(4000).optional().default(""),
      }),
    )
    .min(1)
    .max(CUT_CLIPS_MAX),
  stats: z
    .record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()]))
    .optional()
    .default({}),
});
export type CompleteCutsInput = z.infer<typeof completeCutsInput>;

const failInput = z.object({
  job_id: z.string().uuid(),
  error: z.string().max(20000).optional().default(""),
  code: z.enum(FAIL_CODES).optional().default("other"),
});

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Клипы задачи должны идти подряд с 1, без повторов и длиной до 30 с (с запасом на округление). */
export function validClips(clips: CompleteCutsInput["clips"]): boolean {
  const seqs = clips.map((c) => c.sequence).sort((a, b) => a - b);
  if (seqs.some((s, i) => s !== i + 1)) return false;
  return clips.every(
    (c) => c.end_sec > c.start_sec && c.end_sec - c.start_sec <= CUT_CLIP_MAX_SEC + 2,
  );
}

export async function handleCutsWorker(
  request: Request,
  action: CutsWorkerAction,
  deps: {
    token?: string | undefined;
    store: () => Promise<CutsWorkerStore>;
    captions?: (input: CutCaptionInput) => Promise<CutCaptionResult>;
    log?: (message: string) => void;
  },
): Promise<Response> {
  if (!authorizedWorker(request, deps.token)) return json({ error: "Unauthorized" }, 401);
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const log = deps.log ?? console.error;
  try {
    if (action === "cuts-claim") {
      const store = await deps.store();
      const job = await store.claim();
      if (!job) return json({ job: null });
      try {
        const uploads = await Promise.all(
          Array.from({ length: CUT_CLIPS_MAX }, async (_, i) => {
            const object_path = cutClipPath(job.user_id, job.id, i + 1);
            return { sequence: i + 1, object_path, upload_url: await store.upload(object_path) };
          }),
        );
        return json({
          job: {
            id: job.id,
            user_id: job.user_id,
            source_url: job.source_url,
            video_id: job.video_id,
            attempt: job.attempts,
          },
          uploads,
        });
      } catch {
        await store.fail(job.id, "Could not prepare uploads", "other");
        throw new Error("Could not prepare uploads");
      }
    }

    if (Number(request.headers.get("Content-Length")) > 500_000)
      return json({ error: "Body too large" }, 413);
    const body = await request.text();
    if (new TextEncoder().encode(body).length > 500_000)
      return json({ error: "Body too large" }, 413);
    let raw: unknown;
    try {
      raw = JSON.parse(body);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }

    if (action === "cuts-fail") {
      const parsed = failInput.safeParse(raw);
      if (!parsed.success) return json({ error: "Invalid payload" }, 400);
      const store = await deps.store();
      const job = await store.job(parsed.data.job_id);
      if (!job) return json({ error: "Job not found" }, 404);
      if (job.status !== "processing") return json({ error: "Job is not processing" }, 409);
      const text = parsed.data.error.trim().slice(0, 2000) || "Cut failed";
      if (!(await store.fail(job.id, text, parsed.data.code)))
        return json({ error: "Job is not processing" }, 409);
      return json({ ok: true });
    }

    const parsed = completeCutsInput.safeParse(raw);
    if (!parsed.success) return json({ error: "Invalid payload" }, 400);
    if (!validClips(parsed.data.clips)) return json({ error: "Invalid clips" }, 400);
    const store = await deps.store();
    const job = await store.job(parsed.data.job_id);
    if (!job) return json({ error: "Job not found" }, 404);
    if (job.status !== "processing") return json({ error: "Job is not processing" }, 409);
    const paths = parsed.data.clips.map((c) => cutClipPath(job.user_id, job.id, c.sequence));
    const existing = await store.existing(paths);
    if (paths.some((p) => !existing.has(p))) return json({ error: "Clip is not uploaded" }, 400);

    const captions = new Map<number, string>();
    let llm: Record<string, unknown> = { ok: false };
    if (deps.captions) {
      try {
        const res = await deps.captions({
          title: parsed.data.title,
          description: parsed.data.description,
          clips: parsed.data.clips.map((c) => ({ sequence: c.sequence, transcript: c.transcript })),
        });
        res.captions.forEach((v, k) => captions.set(k, v));
        llm = { ok: true, model: res.model, ...(res.usage ?? {}) };
      } catch (error) {
        log(
          `Cut captions failed: ${error instanceof Error ? error.message.slice(0, 200) : "unknown"}`,
        );
      }
    }
    for (const c of parsed.data.clips) {
      if (!captions.get(c.sequence))
        captions.set(c.sequence, fallbackCutCaption(parsed.data.title, c.sequence));
    }
    if (!(await store.complete(job, parsed.data, captions, { llm })))
      return json({ error: "Job is not processing" }, 409);
    // Нарезка готова: пуш и дубль в Telegram - один раз на задачу, в фоне.
    try {
      const { notifyVideoReadyInBackground } = await import("./video-ready-notify.server");
      notifyVideoReadyInBackground(job.user_id, "cuts:" + job.id);
    } catch {
      log("Cuts worker: ready notify failed");
    }
    return json({ ok: true, clips: parsed.data.clips.length });
  } catch {
    log("Cuts worker operation failed");
    return json({ error: "Worker operation failed" }, 500);
  }
}
