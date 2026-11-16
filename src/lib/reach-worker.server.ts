import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export type ReachWorkerAction = "reach-claim-analysis" | "reach-complete-analysis";

const uuid = z.string().uuid().transform((id) => id.toLowerCase());
const optText = z.string().max(700).nullable().optional();
const optNum = z.number().finite().nullable().optional();

export const reachTextLayerInput = z.object({
  content: z.string().trim().min(1).max(2000),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().gt(0).max(1).nullable().optional(),
  height: z.number().gt(0).max(1).nullable().optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  font_size: z.number().int().min(8).max(400).nullable().optional(),
  font_weight: z.enum(["regular", "bold"]).nullable().optional(),
  font_color: z.string().min(1).max(32).nullable().optional(),
  stroke_color: z.string().min(1).max(32).nullable().optional(),
  stroke_width: z.number().min(0).max(40).nullable().optional(),
  box_color: z.string().min(1).max(32).nullable().optional(),
  box_alpha: z.number().min(0).max(1).nullable().optional(),
  start_sec: z.number().min(0).optional(),
  end_sec: z.number().min(0).nullable().optional(),
  z_index: z.number().int().optional(),
  region: z.enum(["hook", "tail"]).optional(),
}).strict();

export const completeReachAnalysisInput = z.object({
  template_id: uuid,
  status: z.enum(["ready", "needs_review", "failed"]),
  cut_point_sec: optNum,
  cut_frame: z.number().int().min(0).nullable().optional(),
  duration_sec: optNum,
  fps: optNum,
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  hook_type: z.enum(["person", "other", "unknown"]).nullable().optional(),
  hook_duration_sec: optNum,
  source_path: optText,
  tail_path: optText,
  audio_path: optText,
  preview_path: optText,
  error: z.string().max(2000).nullable().optional(),
  text_layers: z.array(reachTextLayerInput).max(40).optional(),
  // Какой кусок ролика заменяет подложка: начало или середина (0019).
  insert_position: z.enum(["start", "middle"]).nullable().optional(),
  insert_start_sec: z.number().finite().min(0).nullable().optional(),
  insert_end_sec: z.number().finite().gt(0).nullable().optional(),
  head_path: optText,
}).strict().superRefine((value, ctx) => {
  if (value.insert_position !== "middle") return;
  const start = value.insert_start_sec;
  const end = value.insert_end_sec;
  if (start == null || end == null || !(start > 0) || !(end > start)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Middle segment needs 0 < start < end" });
  }
  if (!value.head_path) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Middle segment needs head_path" });
  }
});

export type CompleteReachAnalysisInput = z.infer<typeof completeReachAnalysisInput>;
export type ReachTextLayerInput = z.infer<typeof reachTextLayerInput>;

export type ReachTemplateRow = {
  id: string;
  source_key: string;
  origin: string;
  owner_user_id: string | null;
  status: string;
  source_path: string | null;
  tail_path: string | null;
  audio_path: string | null;
  preview_path: string | null;
  manual_layers: unknown;
  hook_type: string | null;
  cut_point_sec: number | string | null;
  cut_frame: number | null;
  duration_sec: number | string | null;
  fps: number | string | null;
  width: number | null;
  height: number | null;
  hook_duration_sec: number | string | null;
  /** 0019: до миграции колонок нет — считаем «начало». */
  insert_position?: string | null;
  insert_start_sec?: number | string | null;
  insert_end_sec?: number | string | null;
  head_path?: string | null;
};

export type ReachLayerRow = ReachTextLayerInput & { id?: string };

