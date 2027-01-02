/**
 * Обложка 3:4 (1080x1440) к готовому «Монтажу из твоих видео».
 * Фон - кадр из чистой основы ролика, заголовок по центру, кириллица через локальные шрифты.
 */
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { GENERATED_BUCKET } from "./content-generation.server";
import { debitCredits, refundCredits } from "./credits.server";
import { IG_COVER_HEIGHT, IG_COVER_WIDTH } from "./ig-content-sizes";
import { loadCarouselFonts } from "./carousel-satori.server";
import {
  defaultMontageCoverTitle,
  MONTAGE_COVER_CREDITS,
  normalizeMontageBrief,
  normalizeMontageCoverTitle,
  type MontageBrief,
  type MontageCoverCandidate,
  type MontagePlan,
} from "./video-montage";
import { getVideoMontageJob } from "./video-montage.server";
import type { MontageJobSnapshot } from "./video-montage";

const exec = promisify(execFile);
const SOURCE_BUCKET = "reel-source-videos";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function run(cmd: string, args: string[], timeout = 120_000): Promise<Buffer> {
  const { stdout } = await exec(cmd, args, {
    timeout,
    maxBuffer: 64 * 1024 * 1024,
    encoding: "buffer",
  });
  return Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
}

async function downloadToFile(url: string, destPath: string): Promise<void> {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error("Не удалось загрузить основу ролика");
  await fs.writeFile(destPath, Buffer.from(await res.arrayBuffer()));
}

type JobRow = {
  id: string;
  status: string;
  base_video_path: string | null;
  output_path: string | null;
  output_duration_sec: number | null;
  brief_json: Partial<MontageBrief>;
  plan_json: MontagePlan | null;
};

async function loadReadyJob(userId: string, jobId: string): Promise<JobRow | null> {
  if (!UUID_RE.test(jobId)) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("video_montage_jobs")
    .select("id,status,base_video_path,output_path,output_duration_sec,brief_json,plan_json")
    .eq("id", jobId)
    .eq("user_id", userId)
    .maybeSingle();
  const row = data as JobRow | null;
  if (!row || row.status !== "ready") return null;
  return row;
}

async function fetchBase(row: JobRow, tmpDir: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const bucket = row.base_video_path ? SOURCE_BUCKET : GENERATED_BUCKET;
  const storagePath = row.base_video_path ?? row.output_path;
  if (!storagePath) throw new Error("Основа ролика недоступна");
  const { data } = await supabaseAdmin.storage.from(bucket).createSignedUrl(storagePath, 600);
  if (!data?.signedUrl) throw new Error("Основа ролика недоступна");
  const dest = path.join(tmpDir, "base.mp4");
  await downloadToFile(data.signedUrl, dest);
  return dest;
}

async function videoDuration(file: string): Promise<number> {
  const out = await run(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
    30_000,
  );
  const n = Number(String(out).trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
}

type FrameScore = { sec: number; mean: number; sharp: number };

async function scoreFrame(file: string, sec: number): Promise<FrameScore> {
  const w = 54;
  const h = 96;
  const raw = await run(
    "ffmpeg",
    [
      "-v",
      "error",
      "-ss",
      sec.toFixed(3),
      "-i",
      file,
      "-frames:v",
      "1",
      "-vf",
      `scale=${w}:${h},format=gray`,
      "-f",
      "rawvideo",
      "-",
    ],
    30_000,
  );
  if (raw.length < w * h) return { sec, mean: 0, sharp: 0 };
  let sum = 0;
  for (let i = 0; i < w * h; i++) sum += raw[i]!;
  const mean = sum / (w * h);
  let lap = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = 4 * raw[i]! - raw[i - 1]! - raw[i + 1]! - raw[i - w]! - raw[i + w]!;
      lap += v * v;
      n++;
    }
  }
  return { sec, mean, sharp: n ? lap / n : 0 };
}

/** Выбирает до 4 разных чётких кадров, пропуская почти чёрные. */
export function pickMontageCoverFrames(scores: FrameScore[], count = 4): number[] {
  const usable = scores.filter((s) => s.mean >= 18);
  const pool = usable.length ? usable : scores;
  const ranked = [...pool].sort((a, b) => b.sharp - a.sharp);
  const span = scores.length > 1 ? scores[scores.length - 1]!.sec - scores[0]!.sec : 0;
  const minGap = Math.max(0.4, span / (count * 2));
  const picked: number[] = [];
  for (const s of ranked) {
    if (picked.length >= count) break;
    if (picked.every((p) => Math.abs(p - s.sec) >= minGap)) picked.push(s.sec);
  }
  for (const s of ranked) {
    if (picked.length >= count) break;
    if (!picked.includes(s.sec)) picked.push(s.sec);
  }
  return picked.sort((a, b) => a - b);
}

