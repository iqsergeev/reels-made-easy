/**
 * Пословное выравнивание утверждённого текста клиента по аудио (forced alignment).
 *
 * Принцип: текст субтитров ВСЕГДА берётся из утверждённого script_text клиента;
 * движок выравнивания даёт только тайминги [{ word, start, end }].
 *
 * Приоритет бэкендов:
 * 1. Внешний сервис WhisperX (WHISPERX_API_URL) - GPU forced alignment для продакшена.
 * 2. Локальный WhisperX CLI / Python-модуль whisperx (BSD-2-Clause), если установлен.
 * 3. Безопасный fallback: FFmpeg silencedetect + распределение слов по речевым сегментам
 *    с сохранением пауз (работает на любом CPU-воркере без GPU).
 */

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { sanitizeDashes } from "./sanitize-dashes.mjs";

const execute = promisify(execFile);

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

/** Убирает знаки ударения (combining acute U+0301 и '+' перед гласной), чтобы в субтитры и alignment шёл чистый текст. */
export function stripStressMarks(text) {
  return String(text ?? "")
    .replace(/\u0301/g, "")
    .replace(/\+(?=[аеёиоуыэюяАЕЁИОУЫЭЮЯ])/g, "");
}

/** Разбивает утверждённый текст клиента на слова, нормализуя длинные тире и удаляя знаки ударений. */
export function tokenizeScript(scriptText) {
  const cleaned = sanitizeDashes(stripStressMarks(scriptText)).replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  return cleaned.split(" ").filter(Boolean);
}

/** Проверяет, какой бэкенд выравнивания доступен в текущем окружении. */
export async function detectAlignmentBackend() {
  if (process.env.WHISPERX_API_URL) {
    return { backend: "whisperx_remote", available: true, detail: process.env.WHISPERX_API_URL };
  }
  try {
    await execute("whisperx", ["--help"], { timeout: 5000 });
    return { backend: "whisperx_local", available: true, detail: "whisperx CLI" };
  } catch {
    // fallback check via python3
  }
  try {
    await execute("python3", ["-c", "import whisperx"], { timeout: 5000 });
    return { backend: "whisperx_local", available: true, detail: "python3 -m whisperx" };
  } catch {
    return {
      backend: "ffmpeg_speech_alignment_fallback",
      available: true,
      detail: "WhisperX не установлен локально; используется выравнивание по речевым сегментам FFmpeg",
    };
  }
}

/** Читает длительность аудио/видео файла через ffprobe. */
export async function probeAudioDuration(audioPath) {
  const { stdout } = await execute(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", audioPath],
    { timeout: 15_000 },
  );
  const sec = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(sec) || sec <= 0) {
    throw new Error(`Could not determine audio duration for ${audioPath}`);
  }
  return sec;
}

/** Определяет речевые сегменты аудио через ffmpeg silencedetect (сохраняя естественные паузы). */
export async function detectSpeechSegments(audioPath, durationSec) {
  const { stderr } = await execute(
    "ffmpeg",
    ["-hide_banner", "-i", audioPath, "-af", "silencedetect=noise=-32dB:d=0.22", "-f", "null", "-"],
    { timeout: 30_000, maxBuffer: 8 * 1024 * 1024 },
  ).catch((err) => ({ stderr: String(err.stderr ?? "") }));

  const silences = [];
  let currentStart = null;
  for (const line of String(stderr ?? "").split("\n")) {
    const startMatch = line.match(/silence_start:s*([0-9.]+)/);
    if (startMatch) {
      currentStart = Number.parseFloat(startMatch[1]);
    }
    const endMatch = line.match(/silence_end:s*([0-9.]+)/);
    if (endMatch) {
      const end = Number.parseFloat(endMatch[1]);
      const start = currentStart ?? 0;
      if (end > start) silences.push({ start, end });
      currentStart = null;
    }
  }
  if (currentStart !== null && durationSec > currentStart) {
    silences.push({ start: currentStart, end: durationSec });
  }

  const segments = [];
  let cursor = 0;
  for (const s of silences) {
    if (s.start > cursor + 0.05) {
      segments.push({ start: cursor, end: s.start });
    }
    cursor = Math.max(cursor, s.end);
  }
  if (durationSec > cursor + 0.05) {
    segments.push({ start: cursor, end: durationSec });
  }
  if (segments.length === 0) {
    segments.push({ start: 0, end: durationSec });
  }
  return segments;
}

/**
 * Распределяет утверждённые слова клиента по речевым сегментам с учётом веса каждого слова
 * (длина + пунктуационные паузы), гарантируя монотонность таймингов.
 */
