/**
 * Сюжетный ролик: сцены из фото и видео, единая озвучка, пословные субтитры,
 * хук по центру, плашки, музыка с приглушением под голос и проверка результата.
 */
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { CLEAN_METADATA_ARGS } from "./clean-metadata.mjs";
import { sanitizeDashes } from "./sanitize-dashes.mjs";
import { alignScriptToAudio, probeAudioDuration, stripStressMarks, tokenizeScript } from "./template-align.mjs";
import { buildBackgroundBeatFilter, verifyRenderedMp4 } from "./template-render.mjs";

const execute = promisify(execFile);
const W = 1080;
const H = 1920;
const FPS = 30;

const r3 = (n) => Math.round(n * 1000) / 1000;
const ff = (args, timeout = 180_000) => execute("ffmpeg", ["-y", "-hide_banner", ...args], { timeout, maxBuffer: 32 * 1024 * 1024 });

export function cleanCaption(text) {
  return sanitizeDashes(stripStressMarks(text)).replace(/\s+/g, " ").trim();
}

function norm(w) {
  return String(w ?? "").toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]/g, "");
}

/** Сопоставляет слова сценария с распознанными словами аудио (LCS) и достраивает пропуски. */
export function alignWords(scriptWords, asrWords, durationSec) {
  const n = scriptWords.length;
  const m = asrWords.length;
  if (!n || !m) return { words: [], matched: 0 };
  const a = scriptWords.map(norm);
  const b = asrWords.map((w) => norm(w.word));
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] && a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const anchors = new Array(n).fill(null);
  let i = 0;
  let j = 0;
  let matched = 0;
  while (i < n && j < m) {
    if (a[i] && a[i] === b[j]) {
      anchors[i] = asrWords[j];
      matched++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const out = new Array(n);
  let k = 0;
  while (k < n) {
    if (anchors[k]) {
      out[k] = { word: scriptWords[k], start: r3(anchors[k].start), end: r3(Math.max(anchors[k].start + 0.05, anchors[k].end)) };
      k++;
      continue;
    }
    let e = k;
    while (e < n && !anchors[e]) e++;
    const from = k > 0 ? out[k - 1].end : 0;
    const to = Math.max(from + 0.05 * (e - k), e < n ? anchors[e].start : durationSec);
    const lens = scriptWords.slice(k, e).map((w) => Math.max(2, norm(w).length));
    const total = lens.reduce((s, x) => s + x, 0);
    let t = from;
    for (let x = k; x < e; x++) {
      const d = ((to - from) * lens[x - k]) / total;
      out[x] = { word: scriptWords[x], start: r3(t), end: r3(t + d) };
      t += d;
    }
    k = e;
  }
  return { words: out, matched: matched / n };
}

/** Границы сцен по первому слову каждой сцены. */
export function sceneTimeline(scenes, words, totalSec) {
  const starts = [];
  let idx = 0;
  for (const s of scenes) {
    starts.push(starts.length === 0 ? 0 : Math.max(0, (words[idx]?.start ?? 0) - 0.08));
    idx += tokenizeScript(s.voice).length;
  }
  const frames = starts.map((s) => Math.round(s * FPS));
  const endFrame = Math.round(totalSec * FPS);
  return scenes.map((s, i) => {
    const f0 = frames[i];
    const f1 = i + 1 < frames.length ? frames[i + 1] : endFrame;
    return { ...s, start: f0 / FPS, frames: Math.max(1, f1 - f0) };
  });
}

const CROP = {
  center: ["(iw-ow)/2", "(ih-oh)/2"],
  left: ["0", "(ih-oh)/2"],
  right: ["iw-ow", "(ih-oh)/2"],
  top: ["(iw-ow)/2", "0"],
  bottom: ["(iw-ow)/2", "ih-oh"],
};

async function renderScene(scene, i, dir) {
  const out = join(dir, `scene-${i}.mp4`);
  const [cx, cy] = CROP[scene.crop] ?? CROP.center;
  const n = scene.frames;
  const enc = ["-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), "-frames:v", String(n), out];
  if (scene.kind === "image") {
    const still = join(dir, `still-${i}.png`);
    await ff(["-loglevel", "error", "-i", scene.path, "-frames:v", "1", "-vf", `scale=1620:2880:force_original_aspect_ratio=increase,crop=1620:2880:${cx}:${cy},setsar=1`, still]);
    const zin = i % 2 === 0;
    const z = zin ? `1+0.12*on/${n}` : `1.12-0.12*on/${n}`;
    const x = i % 3 === 2 ? `(iw-iw/zoom)*on/${n}` : "iw/2-(iw/zoom/2)";
    await ff(["-loglevel", "error", "-i", still, "-vf", `zoompan=z='${z}':x='${x}':y='ih/2-(ih/zoom/2)':d=${n}:s=${W}x${H}:fps=${FPS},format=yuv420p`, ...enc]);
  } else {
    const src = await probeAudioDuration(scene.path).catch(() => 0);
    const need = n / FPS;
    const offset = src > need + 0.5 ? Math.min(src - need - 0.2, (scene.offset ?? 0) % Math.max(0.1, src - need)) : 0;
    await ff([
      "-loglevel", "error", "-stream_loop", "-1", "-ss", offset.toFixed(2), "-i", scene.path,
      "-vf", `scale=1188:2112:force_original_aspect_ratio=increase,crop=1188:2112:${cx}:${cy},fps=${FPS},crop=${W}:${H}:x='(iw-ow)*t/${need.toFixed(2)}':y='(ih-oh)/2',setsar=1,format=yuv420p`,
      ...enc,
    ]);
  }
  return out;
}

function assTime(sec) {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  const p = (v) => String(v).padStart(2, "0");
  return `${h}:${p(m)}:${p(s)}.${p(c)}`;
}
function assText(t) {
  return cleanCaption(t).replace(/[{}\\]/g, "");
}

export function groupCaptionWords(words, maxWords = 3, maxChars = 20) {
  const groups = [];
  let cur = [];
  for (const w of words) {
    const len = cur.reduce((s, x) => s + x.word.length + 1, 0) + w.word.length;
    if (cur.length && (cur.length >= maxWords || len > maxChars || w.start - cur[cur.length - 1].end > 0.6)) {
      groups.push(cur);
      cur = [];
    }
    cur.push(w);
    if (/[.!?…]$/.test(w.word)) {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

export function buildStoryAss({ words, hook, timeline, totalSec }) {
  const head = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Cap,Noto Sans,92,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,7,2,2,90,90,470,1",
    "Style: Hook,Noto Sans,118,&H00FFFFFF,&H00FFFFFF,&H00000000,&H90000000,-1,0,0,0,100,100,0,0,1,9,3,5,90,90,0,1",
    "Style: Plate,Noto Sans,64,&H00FFFFFF,&H00FFFFFF,&H40000000,&H40000000,-1,0,0,0,100,100,0,0,3,18,0,8,110,110,300,1",
    "Style: Cta,Noto Sans,104,&H00000000,&H00000000,&H00FFFFFF,&H00FFFFFF,-1,0,0,0,100,100,0,0,3,26,0,5,100,100,0,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const ev = [];
  const hookEnd = Math.min(2.6, totalSec);
  if (hook) {
    ev.push(`Dialogue: 2,${assTime(0)},${assTime(hookEnd)},Hook,,0,0,0,,{\\pos(540,860)}${assText(hook)}`);
    ev.push(`Dialogue: 2,${assTime(hookEnd)},${assTime(hookEnd + 0.35)},Hook,,0,0,0,,{\\move(540,860,540,420)\\fscx100\\fscy100\\t(0,350,\\fscx60\\fscy60\\alpha&HFF&)}${assText(hook)}`);
  }
  timeline.forEach((s, i) => {
    const plate = assText(s.plate ?? "");
    if (!plate) return;
    const last = i === timeline.length - 1;
    const end = s.start + s.frames / FPS;
    if (last) {
      ev.push(`Dialogue: 2,${assTime(s.start + 0.1)},${assTime(totalSec)},Cta,,0,0,0,,{\\pos(540,860)\\fad(150,0)}${plate}`);
      return;
    }
    const st = Math.max(s.start + 0.1, hookEnd + 0.4);
    if (end - st > 0.8) ev.push(`Dialogue: 1,${assTime(st)},${assTime(end - 0.05)},Plate,,0,0,0,,{\\fad(120,100)}${plate}`);
  });
  const groups = groupCaptionWords(words);
  groups.forEach((g, gi) => {
    const nextStart = groups[gi + 1]?.[0].start ?? totalSec;
    const gEnd = Math.min(nextStart, g[g.length - 1].end + 0.35);
    g.forEach((w, wi) => {
      const st = w.start;
      const en = wi + 1 < g.length ? g[wi + 1].start : gEnd;
      if (en <= st) return;
      const text = g
        .map((x, xi) => (xi === wi ? `{\\c&H4DE1FF&\\fscx108\\fscy108}${assText(x.word)}{\\r}` : assText(x.word)))
        .join(" ");
      ev.push(`Dialogue: 3,${assTime(st)},${assTime(en)},Cap,,0,0,0,,${text}`);
    });
  });
  return [...head, ...ev, ""].join("\n");
}

async function detect(path, vf, af) {
  const args = ["-i", path];
  if (vf) args.push("-vf", vf);
  if (af) args.push("-af", af);
  if (!vf) args.push("-vn");
  if (!af) args.push("-an");
  args.push("-f", "null", "-");
  const { stderr } = await ff(args, 240_000);
  return stderr;
}

export async function checkStoryOutput(path, { targetSec, totalSec, words, matched, timeline, voiceSec }) {
  const qa = await verifyRenderedMp4(path, { expectedWidth: W, expectedHeight: H, minDurationSec: 1 });
  const checks = [];
  checks.push({ id: "format", ok: qa.ok && qa.video?.codec === "h264" && qa.audio?.codec === "aac" && qa.video?.r_frame_rate === "30/1" });
  checks.push({ id: "duration", ok: Math.abs(qa.durationSec - totalSec) < 0.5 && qa.durationSec >= targetSec * 0.7 && qa.durationSec <= targetSec * 1.3 });
  const vol = await detect(path, null, "volumedetect");
  const mean = Number(/mean_volume: (-?[\d.]+) dB/.exec(vol)?.[1] ?? -99);
  checks.push({ id: "audio", ok: mean > -35 && mean < -5 });
  const lastEnd = words[words.length - 1]?.end ?? 0;
  const monotonic = words.every((w, i) => i === 0 || w.start >= words[i - 1].start - 0.01);
  checks.push({ id: "sync", ok: words.length > 0 && monotonic && matched >= 0.5 && lastEnd <= voiceSec + 0.3 });
  const groups = groupCaptionWords(words);
  checks.push({ id: "readability", ok: groups.every((g) => g.map((w) => w.word).join(" ").length <= 28) });
  const vis = await detect(path, "scale=270:480,blackdetect=d=0.5:pix_th=0.08,freezedetect=n=0.001:d=2.5", null);
  checks.push({ id: "frames", ok: !/black_start/.test(vis) && !/freeze_start/.test(vis) });
  const last = timeline[timeline.length - 1];
  checks.push({ id: "cta", ok: Boolean(last && cleanCaption(last.plate ?? "") && last.frames / FPS >= 1.5 && totalSec - lastEnd >= 0.3) });
  return { ok: checks.every((c) => c.ok), checks, meanVolume: mean, matched: r3(matched), durationSec: qa.durationSec };
}

export async function renderStoryVideo({ job, dir, outputPath }) {
  const started = Date.now();
  await mkdir(dir, { recursive: true });
  const voiceSec = await probeAudioDuration(job.voicePath);
  const script = job.scenes.map((s) => cleanCaption(s.voice)).join(" ");
  const scriptWords = tokenizeScript(script);
  let { words, matched } = alignWords(scriptWords, job.asrWords ?? [], voiceSec);
  let source = "asr";
  if (!words.length || matched < 0.5) {
    const fb = await alignScriptToAudio({ audioPath: job.voicePath, scriptText: script, language: "ru" });
    words = fb.words;
    source = "segments";
  }
  const totalSec = Math.ceil((voiceSec + 0.8) * FPS) / FPS;
  const timeline = sceneTimeline(job.scenes, words, totalSec);
  const parts = [];
  for (let i = 0; i < timeline.length; i++) parts.push(await renderScene(timeline[i], i, dir));
  const list = join(dir, "list.txt");
  await writeFile(list, parts.map((p) => `file '${p}'`).join("\n"));
  const ass = join(dir, "story.ass");
  await writeFile(ass, buildStoryAss({ words, hook: job.hook, timeline, totalSec }));

  const args = ["-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-i", job.voicePath];
  let music;
  if (job.musicPath) {
    args.push("-stream_loop", "-1", "-i", job.musicPath);
    music = "[2:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-30:TP=-6:LRA=11,aresample=48000";
  } else {
    music = buildBackgroundBeatFilter({ bpm: 96, gainDb: -16, durationSec: totalSec });
  }
  const graph = [
    `[0:v]ass=${ass},format=yuv420p[vout]`,
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000,apad=whole_dur=${totalSec},asplit=2[vsc][vmix]`,
    `${music},atrim=0:${totalSec},afade=t=in:st=0:d=0.4,afade=t=out:st=${Math.max(0, totalSec - 1.2)}:d=1.2[mlow]`,
    "[mlow][vsc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=350[mduck]",
    "[vmix][mduck]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]",
  ].join(";");
  await ff([
    ...args, "-filter_complex", graph, "-map", "[vout]", "-map", "[aout]", "-t", String(totalSec),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "4M", "-bufsize", "8M", "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
    ...CLEAN_METADATA_ARGS, "-map_chapters", "-1", "-metadata:s:v", "encoder=", "-metadata:s:a", "encoder=",
    outputPath,
  ], 10 * 60_000);
  const qc = await checkStoryOutput(outputPath, { targetSec: job.targetSec, totalSec, words, matched: source === "asr" ? matched : 0, timeline, voiceSec });
  return { durationSec: totalSec, qc, timeline: timeline.map((s) => ({ id: s.id, duration: r3(s.frames / FPS) })), totalMs: Date.now() - started };
}