export function montageCoverSampleTimes(durationSec: number, samples = 12): number[] {
  const d = Math.max(0.2, durationSec);
  const start = Math.min(0.3, d * 0.05);
  const end = Math.max(start, d - Math.min(0.3, d * 0.05));
  if (samples <= 1 || end <= start) return [Math.min(d / 2, d - 0.05)];
  return Array.from({ length: samples }, (_, i) => start + ((end - start) * i) / (samples - 1));
}

export function montageCoverTitleSize(title: string): number {
  const len = title.length;
  if (len <= 18) return 104;
  if (len <= 34) return 88;
  if (len <= 56) return 74;
  return 62;
}

/** Собирает PNG 1080x1440: кадр, мягкое затемнение и заголовок по центру. */
export async function composeMontageCover(frameJpg: Buffer, title: string): Promise<Buffer> {
  const src = "data:image/jpeg;base64," + frameJpg.toString("base64");
  const size = montageCoverTitleSize(title);
  const tree = {
    type: "div",
    props: {
      style: {
        width: IG_COVER_WIDTH,
        height: IG_COVER_HEIGHT,
        display: "flex",
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#0b0b0b",
      },
      children: [
        {
          type: "img",
          props: {
            src,
            width: IG_COVER_WIDTH,
            height: IG_COVER_HEIGHT,
            style: {
              position: "absolute",
              top: 0,
              left: 0,
              width: IG_COVER_WIDTH,
              height: IG_COVER_HEIGHT,
              objectFit: "cover",
            },
          },
        },
        {
          type: "div",
          props: {
            style: {
              position: "absolute",
              top: 0,
              left: 0,
              width: IG_COVER_WIDTH,
              height: IG_COVER_HEIGHT,
              backgroundImage:
                "linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.46) 50%, rgba(0,0,0,0.34) 100%)",
            },
          },
        },
        {
          type: "div",
          props: {
            style: {
              display: "flex",
              position: "relative",
              width: 900,
              justifyContent: "center",
              textAlign: "center",
              color: "#ffffff",
              fontFamily: "Inter",
              fontWeight: 800,
              fontSize: size,
              lineHeight: 1.12,
              letterSpacing: -1,
            },
            children: title,
          },
        },
      ],
    },
  };
  const svg = await satori(tree as unknown as Parameters<typeof satori>[0], {
    width: IG_COVER_WIDTH,
    height: IG_COVER_HEIGHT,
    fonts: loadCarouselFonts(),
  });
  return Buffer.from(
    new Resvg(svg, { fitTo: { mode: "width", value: IG_COVER_WIDTH } }).render().asPng(),
  );
}

async function extractCoverFrame(video: string, sec: number, outJpg: string): Promise<Buffer> {
  await run(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-ss",
      Math.max(0, sec).toFixed(3),
      "-i",
      video,
      "-frames:v",
      "1",
      "-vf",
      `scale=${IG_COVER_WIDTH}:${IG_COVER_HEIGHT}:force_original_aspect_ratio=increase,crop=${IG_COVER_WIDTH}:${IG_COVER_HEIGHT}`,
      "-q:v",
      "2",
      outJpg,
    ],
    60_000,
  );
  return fs.readFile(outJpg);
}

