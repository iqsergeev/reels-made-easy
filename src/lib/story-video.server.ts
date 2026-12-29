/**
 * Серверная часть сюжетного ролика: проект, исходники, озвучка, очередь сборки и списание.
 */
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { debitCredits, refundCredits } from "./credits.server";
import {
  cleanStoryText,
  estimateSceneDurations,
  isStoryMusic,
  isStoryVoice,
  STORY_CROPS,
  storyEstimate,
  storyHasCta,
  storyScript,
  type StoryAssetKind,
  type StoryBrief,
  type StoryMusicId,
  type StoryProjectView,
  type StoryQc,
  type StoryScene,
  type StoryStatus,
  type StoryVoiceId,
} from "./story-video";
import {
  downloadStock,
  resolveStockPhotos,
  searchStockLive,
  searchStockTitles,
  storyMusicSource,
  type StockPhoto,
} from "./story-stock.server";

const run = promisify(execFile);
const SRC = "reel-source-videos";
const OUT = "generated-content";
const OWN = "overlays";

type Asset = {
  id: string;
  kind: StoryAssetKind;
  origin: "own" | "stock";
  bucket: string;
  path: string;
  label: string;
  license: string;
  source?: { key: string; pageUrl: string; author: string; licenseUrl: string; title: string };
};

export type StoryProject = {
  brief: StoryBrief;
  theme?: string;
  plannedAt?: string;
  hook: string;
  caption: string;
  scenes: StoryScene[];
  assets: Asset[];
  source: "stock" | "own";
  voiceId: StoryVoiceId;
  musicId: StoryMusicId;
  music?: { pageUrl: string; author: string; license: string; licenseUrl: string };
};

type Voice = {
  hash: string;
  path: string;
  duration: number;
  words: { word: string; start: number; end: number }[];
};

type Row = {
  id: string;
  user_id: string;
  status: StoryStatus;
  project: StoryProject;
  voice: Voice | null;
  output_path: string | null;
  duration_sec: number | null;
  qc: StoryQc | null;
  error: string | null;
  credits_charged: number;
  credits_refunded: boolean;
  attempts: number;
  generated_content_id: string | null;
  updated_at: string;
  started_at: string | null;
};

const VOICE_MAP: Record<StoryVoiceId, string> = {
  warm: "ara",
  bright: "eve",
  deep: "leo",
  lively: "rex",
  calm: "sal",
};

