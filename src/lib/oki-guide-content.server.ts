import type { SupabaseClient } from "@supabase/supabase-js";
import { buildGuidePlanPreview } from "./oki-guide-context";
import type { GuideContentItem, GuideContentView } from "./oki-guide-content";
import { parsePostingSlots, DEFAULT_SLOT_TIMES } from "./calendar-slots";

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const dash = (v: unknown) => str(v).replace(/[\u2013\u2014]/g, "-").trim();

/** Только чтение: готовый контент пользователя и предварительный медиаплан. */
export async function loadGuideContent(
  userId: string,
  opts: { sign?: boolean; slots?: string[] | undefined } = {},
): Promise<GuideContentView> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const [batches, generated, overlays, profile] = await Promise.all([
    db.from("reel_batches").select("id,status").eq("user_id", userId).order("created_at", { ascending: false }).limit(300),
    db.from("generated_content").select("id,kind,prompt,params,file_path,status,created_at")
      .eq("user_id", userId).eq("hidden", false).in("kind", ["video", "image"]).eq("status", "ready")
      .order("created_at", { ascending: false }).limit(20),
    db.from("user_overlays").select("id,file_path,file_name,preview_path,content_type,created_at")
      .eq("user_id", userId).is("deleted_at", null).order("created_at", { ascending: false }).limit(20),
    db.from("profiles").select("posting_slots").eq("user_id", userId).maybeSingle(),
  ]);
  for (const res of [batches, generated, overlays, profile]) {
    if (res.error) throw new Error("guide_content_unavailable");
  }
  const batchRows = (batches.data ?? []) as Row[];
  let outputs: Row[] = [];
  if (batchRows.length) {
    const out = await db.from("reel_batch_outputs")
      .select("id,batch_id,object_path,hook_text,caption,publish_status,scheduled_for,poster_path,created_at")
      .in("batch_id", batchRows.map((b) => str(b["id"])))
      .order("created_at", { ascending: false }).limit(200);
    if (out.error) throw new Error("guide_content_unavailable");
    outputs = (out.data ?? []) as Row[];
  }

  type Entry = GuideContentItem & { bucket: string; path: string; created: number };
  const entries: Entry[] = [];
  for (const o of outputs) {
    if (o["publish_status"] === "published" || !str(o["object_path"])) continue;
    entries.push({
      id: str(o["id"]),
      title: dash(o["hook_text"]) || dash(o["caption"]).slice(0, 100) || "Готовый ролик",
      caption: dash(o["caption"]) || dash(o["hook_text"]),
      scheduledFor: str(o["scheduled_for"]) || null,
      scheduled: Boolean(str(o["scheduled_for"])),
      kind: "reel",
      videoUrl: null, downloadUrl: null, posterUrl: null, mediaType: "video",
      bucket: "reel-ready-videos", path: str(o["object_path"]),
      created: Date.parse(str(o["created_at"])) || 0,
    });
  }
  for (const g of (generated.data ?? []) as Row[]) {
    if (!str(g["file_path"])) continue;
    const params = (g["params"] && typeof g["params"] === "object" ? g["params"] : {}) as Row;
    const caption = dash(params["caption"]) || dash(params["description"]);
    const image = g["kind"] === "image";
    entries.push({
      id: str(g["id"]),
      title: dash(params["title"]) || dash(g["prompt"]).slice(0, 100) || (image ? "Готовая картинка" : "Готовое видео"),
      caption,
      scheduledFor: null,
      kind: "generated",
      videoUrl: null, downloadUrl: null, posterUrl: null,
      mediaType: image ? "image" : "video",
      bucket: "generated-content", path: str(g["file_path"]),
      created: Date.parse(str(g["created_at"])) || 0,
    });
  }
  entries.sort((a, b) => b.created - a.created);
  const backingEntries: Entry[] = ((overlays.data ?? []) as Row[])
    .filter((o) => str(o["content_type"]).startsWith("video/"))
    .map((o) => ({
      id: str(o["id"]),
      title: "Ролик на подложке «" + dash(o["file_name"]) + "»",
      caption: "",
      scheduledFor: null,
      kind: "backing" as const,
      videoUrl: null, downloadUrl: null, posterUrl: null, mediaType: "video" as const,
      bucket: "overlays", path: str(o["file_path"]),
      created: Date.parse(str(o["created_at"])) || 0,
    }));
  const savedSlots = parsePostingSlots((profile.data as Row | null)?.["posting_slots"]);
  const slots = opts.slots?.length ? opts.slots : savedSlots.length ? savedSlots : [...DEFAULT_SLOT_TIMES];
  const plan = buildGuidePlanPreview(entries.length ? entries : backingEntries, slots, Date.now()) as Entry[];
  const ready = entries.slice(0, 6);
  if (opts.sign) {
    const cache = new Map<string, Promise<[string | null, string | null]>>();
    await Promise.all([...plan, ...ready].map(async (e) => {
      const key = e.bucket + "/" + e.path;
      if (!cache.has(key)) {
        cache.set(key, (async () => {
          const ext = e.path.split(".").pop()?.toLowerCase() || (e.mediaType === "image" ? "jpg" : "mp4");
          const [view, download] = await Promise.all([
            db.storage.from(e.bucket).createSignedUrl(e.path, 3600),
            db.storage.from(e.bucket).createSignedUrl(e.path, 3600, { download: "xreels-" + e.id.slice(0, 8) + "." + ext }),
          ]);
          return [view.data?.signedUrl ?? null, download.data?.signedUrl ?? null] as [string | null, string | null];
        })());
      }
      const urls = await cache.get(key)!;
      e.videoUrl = urls[0];
      e.downloadUrl = urls[1];
    }));
  }
  const clean = (e: Entry): GuideContentItem => {
    const { bucket: _b, path: _p, created: _c, ...rest } = e;
    void _b; void _p; void _c;
    return rest;
  };
  return {
    ok: true,
    plan: plan.map(clean),
    ready: ready.map(clean),
    processing: batchRows.filter((b) => b["status"] === "queued" || b["status"] === "processing").length,
  };
}