export function distributeWordsAcrossSegments(words, segments) {
  if (!words.length) return [];
  const validSegments = segments.filter((s) => s.end > s.start + 0.01);
  if (!validSegments.length) return [];

  const totalSpeech = validSegments.reduce((acc, s) => acc + (s.end - s.start), 0);
  const weights = words.map((w) => {
    const alphaLen = Math.max(2, w.replace(/[^a-zA-Zа-яА-ЯёЁ0-9]/g, "").length);
    const pauseBonus = /[.!?…]$/.test(w) ? 2.5 : /[,;:]$/.test(w) ? 1.2 : 0;
    return alphaLen + pauseBonus;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  const mapSpeechOffsetToTime = (offset) => {
    let remaining = Math.max(0, Math.min(totalSpeech, offset));
    for (const seg of validSegments) {
      const len = seg.end - seg.start;
      if (remaining <= len + 1e-6) {
        return seg.start + Math.min(len, remaining);
      }
      remaining -= len;
    }
    return validSegments[validSegments.length - 1].end;
  };

  const result = [];
  let accWeight = 0;
  for (let i = 0; i < words.length; i += 1) {
    const startOffset = (accWeight / totalWeight) * totalSpeech;
    accWeight += weights[i];
    const endOffset = (accWeight / totalWeight) * totalSpeech;
    const start = round3(mapSpeechOffsetToTime(startOffset));
    const end = round3(Math.max(start + 0.06, mapSpeechOffsetToTime(endOffset)));
    result.push({ word: words[i], start, end });
  }
  return result;
}

/** Привязывает слова утверждённого текста к сырым пословным таймингам WhisperX, сохраняя текст клиента. */
export function mergeAlignedWordsWithScript(scriptWords, asrWords, durationSec) {
  if (!scriptWords.length) return [];
  if (!Array.isArray(asrWords) || asrWords.length === 0) {
    return distributeWordsAcrossSegments(scriptWords, [{ start: 0, end: durationSec }]);
  }
  const cleanAsr = asrWords
    .filter((w) => typeof w?.start === "number" && typeof w?.end === "number" && w.end >= w.start)
    .sort((a, b) => a.start - b.start);
  if (!cleanAsr.length) {
    return distributeWordsAcrossSegments(scriptWords, [{ start: 0, end: durationSec }]);
  }
  if (cleanAsr.length === scriptWords.length) {
    return scriptWords.map((word, idx) => ({
      word,
      start: round3(cleanAsr[idx].start),
      end: round3(Math.max(cleanAsr[idx].start + 0.05, cleanAsr[idx].end)),
    }));
  }
  // Пропорциональная проекция по индексам, если WhisperX склеил/разбил дефисные слова.
  const maxIdx = cleanAsr.length - 1;
  return scriptWords.map((word, idx) => {
    const pos = scriptWords.length === 1 ? 0 : (idx / (scriptWords.length - 1)) * maxIdx;
    const lo = Math.floor(pos);
    const hi = Math.min(maxIdx, Math.ceil(pos));
    const start = cleanAsr[lo].start;
    const end = Math.max(start + 0.05, cleanAsr[hi].end);
    return { word, start: round3(start), end: round3(end) };
  });
}

async function runLocalWhisperX(audioPath, language, workDir) {
  const outDir = join(workDir, "whisperx");
  await execute(
    "whisperx",
    [
      audioPath,
      "--language", language,
      "--output_format", "json",
      "--output_dir", outDir,
      "--compute_type", process.env.WHISPERX_COMPUTE_TYPE ?? "int8",
    ],
    { timeout: 180_000, maxBuffer: 16 * 1024 * 1024 },
  );
  const baseName = audioPath.split("/").pop().replace(/.[^.]+$/, "");
  const jsonText = await readFile(join(outDir, `${baseName}.json`), "utf8");
  const parsed = JSON.parse(jsonText);
  const words = [];
  for (const seg of parsed.segments ?? []) {
    for (const w of seg.words ?? []) {
      if (typeof w.start === "number" && typeof w.end === "number") {
        words.push({ word: String(w.word ?? ""), start: w.start, end: w.end });
      }
    }
  }
  return words;
}

/**
 * Выравнивает утверждённый scriptText по audioPath.
 * @returns {Promise<{ words: {word:string,start:number,end:number}[], durationSec: number, timing_source: string, segments: {start:number,end:number}[] }>}
 */
export async function alignScriptToAudio({
  audioPath,
  scriptText,
  language = "ru",
  workDir,
  whisperxUrl = process.env.WHISPERX_API_URL,
}) {
  const scriptWords = tokenizeScript(scriptText);
  const durationSec = await probeAudioDuration(audioPath);

  if (scriptWords.length === 0) {
    return { words: [], durationSec, timing_source: "empty_script", segments: [] };
  }

  // 1. Внешний WhisperX GPU-воркер (если настроен)
  if (whisperxUrl) {
    try {
      const audioBytes = await readFile(audioPath);
      const form = new FormData();
      form.append("audio", new Blob([audioBytes]), "voice.wav");
      form.append("script_text", scriptWords.join(" "));
      form.append("language", language);
      const res = await fetch(whisperxUrl, { method: "POST", body: form });
      if (res.ok) {
        const data = await res.json();
        const words = mergeAlignedWordsWithScript(scriptWords, data.words ?? [], durationSec);
        return { words, durationSec, timing_source: "whisperx_alignment_of_script", segments: [] };
      }
    } catch {
      // Переходим к локальному WhisperX или FFmpeg fallback
    }
  }

  // 2. Локальный WhisperX CLI (если установлен)
  if (workDir) {
    try {
      const asrWords = await runLocalWhisperX(audioPath, language, workDir);
      if (asrWords.length > 0) {
        const words = mergeAlignedWordsWithScript(scriptWords, asrWords, durationSec);
        return { words, durationSec, timing_source: "whisperx_alignment_of_script", segments: [] };
      }
    } catch {
      // Переходим к FFmpeg fallback
    }
  }

  // 3. Безопасный CPU-fallback: FFmpeg silencedetect + взвешенное выравнивание слов клиента
  const segments = await detectSpeechSegments(audioPath, durationSec);
  const words = distributeWordsAcrossSegments(scriptWords, segments);
  return {
    words,
    durationSec,
    timing_source: "ffmpeg_speech_alignment_fallback",
    segments,
  };
}