export async function storyDb(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

function browserUrl(signed: string): string {
  const base = import.meta.env["VITE_SUPABASE_URL"];
  if (!base) return signed;
  try {
    const u = new URL(signed);
    const b = new URL(base);
    u.protocol = b.protocol;
    u.host = b.host;
    return u.toString();
  } catch {
    return signed;
  }
}

async function sign(db: SupabaseClient, bucket: string, path: string): Promise<string | null> {
  const { data } = await db.storage.from(bucket).createSignedUrl(path, 3600);
  return data?.signedUrl ? browserUrl(data.signedUrl) : null;
}

const voiceHash = (p: StoryProject) =>
  createHash("sha256")
    .update(p.voiceId + "|" + p.brief.duration + "|" + storyScript(p.scenes))
    .digest("hex");

export async function loadStory(
  db: SupabaseClient,
  userId: string,
  id: string,
): Promise<Row | null> {
  const { data } = await db
    .from("story_videos")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  const row = data as Row | null;
  if (!row) return null;
  // Зависшая подготовка или сборка: возвращаем кредиты и даём повторить.
  const stale = Date.now() - Date.parse(row.updated_at);
  if (
    (row.status === "voicing" && stale > 5 * 60_000) ||
    (row.status === "processing" && stale > 20 * 60_000) ||
    (row.status === "queued" && stale > 30 * 60_000)
  ) {
    await failStory(
      db,
      row.id,
      row.status,
      "Сборка заняла слишком много времени. Кредиты возвращены, попробуй ещё раз.",
    );
    const again = await db.from("story_videos").select("*").eq("id", id).maybeSingle();
    return again.data as Row;
  }
  return row;
}

export async function storyView(db: SupabaseClient, row: Row): Promise<StoryProjectView> {
  const p = row.project;
  const assets = await Promise.all(
    p.assets.map(async (a) => ({
      id: a.id,
      kind: a.kind,
      origin: a.origin,
      label: a.label,
      license: a.origin === "own" ? "Твой файл" : `Свободная лицензия ${a.license}`,
      url: await sign(db, a.bucket, a.path),
    })),
  );
  const plannedAt = p.plannedAt ?? null;

  return {
    id: row.id,
    status: row.status,
    brief: p.brief,
    hook: p.hook,
    caption: p.caption,
    scenes: p.scenes,
    assets,
    source: p.source,
    voiceId: p.voiceId,
    musicId: p.musicId,
    estimate: storyEstimate(p.brief.duration, { reuseVoice: row.voice?.hash === voiceHash(p) }),
    videoUrl: row.output_path ? await sign(db, OUT, row.output_path) : null,
    durationSec: row.duration_sec != null ? Number(row.duration_sec) : null,
    qc: row.qc ? { ok: row.qc.ok, checks: row.qc.checks } : null,
    error: row.error,
    plannedAt,
    updatedAt: row.updated_at,
  };
}

async function withTemp<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "xreels-story-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function contactSheet(images: Uint8Array[]): Promise<string | null> {
  return withTemp(async (dir) => {
    const cols = 4;
    for (const [i, b] of images.entries()) {
      const f = join(dir, `in${i}.jpg`);
      await writeFile(f, b);
      await run(
        "ffmpeg",
        [
          "-y",
          "-loglevel",
          "error",
          "-i",
          f,
          "-frames:v",
          "1",
          "-vf",
          `scale=240:240:force_original_aspect_ratio=increase,crop=240:240,drawbox=x=0:y=0:w=64:h=44:color=black:t=fill,drawtext=text=${i}:x=8:y=4:fontsize=34:fontcolor=white`,
          join(dir, "t" + String(i).padStart(2, "0") + ".png"),
        ],
        { timeout: 15_000 },
      );
    }
    const rows = Math.ceil(images.length / cols);
    const out = join(dir, "sheet.jpg");
    await run(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-framerate",
        "1",
        "-i",
        join(dir, "t%02d.png"),
        "-vf",
        `tile=${cols}x${rows}`,
        "-frames:v",
        "1",
        "-q:v",
        "4",
        out,
      ],
      { timeout: 20_000 },
    );
    return "data:image/jpeg;base64," + (await readFile(out)).toString("base64");
  }).catch((e) => {
    console.warn("[story-video] sheet failed", e instanceof Error ? e.message.slice(0, 160) : "");
    return null;
  });
}

async function stockCandidates(
  scenes: readonly StoryScene[],
  fallback: string,
  exclude: Set<string>,
): Promise<StockPhoto[]> {
  const per = Math.max(3, Math.ceil(20 / scenes.length));
  const files: string[] = [];
  const add = (list: string[]) => {
    for (const f of list) if (!files.includes(f)) files.push(f);
  };
  const lists: string[][] = [];
  for (const s of scenes) {
    const n = per + Math.min(exclude.size, 10);
    const own = await searchStockTitles(s.query || fallback, n, fallback);
    lists.push(
      own.length >= n
        ? own
        : [...own, ...(await searchStockTitles(fallback, n + 6)).slice(lists.length % 6)],
    );
  }
  if (scenes.length > 1) lists.push(await searchStockTitles(fallback, 8));
  const depth = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < depth; i++) for (const l of lists) if (l[i]) add([l[i]!]);
  if (files.length < 16 + exclude.size) add(await searchStockTitles(fallback, 20 + exclude.size));
  if (files.length < scenes.length) add(await searchStockLive(fallback, 16));
  const photos = await resolveStockPhotos(files.slice(0, 40));
  return photos.filter((p) => !exclude.has(p.key));
}

async function storeStock(
  db: SupabaseClient,
  photo: StockPhoto,
  bytes: Uint8Array,
): Promise<Asset | null> {
  const path = `story-library/stock/${photo.key}.jpg`;
  const up = await db.storage
    .from(SRC)
    .upload(path, bytes, { contentType: "image/jpeg", upsert: true });
  if (up.error) return null;
  return {
    id: "st-" + photo.key,
    kind: "image",
    origin: "stock",
    bucket: SRC,
    path,
    label: "Кадр из библиотеки",
    license: photo.license,
    source: {
      key: photo.key,
      pageUrl: photo.pageUrl,
      author: photo.author,
      licenseUrl: photo.licenseUrl,
      title: photo.title,
    },
  };
}

