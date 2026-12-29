/**
 * Сборка видеоряда для нишевых шаблонов: фото с плавным движением камеры, планировка,
 * превращение «до и после» и видео ведущего склеиваются в один ролик под длину озвучки.
 */
import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
const FF = { timeout: 5 * 60_000, maxBuffer: 16 * 1024 * 1024 };

export async function probeMedia(path) {
  try {
    const { stdout } = await execute("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", path], FF);
    const j = JSON.parse(stdout);
    return {
      duration: Number(j.format?.duration ?? 0) || 0,
      hasAudio: (j.streams ?? []).some((s) => s.codec_type === "audio"),
    };
  } catch {
    return { duration: 0, hasAudio: false };
  }
}

/** Делит общую длительность между сценами пропорционально весам. */
export function splitDurations(segments, total) {
  const sum = segments.reduce((a, s) => a + Math.max(0.1, Number(s.weight ?? 1)), 0);
  let acc = 0;
  return segments.map((s, i) => {
    const d = i === segments.length - 1 ? total - acc : (total * Math.max(0.1, Number(s.weight ?? 1))) / sum;
    acc += d;
    return Math.max(0.4, Number(d.toFixed(3)));
  });
}

function motionChain(w, h, fps, frames, idx) {
  const W2 = w * 2;
  const H2 = h * 2;
  const z = idx % 2 === 0 ? `1.0+0.12*on/${frames}` : `1.12-0.12*on/${frames}`;
  const x = idx % 3 === 2 ? `(iw-iw/zoom)*on/${frames}` : "iw/2-(iw/zoom/2)";
  return `scale=${W2}:${H2}:force_original_aspect_ratio=increase,crop=${W2}:${H2},zoompan=z='${z}':x='${x}':y='ih/2-(ih/zoom/2)':d=${frames}:s=${w}x${h}:fps=${fps},setsar=1,format=yuv420p`;
}

async function renderSegment(seg, dur, idx, { w, h, fps, workDir }) {
  const out = join(workDir, `seg-${idx}.mp4`);
  const frames = Math.max(2, Math.round(dur * fps));
  const enc = ["-frames:v", String(frames), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(fps), out];
  if (seg.kind === "video") {
    const start = Math.max(0, Number(seg.offset ?? 0));
    await execute("ffmpeg", ["-y", "-hide_banner", "-stream_loop", "-1", "-ss", String(start), "-i", seg.path,
      "-vf", `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},fps=${fps},setsar=1,format=yuv420p`, ...enc], FF);
  } else if (seg.kind === "plan") {
    const pw = Math.round((w * 0.86) / 2) * 2;
    const ph = Math.round((h * 0.46) / 2) * 2;
    await execute("ffmpeg", ["-y", "-hide_banner", "-i", seg.path, "-filter_complex",
      `[0:v]split[a][b];[a]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=30:2,eq=brightness=-0.25[bg];[b]scale=${pw}:${ph}:force_original_aspect_ratio=decrease,pad=iw+24:ih+24:12:12:white[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2-${Math.round(h * 0.08)},${motionChain(w, h, fps, frames, 0)}`,
      ...enc], FF);
  } else if (seg.kind === "morph") {
    const hold = Math.max(0.3, dur * 0.3);
    const tr = Math.max(0.4, Math.min(1.6, dur * 0.3));
    await execute("ffmpeg", ["-y", "-hide_banner", "-i", seg.path, "-i", seg.afterPath, "-filter_complex",
      `[0:v]${motionChain(w, h, fps, frames, 0)}[a];[1:v]${motionChain(w, h, fps, frames, 0)}[b];[a][b]xfade=transition=wiperight:duration=${tr.toFixed(3)}:offset=${hold.toFixed(3)},format=yuv420p`,
      ...enc], FF);
  } else {
    await execute("ffmpeg", ["-y", "-hide_banner", "-i", seg.path, "-vf", motionChain(w, h, fps, frames, idx), ...enc], FF);
  }
  return out;
}

/**
 * segments: [{kind: "video"|"image"|"plan"|"morph", path, afterPath?, weight?, sync?}]
 * sync: видео ведущего идёт с той же секунды, что и таймлайн (для синхрона губ).
 */
export async function assembleScenes({ segments, durationSec, w = 1080, h = 1920, fps = 30, workDir }) {
  if (!segments?.length) throw new Error("no scenes to assemble");
  await mkdir(workDir, { recursive: true });
  const total = Math.max(1, durationSec);
  const durs = splitDurations(segments, total);
  const parts = [];
  let t = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = { ...segments[i] };
    if (seg.kind === "video" && seg.sync) seg.offset = t;
    parts.push(await renderSegment(seg, durs[i], i, { w, h, fps, workDir }));
    t += durs[i];
  }
  const out = join(workDir, "assembled.mp4");
  const args = ["-y", "-hide_banner"];
  for (const p of parts) args.push("-i", p);
  args.push("-filter_complex", `${parts.map((_, i) => `[${i}:v]`).join("")}concat=n=${parts.length}:v=1:a=0[v]`, "-map", "[v]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(fps), out);
  await execute("ffmpeg", args, FF);
  return out;
}
