import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadable } from "node:stream/web";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAT_ATTACH_BUCKET } from "./chat-attachment-parse";
import { overlayDeliveryLine } from "./oki-overlay-hooks";
import { buildSourceCopyPrompt, normalizeSourceCopy, type OverlaySourceCopy } from "./overlay-source-copy";
import { loadScenarioAuthorContext, OVERLAYS_BUCKET, type UserOverlayRow } from "./overlays.server";
import type { HookMode } from "./podlozhka-project";

const run = promisify(execFile);

type Frames = { frames: string[]; duration: number | null };
const frameCache = new Map<string, Frames>();

let extractChain: Promise<unknown> = Promise.resolve();

/** Кадры снимаются по одному исходнику за раз, файл пишется на диск потоком. */
function extractFrames(url: string, ext: string): Promise<Frames> {
  const job = extractChain.then(() => extractFramesNow(url, ext));
  extractChain = job.catch(() => undefined);
  return job;
}

async function extractFramesNow(url: string, ext: string): Promise<Frames> {
  const dir = await mkdtemp(join(tmpdir(), "xreels-src-"));
  try {
    const input = join(dir, "in." + (ext.replace(/[^a-z0-9]/gi, "") || "mp4"));
    const resp = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!resp.ok || !resp.body) return { frames: [], duration: null };
    await pipeline(Readable.fromWeb(resp.body as unknown as WebReadable<Uint8Array>), createWriteStream(input));
    let duration: number | null = null;
    try {
      const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", input], { timeout: 10_000 });
      const d = Number(String(stdout).trim());
      if (Number.isFinite(d) && d > 0) duration = Math.round(d * 10) / 10;
    } catch {
      /* без длительности */
    }
    const points = duration && duration > 3 ? [1, duration * 0.25, duration * 0.7] : duration && duration > 1 ? [0.5, duration * 0.6] : [0];
    const frames: string[] = [];
    for (const [i, t] of points.entries()) {
      const out = join(dir, `f${i}.jpg`);
      try {
        await run("ffmpeg", ["-y", "-loglevel", "error", "-ss", t.toFixed(2), "-i", input, "-frames:v", "1", "-vf", "scale='min(640,iw)':-2", "-q:v", "5", out], { timeout: 12_000 });
        const buf = await readFile(out);
        if (buf.length) frames.push("data:image/jpeg;base64," + buf.toString("base64"));
      } catch {
        /* пропускаем кадр */
      }
    }
    return { frames, duration };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function loadSourceFrames(db: SupabaseClient, userId: string, source: string): Promise<Frames | null> {
  const key = userId + ":" + source;
  const hit = frameCache.get(key);
  if (hit) return hit;
  let bucket = CHAT_ATTACH_BUCKET;
  let path = source;
  let known: number | null = null;
  if (source.startsWith("overlay://")) {
    const id = source.slice("overlay://".length);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { data } = await db.from("user_overlays").select("*").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
    const row = data as UserOverlayRow | null;
    if (!row) return null;
    bucket = OVERLAYS_BUCKET;
    path = row.file_path;
    known = row.duration != null ? Number(row.duration) : null;
  } else if (!path.startsWith(userId + "/") || path.includes("..")) {
    return null;
  }
  const signed = await db.storage.from(bucket).createSignedUrl(path, 600);
  if (!signed.data?.signedUrl) return { frames: [], duration: known };
  const res = await extractFrames(signed.data.signedUrl, path.split(".").pop() ?? "mp4").catch((): Frames => ({ frames: [], duration: null }));
  const out = { frames: res.frames, duration: res.duration ?? known };
  if (frameCache.size > 40) frameCache.delete(frameCache.keys().next().value!);
  if (out.frames.length) frameCache.set(key, out);
  return out;
}

export async function generateSourceCopyFor(args: {
  db: SupabaseClient;
  userId: string;
  source: string;
  request: string;
  mode: HookMode;
  lang: "ru" | "en";
  delivery?: "niche" | "anecdote" | "thought" | undefined;
  exclude?: string[] | undefined;
  hasTopic: boolean;
}): Promise<OverlaySourceCopy | null> {
  const src = await loadSourceFrames(args.db, args.userId, args.source);
  if (!src) return null;
  let author = "";
  if (!args.hasTopic) {
    const ctx = await loadScenarioAuthorContext(args.db, args.userId).catch(() => null);
    if (ctx) author = [ctx.niche, ctx.product, ctx.audience].filter(Boolean).join("; ").slice(0, 400);
  }
  const { instructions: baseInstructions, input: baseInput } = buildSourceCopyPrompt({
    request: args.request,
    mode: args.mode,
    lang: args.lang,
    duration: src.duration,
    delivery: args.delivery ? overlayDeliveryLine(args.delivery, args.lang) : undefined,
    author,
    exclude: args.exclude,
    frames: src.frames.length,
  });
  let instructions = baseInstructions;
  let input = baseInput;
  try {
    const { selectLibraryContextForOki } = await import("./oki-hook-library.server");
    const lib = await selectLibraryContextForOki(args.db, {
      userId: args.userId,
      request: args.request,
      profileText: author,
      lang: args.lang,
      hasFrames: src.frames.length > 0,
    });
    if (lib.enabled && lib.promptBlock) {
      instructions =
        baseInstructions +
        "\n\n" +
        lib.promptBlock +
        "\nКаждый из 3 заголовков обязан использовать РАЗНЫЙ механизм из списка выше и опираться на конкретную деталь видимого кадра.";
      if (lib.usedHooksInBatch.length) {
        input = baseInput + "\nУже были в этой пачке (не повторяй): " + lib.usedHooksInBatch.slice(0, 20).join(" | ");
      }
    }
  } catch {
    // При сбое библиотеки остаёмся на базовом промпте.
  }
  const { callAiModelText } = await import("./ai-model-call.server");
  const { SMART_FAST } = await import("./ai-models");
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    try {
      const text = await callAiModelText({
        call: SMART_FAST,
        instructions,
        input,
        ...(src.frames.length ? { images: src.frames } : {}),
        json: {
          name: "overlay_source_copy",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              scene: { type: "string" },
              hooks: { type: "array", items: { type: "string" } },
              longText: { type: "string" },
              caption: { type: "string" },
            },
            required: ["scene", "hooks", "longText", "caption"],
          },
        },
        maxOutputTokens: 1600,
        signal: ctrl.signal,
        timeoutMs: 30_000,
        userId: args.userId,
        kind: "podlozhka-source-copy",
        preferOpenAi: attempt === 0,
        requirePaid: false,
      });
      const copy = normalizeSourceCopy(JSON.parse(text), {
        duration: src.duration,
        mode: args.mode,
        request: args.request,
        exclude: args.exclude ?? [],
      });
      if (copy) return copy;
    } catch (e) {
      console.warn("[overlay-source-copy] attempt failed", e instanceof Error ? e.message.slice(0, 160) : "error");
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