async function fetchPhotos(photos: StockPhoto[], limit: number) {
  const got: { photo: StockPhoto; bytes: Uint8Array }[] = [];
  const queue = photos.slice(0, limit + 4);
  for (let i = 0; i < queue.length && got.length < limit; i += 4) {
    const batch = await Promise.all(
      queue
        .slice(i, i + 4)
        .map(async (photo) => ({ photo, bytes: await downloadStock(photo.url) })),
    );
    for (const b of batch)
      if (b.bytes && got.length < limit) got.push({ photo: b.photo, bytes: b.bytes });
  }
  return got;
}

async function assignStock(
  db: SupabaseClient,
  userId: string,
  brief: StoryBrief,
  scenes: StoryScene[],
  theme: string,
): Promise<{ assets: Asset[]; scenes: StoryScene[] } | null> {
  const fallback = theme || scenes.find((s) => s.query)?.query || "lifestyle";
  const cands = await stockCandidates(scenes, fallback, new Set());
  const got = await fetchPhotos(cands, 16);
  if (got.length < 3) return null;
  const { pickStockFrames } = await import("./story-video-ai.server");
  const sheet = await contactSheet(got.map((g) => g.bytes));
  const picks = sheet ? await pickStockFrames(userId, sheet, got.length, scenes, brief) : null;
  const used = new Set<number>();
  const chosen = scenes.map((_, i) => {
    let k = picks?.[i];
    if (
      k === undefined ||
      !Number.isInteger(k) ||
      k < 0 ||
      k >= got.length ||
      (used.has(k) && used.size < got.length)
    ) {
      k = got.findIndex((_, x) => !used.has(x));
      if (k < 0) k = i % got.length;
    }
    used.add(k);
    return k;
  });
  const assets: Asset[] = [];
  for (const k of used) {
    const a = await storeStock(db, got[k]!.photo, got[k]!.bytes);
    if (a) assets.push(a);
  }
  if (!assets.length) return null;
  const ids = new Set(assets.map((a) => a.id));
  return {
    assets,
    scenes: scenes.map((s, i) => {
      const id = "st-" + got[chosen[i]!]!.photo.key;
      return { ...s, assetId: ids.has(id) ? id : assets[i % assets.length]!.id };
    }),
  };
}

async function ownAssets(
  db: SupabaseClient,
  userId: string,
  overlayIds: string[],
): Promise<Asset[]> {
  const { data } = await db
    .from("user_overlays")
    .select("id, file_path, file_name, content_type")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .in("id", overlayIds);
  return (
    (data ?? []) as { id: string; file_path: string; file_name: string; content_type: string }[]
  )
    .filter((o) => (o.content_type ?? "").startsWith("video/"))
    .map((o) => ({
      id: "own-" + o.id,
      kind: "video" as const,
      origin: "own" as const,
      bucket: OWN,
      path: o.file_path,
      label: o.file_name,
      license: "own",
    }));
}