export async function prepareMontageCoverFrames(
  userId: string,
  jobId: string,
): Promise<{ ok: true; job: MontageJobSnapshot } | { ok: false; error: string }> {
  const row = await loadReadyJob(userId, jobId);
  if (!row) return { ok: false, error: "Готовый монтаж не найден" };
  const plan: MontagePlan = row.plan_json ?? {
    segments: [],
    subtitles: [],
    totalDurationSec: 0,
    summary: "",
  };
  if (plan.coverCandidates?.length) {
    const job = await getVideoMontageJob(userId, jobId);
    return job.ok ? job : { ok: false, error: job.error };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "xreels-montage-cover-"));
  try {
    const base = await fetchBase(row, tmpDir);
    const duration = (await videoDuration(base)) || Number(row.output_duration_sec ?? 0) || 1;
    const scores: FrameScore[] = [];
    for (const sec of montageCoverSampleTimes(duration)) scores.push(await scoreFrame(base, sec));
    const picked = pickMontageCoverFrames(scores, 4);
    const candidates: MontageCoverCandidate[] = [];
    for (let i = 0; i < picked.length; i++) {
      const sec = picked[i]!;
      const jpg = path.join(tmpDir, `cand-${i}.jpg`);
      await run(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          "-ss",
          sec.toFixed(3),
          "-i",
          base,
          "-frames:v",
          "1",
          "-vf",
          "scale=360:480:force_original_aspect_ratio=increase,crop=360:480",
          "-q:v",
          "3",
          jpg,
        ],
        60_000,
      );
      const storagePath = `${userId}/montage-cache/${jobId}/cover-cand-${i}.jpg`;
      const { error } = await supabaseAdmin.storage
        .from(SOURCE_BUCKET)
        .upload(storagePath, await fs.readFile(jpg), { contentType: "image/jpeg", upsert: true });
      if (!error) candidates.push({ sec: Math.round(sec * 100) / 100, path: storagePath });
    }
    if (!candidates.length) throw new Error("Не удалось подобрать кадры для обложки");
    await supabaseAdmin
      .from("video_montage_jobs")
      .update({ plan_json: { ...plan, coverCandidates: candidates } })
      .eq("id", jobId)
      .eq("user_id", userId);
    const job = await getVideoMontageJob(userId, jobId);
    return job.ok ? job : { ok: false, error: job.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Не удалось подобрать кадры" };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function generateMontageCover(input: {
  userId: string;
  jobId: string;
  title?: unknown;
  frameSec?: unknown;
}): Promise<
  | { ok: true; job: MontageJobSnapshot; creditsCharged: number; balance: number }
  | { ok: false; error: string }
> {
  const row = await loadReadyJob(input.userId, input.jobId);
  if (!row) return { ok: false, error: "Готовый монтаж не найден" };
  const plan: MontagePlan = row.plan_json ?? {
    segments: [],
    subtitles: [],
    totalDurationSec: 0,
    summary: "",
  };
  const brief = normalizeMontageBrief(row.brief_json);
  const title = normalizeMontageCoverTitle(input.title, defaultMontageCoverTitle(brief, plan));
  const candidates = plan.coverCandidates ?? [];
  let frameSec = Number(input.frameSec);
  if (!Number.isFinite(frameSec) || frameSec < 0) frameSec = candidates[0]?.sec ?? 0.5;
  if (candidates.length && !candidates.some((c) => Math.abs(c.sec - frameSec) < 0.02)) {
    frameSec = candidates[0]!.sec;
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const debit = await debitCredits(
    supabaseAdmin,
    input.userId,
    MONTAGE_COVER_CREDITS,
    `video-montage:cover:${input.jobId}`,
  );
  if (!debit.ok) {
    return {
      ok: false,
      error:
        debit.reason === "insufficient"
          ? `Недостаточно кредитов: нужно ${MONTAGE_COVER_CREDITS}`
          : "Не удалось списать кредиты",
    };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "xreels-montage-cover-"));
  try {
    const base = await fetchBase(row, tmpDir);
    const duration = (await videoDuration(base)) || Number(row.output_duration_sec ?? 0) || 1;
    frameSec = Math.min(frameSec, Math.max(0, duration - 0.05));
    const frame = await extractCoverFrame(base, frameSec, path.join(tmpDir, "frame.jpg"));
    const png = await composeMontageCover(frame, title);
    const storagePath = `${input.userId}/montage-covers/${input.jobId}-${Date.now()}.png`;
    const { error } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .upload(storagePath, png, { contentType: "image/png", upsert: true });
    if (error) throw new Error("Не удалось сохранить обложку");

    const { data: fresh } = await supabaseAdmin
      .from("video_montage_jobs")
      .select("plan_json")
      .eq("id", input.jobId)
      .eq("user_id", input.userId)
      .maybeSingle();
    const latest = ((fresh as { plan_json?: MontagePlan | null } | null)?.plan_json ??
      plan) as MontagePlan;
    await supabaseAdmin
      .from("video_montage_jobs")
      .update({
        plan_json: {
          ...latest,
          cover: { path: storagePath, title, frameSec: Math.round(frameSec * 100) / 100 },
        },
      })
      .eq("id", input.jobId)
      .eq("user_id", input.userId);

    const job = await getVideoMontageJob(input.userId, input.jobId);
    if (!job.ok) throw new Error(job.error);
    return {
      ok: true,
      job: job.job,
      creditsCharged: MONTAGE_COVER_CREDITS,
      balance: debit.balance,
    };
  } catch (err) {
    await refundCredits(
      supabaseAdmin,
      input.userId,
      MONTAGE_COVER_CREDITS,
      `video-montage:cover-failed:${input.jobId}`,
    ).catch(() => undefined);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Не удалось сделать обложку - кредит возвращён",
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
