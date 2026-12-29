/**
 * Серверный модуль склейки роликов и автосубтитров (FFmpeg + Whisper STT).
 * Работает только на сервере (Node), с проверкой владельца userId на каждом шаге.
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { GENERATED_BUCKET } from "./content-generation.server";
import { YAPPING_RECORDING_BUCKET, YAPPING_RECORDING_MODEL } from "./yapping-recording";
import {
  buildAssSubtitles,
  DEFAULT_SUBTITLE_STYLE,
  MAX_STITCH_VIDEOS,
  type SubtitleSegment,
  type SubtitleStyleId,
  type SubtitleWord,
} from "./video-subtitles";
import type { GeneratedItem } from "./content.functions";

const execFileAsync = promisify(execFile);

export const STITCH_VIDEO_MODEL = "video-stitch";
const DRAFT_PREFIX = "stitch-drafts";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type VideoProbe = {
  width: number;
  height: number;
  durationSec: number;
  hasAudio: boolean;
};

type SourceRow = {
  id: string;
  user_id: string;
  kind: string;
  model: string;
  prompt: string;
  status: string;
  file_path: string | null;
  aspect: string | null;
};

export type StitchTranscribeResult =
  | {
      ok: true;
      draftId: string;
      stitchedVideoUrl: string;
      durationSec: number;
      aspect: string;
      segments: SubtitleSegment[];
      noSpeech: boolean;
    }
  | { ok: false; error: string };

export type RenderSubtitledResult =
  | { ok: true; item: GeneratedItem }
  | { ok: false; error: string };

async function runCmd(cmd: string, args: string[], cwd?: string, timeoutMs = 180_000): Promise<{ stdout: string; stderr: string }> {
  const res = await execFileAsync(cmd, args, {
    cwd,
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
  });
  return { stdout: String(res.stdout ?? ""), stderr: String(res.stderr ?? "") };
}

async function probeVideo(filePath: string): Promise<VideoProbe> {
  try {
    const { stdout } = await runCmd(
      "ffprobe",
      ["-v", "error", "-show_streams", "-show_format", "-of", "json", filePath],
      undefined,
      30_000,
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{
        codec_type?: string;
        width?: number;
        height?: number;
        duration?: string;
        tags?: { rotate?: string };
        side_data_list?: Array<{ rotation?: number }>;
      }>;
      format?: { duration?: string };
    };
    const streams = parsed.streams ?? [];
    const videoStream = streams.find((s) => s.codec_type === "video");
    const hasAudio = streams.some((s) => s.codec_type === "audio");
    const tagRot = Number(videoStream?.tags?.rotate ?? 0);
    const sideRot = Number(videoStream?.side_data_list?.find((d) => typeof d.rotation === "number")?.rotation ?? 0);
    const rotDeg = Math.abs(Math.round(sideRot || tagRot)) % 360;
    const swapped = rotDeg === 90 || rotDeg === 270;
    const codedW = Number(videoStream?.width ?? 1080);
    const codedH = Number(videoStream?.height ?? 1920);
    const rawW = swapped ? codedH : codedW;
    const rawH = swapped ? codedW : codedH;
    const width = Math.max(320, rawW - (rawW % 2));
    const height = Math.max(320, rawH - (rawH % 2));
    const dur = Number(parsed.format?.duration ?? videoStream?.duration ?? 0);
    return {
      width: Number.isFinite(width) ? width : 1080,
      height: Number.isFinite(height) ? height : 1920,
      durationSec: Number.isFinite(dur) && dur > 0 ? Number(dur.toFixed(2)) : 0,
      hasAudio,
    };
  } catch {
    return { width: 1080, height: 1920, durationSec: 0, hasAudio: false };
  }
}

function aspectFromSize(width: number, height: number): string {
  const ratio = width / Math.max(1, height);
  if (Math.abs(ratio - 1) < 0.12) return "1:1";
  if (ratio > 1.15) return "16:9";
  return "9:16";
}

export function resolveStitchTargetSize(
  aspect: string | null | undefined,
  probe: { width: number; height: number },
): { width: number; height: number; aspect: string } {
  if (aspect === "9:16") return { width: 1080, height: 1920, aspect: "9:16" };
  if (aspect === "16:9") return { width: 1920, height: 1080, aspect: "16:9" };
  const detected = aspectFromSize(probe.width, probe.height);
  if (detected === "16:9") return { width: 1920, height: 1080, aspect: "16:9" };
  if (detected === "1:1") return { width: 1080, height: 1080, aspect: "1:1" };
  return { width: 1080, height: 1920, aspect: "9:16" };
}

export function buildStitchVideoFilter(inputIndex: number, targetWidth: number, targetHeight: number): string {
  return `[${inputIndex}:v]scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=increase,crop=${targetWidth}:${targetHeight},setsar=1,fps=30,format=yuv420p[v${inputIndex}]`;
}

async function downloadToFile(url: string, destPath: string): Promise<void> {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`download_failed_${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(destPath, buf);
}

/**
 * Склеивает 1..5 видеофайлов в единый MP4 с приведением разрешения (center-crop без чёрных полос), 30fps и единой аудиодорожкой.
 * Если у какого-то ролика нет аудио - подкладывает тишину anullsrc, чтобы concat никогда не падал.
 */