export async function createStory(
  db: SupabaseClient,
  userId: string,
  brief: StoryBrief,
  overlayIds: string[],
): Promise<{ ok: true; row: Row } | { ok: false; error: string }> {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await db
    .from("story_videos")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since);
  if ((count ?? 0) >= 20)
    return {
      ok: false,
      error:
        "Сегодня уже подготовлено много сюжетов. Продолжи один из сохранённых или попробуй завтра.",
    };
  const ai = await import("./story-video-ai.server");
  let assets: Asset[] = [];
  let ownDesc: string[] = [];
  if (overlayIds.length) {
    assets = await ownAssets(db, userId, overlayIds);
    if (!assets.length)
      return { ok: false, error: "Не нашёл выбранные исходники. Выбери их заново." };
    const { loadSourceFrames } = await import("./overlay-source-copy.server");
    const frames: string[] = [];
    for (const a of assets.slice(0, 6)) {
      const f = await loadSourceFrames(db, userId, "overlay://" + a.id.slice(4)).catch(() => null);
      if (f?.frames[0]) frames.push(f.frames[0]);
    }
    ownDesc = await ai.describeOwnFrames(userId, frames);
  }
  const script = await ai.writeStoryScript(userId, brief, ownDesc);
  if (!script) return { ok: false, error: "Не получилось написать сценарий. Попробуй ещё раз." };
  let scenes = script.scenes;
  if (assets.length) {
    scenes = scenes.map((s, i) => ({ ...s, assetId: assets[i % assets.length]!.id }));
  } else {
    const st = await assignStock(db, userId, brief, scenes, script.theme);
    if (!st)
      return {
        ok: false,
        error: "Библиотека кадров сейчас не отвечает. Попробуй ещё раз или выбери свои исходники.",
      };
    assets = st.assets;
    scenes = st.scenes;
  }
  const project: StoryProject = {
    brief,
    theme: script.theme,
    hook: script.hook,
    caption: script.caption,
    scenes,
    assets,
    source: overlayIds.length ? "own" : "stock",
    voiceId: "warm",
    musicId: "soft",
  };
  const { data, error } = await db
    .from("story_videos")
    .insert({ user_id: userId, project })
    .select("*")
    .single();
  if (error || !data)
    return { ok: false, error: "Не получилось сохранить проект. Попробуй ещё раз." };
  return { ok: true, row: data as Row };
}

export type StoryPatch = {
  hook: string;
  caption: string;
  scenes: StoryScene[];
  voiceId: string;
  musicId: string;
};