export interface ReachWorkerStore {
  claimAnalysis(): Promise<ReachTemplateRow | null>;
  failAnalysis(id: string, error: string): Promise<boolean>;
  template(id: string): Promise<ReachTemplateRow | null>;
  layers(id: string): Promise<ReachLayerRow[]>;
  download(path: string, seconds: number): Promise<string>;
  upload(path: string): Promise<string>;
  completeAnalysis(input: CompleteReachAnalysisInput): Promise<boolean>;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export function authorizedWorker(request: Request, token: string | undefined): boolean {
  const supplied = /^Bearer ([^\s]+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
  const matches = timingSafeEqual(createHash("sha256").update(supplied).digest(), createHash("sha256").update(token ?? "").digest());
  return Boolean(matches && supplied && token);
}

/** Путь в бакете reach-templates: library/<id>/... или <user_id>/<id>/... */
export function reachPathAllowed(template: ReachTemplateRow, path: string | null | undefined): boolean {
  if (!path) return true;
  const prefix = template.owner_user_id ? `${template.owner_user_id}/${template.id}/` : `library/${template.id}/`;
  return path.startsWith(prefix) && !path.includes("..") && path.length <= 700;
}

export function reachObjectPaths(template: ReachTemplateRow) {
  const folder = template.owner_user_id ? `${template.owner_user_id}/${template.id}` : `library/${template.id}`;
  return {
    head: `${folder}/head.mp4`,
    tail: `${folder}/tail.mp4`,
    audio: `${folder}/audio.m4a`,
    preview: `${folder}/preview.png`,
  };
}

export async function handleReachWorker(
  request: Request,
  action: ReachWorkerAction,
  deps: {
    token?: string | undefined;
    store: () => Promise<ReachWorkerStore>;
    log?: ((message: string) => void) | undefined;
  },
): Promise<Response> {
  if (!authorizedWorker(request, deps.token)) return json({ error: "Unauthorized" }, 401);
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    if (action === "reach-claim-analysis") {
      const store = await deps.store();
      const template = await store.claimAnalysis();
      if (!template) return json({ template: null });
      if (!template.source_path || !reachPathAllowed(template, template.source_path)) {
        await store.failAnalysis(template.id, "Invalid source path");
        return json({ error: "Invalid source path" }, 400);
      }
      try {
        const paths = reachObjectPaths(template);
        const [download_url, head, tail, audio, preview] = await Promise.all([
          store.download(template.source_path, 3600),
          store.upload(paths.head),
          store.upload(paths.tail),
          store.upload(paths.audio),
          store.upload(paths.preview),
        ]);
        return json({
          template: {
            id: template.id,
            source_key: template.source_key,
            origin: template.origin,
            source_path: template.source_path,
            download_url,
            manual_layers: Array.isArray(template.manual_layers) ? template.manual_layers : [],
            hook_type: template.hook_type,
            // Ручной кусок, если его задали шаблону заранее; иначе воркер решает сам.
            insert_position: template.insert_position ?? null,
            insert_start_sec: template.insert_start_sec == null ? null : Number(template.insert_start_sec),
            insert_end_sec: template.insert_end_sec == null ? null : Number(template.insert_end_sec),
            uploads: {
              head: { object_path: paths.head, upload_url: head },
              tail: { object_path: paths.tail, upload_url: tail },
              audio: { object_path: paths.audio, upload_url: audio },
              preview: { object_path: paths.preview, upload_url: preview },
            },
          },
        });
      } catch {
        await store.failAnalysis(template.id, "Could not prepare analysis uploads");
        throw new Error("Could not prepare analysis uploads");
      }
    }

    if (Number(request.headers.get("Content-Length")) > 2_000_000) return json({ error: "Body too large" }, 413);
    const body = await request.text();
    if (new TextEncoder().encode(body).length > 2_000_000) return json({ error: "Body too large" }, 413);
    let raw: unknown;
    try { raw = JSON.parse(body); } catch { return json({ error: "Invalid JSON" }, 400); }
    const parsed = completeReachAnalysisInput.safeParse(raw);
    if (!parsed.success) return json({ error: "Invalid payload" }, 400);
    const store = await deps.store();
    const template = await store.template(parsed.data.template_id);
    if (!template) return json({ error: "Template not found" }, 404);
    if (template.status !== "analyzing") return json({ error: "Template is not analyzing" }, 409);
    const paths = [parsed.data.source_path, parsed.data.head_path, parsed.data.tail_path, parsed.data.audio_path, parsed.data.preview_path];
    if (paths.some((path) => !reachPathAllowed(template, path))) return json({ error: "Invalid object path" }, 400);
    if (!await store.completeAnalysis(parsed.data)) return json({ error: "Template is not analyzing" }, 409);
    return json({ ok: true });
  } catch {
    (deps.log ?? console.error)("Reach worker operation failed");
    return json({ error: "Worker operation failed" }, 500);
  }
}