async function stitchVideoFiles(inputPaths: string[], outPath: string, targetAspect?: string | null): Promise<VideoProbe> {
  if (inputPaths.length === 1) {
    const single = inputPaths[0]!;
    const probe = await probeVideo(single);
    const target = resolveStitchTargetSize(targetAspect, probe);
    const aspectMatches = aspectFromSize(probe.width, probe.height) === target.aspect;
    if (single.toLowerCase().endsWith(".mp4") && aspectMatches) {
      await fs.copyFile(single, outPath);
      return probe;
    }
    const vf = `scale=${target.width}:${target.height}:force_original_aspect_ratio=increase,crop=${target.width}:${target.height},setsar=1,fps=30,format=yuv420p`;
    await runCmd("ffmpeg", [
      "-y",
      "-i",
      single,
      ...(aspectMatches ? [] : ["-vf", vf]),
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "21",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      outPath,
    ]);
    return probeVideo(outPath);
  }

  const probes = await Promise.all(inputPaths.map((p) => probeVideo(p)));
  const target = resolveStitchTargetSize(targetAspect, probes[0] ?? { width: 1080, height: 1920 });
  const targetW = target.width;
  const targetH = target.height;

  const args: string[] = ["-y"];
  const filterParts: string[] = [];
  const concatInputs: string[] = [];
  let extraInputIdx = inputPaths.length;

  for (let i = 0; i < inputPaths.length; i++) {
    args.push("-i", inputPaths[i]!);
  }

  for (let i = 0; i < inputPaths.length; i++) {
    const p = probes[i]!;
    filterParts.push(buildStitchVideoFilter(i, targetW, targetH));
    if (p.hasAudio) {
      filterParts.push(`[${i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`);
    } else {
      const dur = Math.max(0.5, p.durationSec || 5);
      args.push("-f", "lavfi", "-t", String(dur), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
      filterParts.push(`[${extraInputIdx}:a]aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`);
      extraInputIdx++;
    }
    concatInputs.push(`[v${i}][a${i}]`);
  }

  filterParts.push(`${concatInputs.join("")}concat=n=${inputPaths.length}:v=1:a=1[vout][aout]`);

  args.push(
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "22",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    outPath,
  );

  await runCmd("ffmpeg", args, undefined, 240_000);
  return probeVideo(outPath);
}

type WhisperResponse = {
  text?: string;
  segments?: Array<{ id?: number; start?: number; end?: number; text?: string }>;
  words?: Array<{ start?: number; end?: number; word?: string }>;
};

/** Отправляет multipart-запрос на OpenAI Whisper (через OKI_XAI_PROXY при наличии, иначе напрямую). */
export async function postOpenAiWhisper(audioBuf: Buffer, apiKey: string): Promise<WhisperResponse | null> {
  const boundary = `----xreelsWhisper${randomUUID().replace(/-/g, "")}`;
  const parts: Buffer[] = [];
  const addField = (name: string, value: string) => {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
        "utf8",
      ),
    );
  };
  addField("model", "whisper-1");
  addField("response_format", "verbose_json");
  addField("timestamp_granularities[]", "word");
  addField("timestamp_granularities[]", "segment");
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="audio.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n`,
      "utf8",
    ),
  );
  parts.push(audioBuf);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"));
  const body = Buffer.concat(parts);

  const https = await import("node:https");
  const tls = await import("node:tls");
  const host = "api.openai.com";
  const proxyRaw = process.env["OKI_XAI_PROXY"]?.trim();

  const tunnelSocket = async (): Promise<import("node:tls").TLSSocket | undefined> => {
    if (!proxyRaw) return undefined;
    const http = await import("node:http");
    const p = new URL(proxyRaw);
    const auth = p.username
      ? Buffer.from(`${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`).toString("base64")
      : null;
    return new Promise((resolve, reject) => {
      const req = http.request({
        host: p.hostname,
        port: Number(p.port || 80),
        method: "CONNECT",
        path: `${host}:443`,
        headers: { Host: `${host}:443`, ...(auth ? { "Proxy-Authorization": `Basic ${auth}` } : {}) },
        timeout: 15_000,
      });
      req.on("connect", (res, socket) => {
        if (res.statusCode !== 200) {
          socket.destroy();
          reject(new Error(`proxy_connect_${res.statusCode}`));
          return;
        }
        resolve(tls.connect({ socket, servername: host }));
      });
      req.on("timeout", () => req.destroy(new Error("proxy_timeout")));
      req.on("error", reject);
      req.end();
    });
  };

  const socket = await tunnelSocket();
  const { status, text } = await new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = https.request(
      {
        host,
        port: 443,
        method: "POST",
        path: "/v1/audio/transcriptions",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": `multipart/form-data; boundary=${boundary}`,
          "Content-Length": body.length,
        },
        ...(socket ? { createConnection: () => socket } : {}),
      },
      (res) => {
        res.setEncoding("utf8");
        let out = "";
        res.on("data", (chunk: string) => (out += chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out }));
        res.on("error", reject);
      },
    );
    req.setTimeout(90_000, () => req.destroy(new Error("whisper_timeout")));
    req.on("error", reject);
    req.end(body);
  });

  if (status < 200 || status >= 300) {
    console.error("video-stitch whisper failed", status);
    return null;
  }
  try {
    return JSON.parse(text) as WhisperResponse;
  } catch {
    return null;
  }
}