export async function updateStory(
  db: SupabaseClient,
  row: Row,
  patch: StoryPatch,
): Promise<Row | null> {
  if (!["draft", "ready", "failed"].includes(row.status)) return null;
  const p = row.project;
  const ids = new Set(p.assets.map((a) => a.id));
  const byId = new Map(p.scenes.map((s) => [s.id, s]));
  const scenes = patch.scenes.flatMap((s) => {
    const old = byId.get(s.id);
    if (!old) return [];
    return [
      {
        ...old,
        voice: cleanStoryText(s.voice, 400) || old.voice,
        plate: cleanStoryText(s.plate, 40),
        assetId: ids.has(s.assetId) ? s.assetId : old.assetId,
        crop: STORY_CROPS.includes(s.crop) ? s.crop : "center",
      },
    ];
  });
  if (scenes.length !== p.scenes.length) return null;
  const next: StoryProject = {
    ...p,
    hook: cleanStoryText(patch.hook, 80),
    caption: cleanStoryText(patch.caption, 800),
    scenes: estimateSceneDurations(scenes, p.brief.duration),
    voiceId: isStoryVoice(patch.voiceId) ? patch.voiceId : p.voiceId,
    musicId: isStoryMusic(patch.musicId) ? patch.musicId : p.musicId,
  };
  const { data } = await db
    .from("story_videos")
    .update({ project: next, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", row.status)
    .select("*")
    .maybeSingle();
  return data as Row | null;
}

export async function replaceStoryScene(
  db: SupabaseClient,
  row: Row,
  sceneId: string,
  overlayId?: string,
): Promise<Row | null> {
  if (!["draft", "ready", "failed"].includes(row.status)) return null;
  const p = row.project;
  const scene = p.scenes.find((s) => s.id === sceneId);
  if (!scene) return null;
  let asset: Asset | null = null;
  if (overlayId) {
    asset = (await ownAssets(db, row.user_id, [overlayId]))[0] ?? null;
  } else {
    const exclude = new Set(p.assets.map((a) => a.source?.key ?? "").filter(Boolean));
    const cands = await stockCandidates([scene], p.theme || scene.query || "lifestyle", exclude);
    const got = await fetchPhotos(cands, 1);
    if (got[0]) asset = await storeStock(db, got[0].photo, got[0].bytes);
  }
  if (!asset) return null;
  const a = asset;
  const scenes = p.scenes.map((s) => (s.id === sceneId ? { ...s, assetId: a.id } : s));
  const assets = [...p.assets.filter((x) => x.id !== a.id), a].filter((x) =>
    scenes.some((s) => s.assetId === x.id),
  );
  const { data } = await db
    .from("story_videos")
    .update({ project: { ...p, assets, scenes }, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", row.status)
    .select("*")
    .maybeSingle();
  return data as Row | null;
}

async function speak(text: string, voiceId: StoryVoiceId): Promise<Uint8Array | null> {
  const { loadGrokVoiceConfig, grokSpeech } = await import("./oki-grok-voice.server");
  const cfg = loadGrokVoiceConfig();
  if (!cfg) return null;
  const { applyRussianStress } = await import("./russian-stress");
  const spoken = await applyRussianStress(text, { format: "unicode" });
  for (let i = 0; i < 2; i++) {
    const got = await grokSpeech(
      { ...cfg, voice: VOICE_MAP[voiceId], speed: 1, timeoutMs: 60_000 },
      spoken,
    );
    if (got) return got.bytes;
  }
  return null;
}

export async function storyVoiceSample(
  db: SupabaseClient,
  voiceId: StoryVoiceId,
): Promise<string | null> {
  const path = `story-library/voice/${voiceId}.wav`;
  const { data: existing } = await db.storage
    .from(SRC)
    .list("story-library/voice", { search: voiceId + ".wav" });
  if (!existing?.some((f) => f.name === voiceId + ".wav")) {
    const bytes = await speak("Привет! Так будет звучать озвучка твоего ролика.", voiceId);
    if (!bytes) return null;
    await db.storage.from(SRC).upload(path, bytes, { contentType: "audio/wav", upsert: true });
  }
  return sign(db, SRC, path);
}

async function ensureMusic(db: SupabaseClient, id: StoryMusicId): Promise<string | null> {
  const path = `story-library/music/${id}.ogg`;
  const { data: existing } = await db.storage
    .from(SRC)
    .list("story-library/music", { search: id + ".ogg" });
  if (existing?.some((f) => f.name === id + ".ogg")) return path;
  const bytes = await downloadStock(storyMusicSource(id).url);
  if (!bytes) return null;
  const up = await db.storage
    .from(SRC)
    .upload(path, bytes, { contentType: "audio/ogg", upsert: true });
  return up.error ? null : path;
}

async function prepareVoice(db: SupabaseClient, row: Row): Promise<Voice | null> {
  const p = row.project;
  const hash = voiceHash(p);
  if (row.voice?.hash === hash) return row.voice;
  const raw = await speak(storyScript(p.scenes), p.voiceId);
  if (!raw) return null;
  return withTemp(async (dir) => {
    const inp = join(dir, "in.wav");
    await writeFile(inp, raw);
    const probe = async (f: string) =>
      Number(
        (
          await run("ffprobe", [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
            f,
          ])
        ).stdout.trim(),
      );
    const d0 = await probe(inp);
    const target = p.brief.duration - 1.5;
    // Мягко подгоняем темп под выбранную длительность.
    const tempo = Math.min(1.2, Math.max(0.9, d0 / target));
    const out = join(dir, "voice.mp3");
    await run(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-i",
        inp,
        "-af",
        `atempo=${tempo.toFixed(3)}`,
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        "-ar",
        "44100",
        out,
      ],
      { timeout: 60_000 },
    );
    const duration = await probe(out);
    const buf = await readFile(out);
    const { postOpenAiWhisper } = await import("./video-stitch.server");
    const key = process.env["OPENAI_API_KEY"]?.trim();
    let words: Voice["words"] = [];
    for (let i = 0; i < 2 && key && !words.length; i++) {
      const res = await postOpenAiWhisper(buf, key).catch(() => null);
      words = (res?.words ?? [])
        .map((w) => ({
          word: String(w.word ?? ""),
          start: Number(w.start ?? 0),
          end: Number(w.end ?? 0),
        }))
        .filter((w) => w.word);
    }
    if (!words.length) return null;
    const path = `${row.user_id}/story/${row.id}/voice-${hash.slice(0, 10)}.mp3`;
    const up = await db.storage
      .from(SRC)
      .upload(path, buf, { contentType: "audio/mpeg", upsert: true });
    if (up.error) return null;
    return { hash, path, duration, words };
  });
}

export async function failStory(
  db: SupabaseClient,
  id: string,
  from: StoryStatus,
  message: string,
): Promise<boolean> {
  const { data } = await db
    .from("story_videos")
    .update({ status: "failed", error: message, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", from)
    .select("id, user_id, credits_charged")
    .maybeSingle();
  if (!data) return false;
  const r = data as { user_id: string; credits_charged: number };
  if (r.credits_charged > 0) {
    const { data: lock } = await db
      .from("story_videos")
      .update({ credits_refunded: true })
      .eq("id", id)
      .eq("credits_refunded", false)
      .select("id")
      .maybeSingle();
    if (lock) await refundCredits(db, r.user_id, r.credits_charged, "story_video_refund");
  }
  return true;
}

export async function startStory(
  db: SupabaseClient,
  row: Row,
  expectedCredits: number,
): Promise<{ ok: true; row: Row } | { ok: false; error: string }> {
  if (!["draft", "ready", "failed"].includes(row.status))
    return { ok: false, error: "Ролик уже собирается." };
  const p = row.project;
  if (!storyHasCta(p.scenes, p.brief.cta)) {
    return {
      ok: false,
      error: "В последней сцене нет призыва из брифа. Добавь его и запусти снова.",
    };
  }
  if (storyScript(p.scenes).length > 1800)
    return { ok: false, error: "Текст озвучки слишком длинный. Сократи его." };
  const est = storyEstimate(p.brief.duration, { reuseVoice: row.voice?.hash === voiceHash(p) });
  if (est.total !== expectedCredits)
    return { ok: false, error: "Стоимость изменилась. Проверь смету и подтверди ещё раз." };
  // Атомарно занимаем проект, чтобы повторное нажатие не списало дважды.
  const { data: locked } = await db
    .from("story_videos")
    .update({
      status: "voicing",
      error: null,
      qc: null,
      credits_charged: 0,
      credits_refunded: false,
      attempts: row.attempts + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .eq("status", row.status)
    .eq("attempts", row.attempts)
    .select("*")
    .maybeSingle();
  if (!locked) return { ok: false, error: "Ролик уже собирается." };
  const debit = await debitCredits(db, row.user_id, est.total, "story_video").catch(
    () => ({ ok: false, reason: "error" }) as const,
  );
  if (!debit.ok) {
    await db
      .from("story_videos")
      .update({ status: row.status, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    return {
      ok: false,
      error:
        debit.reason === "insufficient"
          ? "Не хватает кредитов для сборки."
          : "Не получилось списать кредиты. Попробуй ещё раз.",
    };
  }
  await db.from("story_videos").update({ credits_charged: est.total }).eq("id", row.id);
  void (async () => {
    try {
      const voice = await prepareVoice(db, row);
      if (!voice) throw new Error("voice");
      await ensureMusic(db, p.musicId);
      const m = storyMusicSource(p.musicId);
      const project = {
        ...p,
        music: {
          pageUrl: m.pageUrl,
          author: m.author,
          license: m.license,
          licenseUrl: m.licenseUrl,
        },
      };
      await db
        .from("story_videos")
        .update({ status: "queued", voice, project, updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("status", "voicing");
    } catch (e) {
      console.error(
        "[story-video] prepare failed",
        e instanceof Error ? e.message.slice(0, 160) : "",
      );
      await failStory(
        db,
        row.id,
        "voicing",
        "Не получилось записать озвучку. Кредиты возвращены, попробуй ещё раз.",
      );
    }
  })();
  return { ok: true, row: { ...(locked as Row), credits_charged: est.total } };
}

export async function claimStory(db: SupabaseClient) {
  const { data: next } = await db
    .from("story_videos")
    .select("id")
    .eq("status", "queued")
    .order("updated_at")
    .limit(1)
    .maybeSingle();
  if (!next) return null;
  const now = new Date().toISOString();
  const { data } = await db
    .from("story_videos")
    .update({ status: "processing", started_at: now, updated_at: now })
    .eq("id", (next as { id: string }).id)
    .eq("status", "queued")
    .select("*")
    .maybeSingle();
  const row = data as Row | null;
  if (!row) return null;
  const p = row.project;
  try {
    const urls = new Map<string, string>();
    for (const a of p.assets) {
      const u = await sign(db, a.bucket, a.path);
      if (!u) throw new Error("asset");
      urls.set(a.id, u);
    }
    const voiceUrl = row.voice ? await sign(db, SRC, row.voice.path) : null;
    if (!voiceUrl) throw new Error("voice");
    const musicPath = await ensureMusic(db, p.musicId);
    const objectPath = `${row.user_id}/story-ready/${row.id}-${row.attempts}.mp4`;
    const { data: up } = await db.storage
      .from(OUT)
      .createSignedUploadUrl(objectPath, { upsert: true });
    if (!up?.signedUrl) throw new Error("upload");
    const seen = new Map<string, number>();
    return {
      id: row.id,
      mode: "story",
      hook: p.hook,
      target_sec: p.brief.duration,
      voice_url: voiceUrl,
      music_url: musicPath ? await sign(db, SRC, musicPath) : null,
      asr_words: row.voice!.words,
      assets: p.assets.map((a) => ({ id: a.id, kind: a.kind, url: urls.get(a.id) })),
      scenes: p.scenes.map((s) => {
        const k = seen.get(s.assetId) ?? 0;
        seen.set(s.assetId, k + 1);
        return {
          id: s.id,
          voice: s.voice,
          plate: s.plate,
          crop: s.crop,
          asset_id: s.assetId,
          offset: k * 3,
        };
      }),
      object_path: objectPath,
      upload_url: browserUrl(up.signedUrl),
    };
  } catch {
    await failStory(
      db,
      row.id,
      "processing",
      "Не получилось подготовить файлы для сборки. Кредиты возвращены.",
    );
    return null;
  }
}

export async function storyUploadUrl(
  db: SupabaseClient,
  id: string,
  objectPath: string,
): Promise<string | null> {
  const { data } = await db
    .from("story_videos")
    .select("user_id, attempts")
    .eq("id", id)
    .eq("status", "processing")
    .maybeSingle();
  const row = data as { user_id: string; attempts: number } | null;
  if (!row || objectPath !== `${row.user_id}/story-ready/${id}-${row.attempts}.mp4`) return null;
  const { data: up } = await db.storage
    .from(OUT)
    .createSignedUploadUrl(objectPath, { upsert: true });
  return up?.signedUrl ? browserUrl(up.signedUrl) : null;
}

export async function completeStory(
  db: SupabaseClient,
  body: {
    job_id: string;
    object_path: string;
    duration_sec: number;
    qc: StoryQc;
    timeline?: { id: string; duration: number }[];
  },
): Promise<boolean> {
  const { data } = await db
    .from("story_videos")
    .select("*")
    .eq("id", body.job_id)
    .eq("status", "processing")
    .maybeSingle();
  const row = data as Row | null;
  if (!row) return false;
  if (body.object_path !== `${row.user_id}/story-ready/${row.id}-${row.attempts}.mp4`) return false;
  const broken = body.qc.checks.some((c) => !c.ok && (c.id === "format" || c.id === "audio"));
  if (broken) {
    return failStory(
      db,
      row.id,
      "processing",
      "Ролик не прошёл проверку. Кредиты возвращены, попробуй ещё раз.",
    );
  }
  const p = row.project;
  const dur = new Map((body.timeline ?? []).map((t) => [t.id, t.duration]));
  const project = {
    ...p,
    scenes: p.scenes.map((s) => ({ ...s, duration: dur.get(s.id) ?? s.duration })),
  };
  delete project.plannedAt;
  const now = new Date().toISOString();
  const genId = randomUUID();
  const { data: done } = await db
    .from("story_videos")
    .update({
      status: "ready",
      project,
      output_path: body.object_path,
      duration_sec: body.duration_sec,
      qc: body.qc,
      error: null,
      generated_content_id: genId,
      updated_at: now,
    })
    .eq("id", row.id)
    .eq("status", "processing")
    .select("id")
    .maybeSingle();
  if (!done) return false;
  // Готовый ролик ложится в «Мой контент» без публикации и без слота в медиаплане.
  await db.from("generated_content").insert({
    id: genId,
    user_id: row.user_id,
    kind: "video",
    model: "story-video",
    prompt: (p.hook || p.brief.topic || "Сюжетный ролик").slice(0, 160),
    params: {
      story_video_id: row.id,
      duration: Math.round(body.duration_sec),
      publish_caption: p.caption,
    },
    status: "ready",
    file_path: body.object_path,
    aspect: "9:16",
    hidden: false,
    finished_at: now,
  });
  return true;
}
