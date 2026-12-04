import type { Json } from "@/integrations/supabase/types";
import { humanizeCaption } from "./humanize-text";
import { liveStyleRules, styleVariant } from "./humanize-style";
import type {
  CompleteCutsInput,
  CutCaptionInput,
  CutCaptionResult,
  CutJobRow,
  CutsWorkerStore,
} from "./video-cuts-worker.server";
import { composeCutCaption, cutClipPath } from "./video-cuts";

const BUCKET = "reel-ready-videos";
export const CUT_CAPTION_MODEL = "openai/gpt-6-astra";

export async function createCutsWorkerStore(): Promise<CutsWorkerStore> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin;
  const browserBase = import.meta.env["VITE_SUPABASE_URL"];
  function browserUrl(value: string): string {
    const url = new URL(value);
    const base = new URL(browserBase);
    url.protocol = base.protocol;
    url.host = base.host;
    return url.toString();
  }
  return {
    async claim() {
      const { data, error } = await db.rpc("claim_video_cut_job");
      if (error) throw new Error("Cut claim failed");
      const row = Array.isArray(data) ? data[0] : data;
      return (row ?? null) as CutJobRow | null;
    },
    async job(id) {
      const { data, error } = await db
        .from("video_cut_jobs")
        .select("id, user_id, source_url, video_id, status, attempts")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Cut job read failed");
      return (data ?? null) as CutJobRow | null;
    },
    async upload(path) {
      const { data, error } = await supabaseAdmin.storage
        .from(BUCKET)
        .createSignedUploadUrl(path, { upsert: true });
      if (error || !data) throw new Error("Cut upload URL failed");
      return browserUrl(data.signedUrl);
    },
    async existing(paths) {
      const found = new Set<string>();
      const folders = new Map<string, string[]>();
      for (const p of paths) {
        const i = p.lastIndexOf("/");
        const list = folders.get(p.slice(0, i)) ?? [];
        list.push(p.slice(i + 1));
        folders.set(p.slice(0, i), list);
      }
      for (const [folder] of folders) {
        const { data, error } = await supabaseAdmin.storage
          .from(BUCKET)
          .list(folder, { limit: 100 });
        if (error) throw new Error("Cut list failed");
        for (const f of data ?? []) found.add(`${folder}/${f.name}`);
      }
      return found;
    },
    async complete(
      job: CutJobRow,
      input: CompleteCutsInput,
      captions: Map<number, string>,
      extraStats: Record<string, unknown>,
    ) {
      const rows = input.clips.map((c) => ({
        job_id: job.id,
        user_id: job.user_id,
        sequence: c.sequence,
        start_sec: c.start_sec,
        end_sec: c.end_sec,
        object_path: cutClipPath(job.user_id, job.id, c.sequence),
        transcript: c.transcript ? c.transcript.slice(0, 4000) : null,
        caption: captions.get(c.sequence) ?? "#reels",
      }));
      const { error: delError } = await db.from("video_cut_clips").delete().eq("job_id", job.id);
      if (delError) throw new Error("Cut clips cleanup failed");
      const { error: insError } = await db.from("video_cut_clips").insert(rows);
      if (insError) throw new Error("Cut clips insert failed");
      const { data, error } = await db
        .from("video_cut_jobs")
        .update({
          status: "ready",
          title: input.title ? input.title.slice(0, 300) : null,
          duration_sec: input.duration_sec ?? null,
          finished_at: new Date().toISOString(),
          error: null,
          stats: { ...input.stats, ...extraStats } as unknown as { [key: string]: Json },
        })
        .eq("id", job.id)
        .eq("status", "processing")
        .select("id");
      if (error) throw new Error("Cut job complete failed");
      return (data?.length ?? 0) === 1;
    },
    async fail(id, errorText, code) {
      const { data, error } = await db
        .from("video_cut_jobs")
        .update({
          status: "failed",
          error: errorText.slice(0, 2000),
          finished_at: new Date().toISOString(),
          stats: { fail_code: code },
        })
        .eq("id", id)
        .eq("status", "processing")
        .select("id");
      if (error) throw new Error("Cut job fail failed");
      return (data?.length ?? 0) === 1;
    },
  };
}

/** Подписи с хэштегами к клипам через тот же AI gateway, что и хуки. Бросает ошибку при сбое. */
export async function generateCutCaptions(input: CutCaptionInput): Promise<CutCaptionResult> {
  const { generateResponse } = await import("@lovable.dev/ai-gateway");
  const clips = input.clips
    .map(
      (c) =>
        `Клип ${c.sequence}: ${c.transcript.trim().slice(0, 900) || "(речи нет или субтитров нет)"}`,
    )
    .join("\n");
  const res = await generateResponse({
    model: CUT_CAPTION_MODEL,
    instructions:
      "Ты пишешь подписи к коротким вертикальным клипам (Instagram Reels, TikTok), нарезанным из видео на YouTube. Язык: русский. " +
      "Для каждого клипа: 1-2 коротких живых предложения, которые цепляют и передают суть момента, без кликбейта и выдумок, обращение к зрителю на «ты», можно 1 эмодзи. " +
      "Затем 5-7 хэштегов по теме (без #, одно слово или слитно, по-русски или по-английски). " +
      "Никогда не используй длинное или среднее тире (U+2013, U+2014), только дефис «-». Не упоминай, что это нарезка. " +
      liveStyleRules("ru") +
      " " +
      styleVariant("ru").line,
    input: `Видео: ${input.title.slice(0, 300) || "(без названия)"}\nОписание: ${input.description.slice(0, 1200) || "-"}\n${clips}\nВерни JSON: по одному элементу на клип с его номером.`,
    text: {
      format: {
        type: "json_schema",
        name: "captions",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["captions"],
          properties: {
            captions: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["clip", "text", "hashtags"],
                properties: {
                  clip: { type: "integer" },
                  text: { type: "string" },
                  hashtags: { type: "array", items: { type: "string" } },
                },
              },
            },
          },
        },
      },
    },
  });
  const r = res as unknown as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type: string; text?: string }> }>;
    usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number } | null;
  };
  const text =
    r.output_text ??
    r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ??
    "";
  const list = (
    JSON.parse(text) as { captions: { clip: number; text: string; hashtags: string[] }[] }
  ).captions;
  const captions = new Map<number, string>();
  for (const item of list ?? []) {
    const seq = Number(item.clip);
    if (!input.clips.some((c) => c.sequence === seq) || captions.has(seq)) continue;
    const body = humanizeCaption(String(item.text ?? ""));
    if (!body) continue;
    captions.set(
      seq,
      composeCutCaption(body, Array.isArray(item.hashtags) ? item.hashtags.map(String) : []),
    );
  }
  if (captions.size === 0) throw new Error("No captions");
  const usage = r.usage
    ? {
        input_tokens: Number(r.usage.input_tokens ?? 0),
        output_tokens: Number(r.usage.output_tokens ?? 0),
      }
    : null;
  return { captions, usage, model: CUT_CAPTION_MODEL };
}