function mapWhisperToSegments(raw: WhisperResponse | null, durationSec: number): SubtitleSegment[] {
  if (!raw) return [];
  const allWords: SubtitleWord[] = (raw.words ?? [])
    .map((w) => ({
      startSec: Number(w.start ?? 0),
      endSec: Number(w.end ?? 0),
      word: String(w.word ?? "").trim(),
    }))
    .filter((w) => w.word.length > 0 && Number.isFinite(w.startSec) && Number.isFinite(w.endSec));

  const rawSegments = raw.segments ?? [];
  if (rawSegments.length > 0) {
    return rawSegments
      .map((s, idx) => {
        const text = String(s.text ?? "").trim();
        const startSec = Math.max(0, Number(s.start ?? 0));
        const endSec = Math.max(startSec + 0.1, Number(s.end ?? startSec + 1));
        const segWords = allWords.filter((w) => w.startSec >= startSec - 0.12 && w.endSec <= endSec + 0.15);
        return {
          id: `seg-${idx + 1}`,
          startSec: Number(startSec.toFixed(2)),
          endSec: Number(endSec.toFixed(2)),
          text,
          ...(segWords.length > 0 ? { words: segWords } : {}),
        };
      })
      .filter((s) => s.text.length > 0);
  }

  const fallbackText = String(raw.text ?? "").trim();
  if (!fallbackText) return [];
  return [
    {
      id: "seg-1",
      startSec: 0,
      endSec: Math.max(1, durationSec || 3),
      text: fallbackText,
      ...(allWords.length > 0 ? { words: allWords } : {}),
    },
  ];
}

async function transcribeAudioFile(audioPath: string, durationSec: number): Promise<{ segments: SubtitleSegment[]; noSpeech: boolean }> {
  const apiKey = process.env["OPENAI_API_KEY"]?.trim();
  if (!apiKey) {
    return { segments: [], noSpeech: true };
  }
  const stat = await fs.stat(audioPath).catch(() => null);
  if (!stat || stat.size < 512) {
    return { segments: [], noSpeech: true };
  }
  const audioBuf = await fs.readFile(audioPath);
  const raw = await postOpenAiWhisper(audioBuf, apiKey).catch((err) => {
    console.error("video-stitch whisper exception", err instanceof Error ? err.message : "unknown");
    return null;
  });
  const segments = mapWhisperToSegments(raw, durationSec);
  return { segments, noSpeech: segments.length === 0 };
}

export async function stitchAndTranscribeVideos(input: {
  userId: string;
  contentIds: string[];
}): Promise<StitchTranscribeResult> {
  const ids = input.contentIds.map((x) => x.trim()).filter(Boolean).slice(0, MAX_STITCH_VIDEOS);
  if (ids.length === 0) return { ok: false, error: "Выбери хотя бы один ролик" };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const uniqueIds = [...new Set(ids)];
  const { data, error } = await supabaseAdmin
    .from("generated_content")
    .select("id,user_id,kind,model,prompt,status,file_path,aspect")
    .eq("user_id", input.userId)
    .in("id", uniqueIds);

  if (error || !data) {
    return { ok: false, error: "Не удалось загрузить выбранные ролики" };
  }

  const byId = new Map<string, SourceRow>();
  for (const row of data as unknown as SourceRow[]) byId.set(row.id, row);

  const orderedRows: SourceRow[] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row || row.status !== "ready" || !row.file_path || (row.kind !== "video" && row.kind !== "avatar")) {
      return { ok: false, error: "Один из выбранных роликов не готов или недоступен" };
    }
    orderedRows.push(row);
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "xreels-stitch-"));
  try {
    const localInputs: string[] = [];
    for (let i = 0; i < orderedRows.length; i++) {
      const row = orderedRows[i]!;
      const bucket = row.model === YAPPING_RECORDING_MODEL ? YAPPING_RECORDING_BUCKET : GENERATED_BUCKET;
      const { data: signed, error: signErr } = await supabaseAdmin.storage.from(bucket).createSignedUrl(row.file_path!, 600);
      if (signErr || !signed?.signedUrl) {
        return { ok: false, error: "Не удалось получить доступ к файлу ролика" };
      }
      const ext = path.extname(row.file_path!).toLowerCase() || ".mp4";
      const localPath = path.join(tmpDir, `in-${i}${ext}`);
      await downloadToFile(signed.signedUrl, localPath);
      localInputs.push(localPath);
    }

    const stitchedPath = path.join(tmpDir, "stitched.mp4");
    const stitchedProbe = await stitchVideoFiles(localInputs, stitchedPath, orderedRows[0]?.aspect);

    const draftId = randomUUID();
    const draftStoragePath = `${input.userId}/${DRAFT_PREFIX}/${draftId}.mp4`;
    const { stripVideoMetadataBytes } = await import("./video-metadata-strip.server");
    const stitchedBuf = stripVideoMetadataBytes(new Uint8Array(await fs.readFile(stitchedPath)), "stitch-draft");
    const { error: upErr } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .upload(draftStoragePath, stitchedBuf, { contentType: "video/mp4", upsert: true });

    if (upErr) {
      return { ok: false, error: "Не удалось сохранить черновик ролика" };
    }

    const { data: signedDraft } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .createSignedUrl(draftStoragePath, 2 * 3600);

    if (!signedDraft?.signedUrl) {
      return { ok: false, error: "Не удалось подготовить предпросмотр ролика" };
    }

    let segments: SubtitleSegment[] = [];
    let noSpeech = true;
    if (stitchedProbe.hasAudio) {
      const audioPath = path.join(tmpDir, "audio.mp3");
      const audioOk = await runCmd(
        "ffmpeg",
        ["-y", "-i", stitchedPath, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", audioPath],
        tmpDir,
        60_000,
      )
        .then(() => true)
        .catch(() => false);
      if (audioOk) {
        const stt = await transcribeAudioFile(audioPath, stitchedProbe.durationSec);
        segments = stt.segments;
        noSpeech = stt.noSpeech;
      }
    }

    return {
      ok: true,
      draftId,
      stitchedVideoUrl: signedDraft.signedUrl,
      durationSec: stitchedProbe.durationSec,
      aspect: aspectFromSize(stitchedProbe.width, stitchedProbe.height),
      segments,
      noSpeech,
    };
  } catch (err) {
    console.error("stitchAndTranscribeVideos failed", err instanceof Error ? err.message : "unknown");
    return { ok: false, error: "Не удалось склеить ролики - попробуй ещё раз" };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function renderSubtitledVideo(input: {
  userId: string;
  draftId: string;
  segments: SubtitleSegment[];
  styleId: SubtitleStyleId;
  includeSubtitles: boolean;
  title?: string | undefined;
}): Promise<RenderSubtitledResult> {
  if (!UUID_RE.test(input.draftId)) {
    return { ok: false, error: "Некорректный черновик ролика" };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const draftStoragePath = `${input.userId}/${DRAFT_PREFIX}/${input.draftId}.mp4`;
  const { data: signedDraft, error: signErr } = await supabaseAdmin.storage
    .from(GENERATED_BUCKET)
    .createSignedUrl(draftStoragePath, 600);

  if (signErr || !signedDraft?.signedUrl) {
    return { ok: false, error: "Черновик ролика не найден или устарел - собери его заново" };
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "xreels-subs-"));
  try {
    const stitchedPath = path.join(tmpDir, "stitched.mp4");
    await downloadToFile(signedDraft.signedUrl, stitchedPath);
    const probe = await probeVideo(stitchedPath);

    const cleanSegments = input.segments
      .map((s, idx) => ({
        id: s.id || `seg-${idx + 1}`,
        startSec: Math.max(0, Number(s.startSec) || 0),
        endSec: Math.max((Number(s.startSec) || 0) + 0.1, Number(s.endSec) || 0.5),
        text: s.text.trim(),
        ...(s.words ? { words: s.words } : {}),
      }))
      .filter((s) => s.text.length > 0);

    const shouldBurn = input.includeSubtitles && cleanSegments.length > 0;
    const styleId = input.styleId || DEFAULT_SUBTITLE_STYLE;
    const finalPath = shouldBurn ? path.join(tmpDir, "final.mp4") : stitchedPath;

    if (shouldBurn) {
      const assContent = buildAssSubtitles(cleanSegments, styleId, {
        playResX: probe.width,
        playResY: probe.height,
      });
      await fs.writeFile(path.join(tmpDir, "subs.ass"), assContent, "utf8");
      await runCmd(
        "ffmpeg",
        [
          "-y",
          "-i",
          "stitched.mp4",
          "-vf",
          "ass=subs.ass",
          "-c:v",
          "libx264",
          "-preset",
          "fast",
          "-crf",
          "21",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          "-c:a",
          "copy",
          "final.mp4",
        ],
        tmpDir,
        240_000,
      );
    }

    const newId = randomUUID();
    const finalStoragePath = `${input.userId}/${newId}.mp4`;
    const { stripVideoMetadataBytes: stripFinalMetadata } = await import("./video-metadata-strip.server");
    const finalBuf = stripFinalMetadata(new Uint8Array(await fs.readFile(finalPath)), "stitch-final");
    const { error: upErr } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .upload(finalStoragePath, finalBuf, { contentType: "video/mp4", upsert: true });

    if (upErr) {
      return { ok: false, error: "Не удалось сохранить готовый ролик" };
    }

    const cleanTitle = (input.title ?? "").trim().slice(0, 160) || (shouldBurn ? "Ролик с субтитрами" : "Склеенный ролик");
    const aspect = aspectFromSize(probe.width, probe.height);
    const params: Record<string, string | number | boolean> = {
      stitched: true,
      subtitles: shouldBurn,
      ...(shouldBurn ? { subtitleStyle: styleId } : {}),
      ...(probe.durationSec > 0 ? { duration: Math.round(probe.durationSec) } : {}),
    };

    const nowIso = new Date().toISOString();
    const { data: inserted, error: insErr } = await supabaseAdmin
      .from("generated_content")
      .insert({
        id: newId,
        user_id: input.userId,
        kind: "video",
        model: STITCH_VIDEO_MODEL,
        prompt: cleanTitle,
        params,
        status: "ready",
        file_path: finalStoragePath,
        aspect,
        hidden: false,
        finished_at: nowIso,
      } as never)
      .select("id,kind,model,prompt,params,status,file_path,aspect,hidden,created_at")
      .single();

    if (insErr || !inserted) {
      return { ok: false, error: "Ролик собран, но не сохранился в библиотеку" };
    }

    void supabaseAdmin.storage.from(GENERATED_BUCKET).remove([draftStoragePath]).catch(() => undefined);

    const [{ data: signedFinal }, { signContentDownloadUrl }, { signContentPosterUrl }] = await Promise.all([
      supabaseAdmin.storage.from(GENERATED_BUCKET).createSignedUrl(finalStoragePath, 7 * 86_400),
      import("./content-download.server"),
      import("./content-poster.server"),
    ]);

    const row = inserted as {
      id: string;
      prompt: string;
      aspect: string | null;
      created_at: string;
    };

    {
      const { notifyVideoReadyInBackground } = await import("./video-ready-notify.server");
      notifyVideoReadyInBackground(input.userId, "gen:" + row.id);
    }

    const item: GeneratedItem = {
      id: row.id,
      kind: "video",
      model: STITCH_VIDEO_MODEL,
      prompt: row.prompt,
      params,
      status: "ready",
      url: signedFinal?.signedUrl ?? null,
      downloadUrl: signContentDownloadUrl({ kind: "gen", id: row.id, userId: input.userId }),
      posterUrl: signContentPosterUrl({ kind: "gen", id: row.id, userId: input.userId }),
      live: true,
      aspect: row.aspect ?? aspect,
      hidden: false,
      createdAt: row.created_at || nowIso,
    };

    return { ok: true, item };
  } catch (err) {
    console.error("renderSubtitledVideo failed", err instanceof Error ? err.message : "unknown");
    return { ok: false, error: "Не удалось вшить субтитры - попробуй ещё раз" };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
