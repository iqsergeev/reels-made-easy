import type { SubtitleSegment, SubtitleStyleId } from "./video-subtitles";

/**
 * Общие типы, валидация, расчёт стоимости и планировщик таймлайна для «Монтажа из твоих видео».
 * Чистый модуль без зависимостей от Node и браузера.
 */

export const MONTAGE_MODEL_ID = "video-montage";
export const MONTAGE_MAX_CLIPS = 10;
export const MONTAGE_MAX_CLIP_BYTES = 200 * 1024 * 1024; // 200 МБ на один клип
export const MONTAGE_MAX_CLIP_DURATION_SEC = 20 * 60; // 20 минут на один клип
export const MONTAGE_MAX_TOTAL_DURATION_SEC = 40 * 60; // 40 минут суммарно

export const MONTAGE_REEDIT_CREDITS = 2;
/** Обложка 3:4 к готовому монтажу. Подбор кадров бесплатный. */
export const MONTAGE_COVER_CREDITS = 1;
export const MONTAGE_COVER_TITLE_MAX = 90;

export type MontageMode = "retakes" | "story";
export type MontagePace = "calm" | "dynamic" | "fast";
export type MontageMusicMood = "none" | "upbeat" | "ambient" | "cinematic";
export type MontageJobStatus = "queued" | "processing" | "ready" | "failed";

export type MontageClipInput = {
  id: string;
  storagePath: string;
  fileName: string;
  durationSec: number;
  sizeBytes: number;
  order: number;
};

export type MontageBrief = {
  goal: string;
  mode: MontageMode;
  pace: MontagePace;
  firstPhrase: string;
  includeSubtitles: boolean;
  subtitleStyle: SubtitleStyleId;
  includeInserts: boolean;
  includeMusic: boolean;
  musicMood: MontageMusicMood;
  /** Пользователь явно включил свои субтитры поверх текста исходника. */
  subtitlesOverride?: boolean;
};

export type MontagePlanSegment = {
  clipIndex: number;
  startSec: number;
  endSec: number;
  text: string;
  isHighlight?: boolean;
};

export type MontageCoverCandidate = {
  sec: number;
  path: string;
};

export type MontageCover = {
  path: string;
  title: string;
  frameSec: number;
};

export type MontagePlan = {
  segments: MontagePlanSegment[];
  subtitles: SubtitleSegment[];
  totalDurationSec: number;
  summary: string;
  sourceTextDetected?: boolean;
  cover?: MontageCover | null;
  coverCandidates?: MontageCoverCandidate[];
};

export type MontagePriceBreakdown = {
  total: number;
  base: number;
  durationCredits: number;
  minutesCounted: number;
  subtitlesCredits: number;
  insertsCredits: number;
  musicCredits: number;
};

export type MontageJobSnapshot = {
  id: string;
  status: MontageJobStatus;
  stage: string;
  progress: number;
  creditsCharged: number;
  creditsRefunded: boolean;
  speechDetected: boolean;
  brief: MontageBrief;
  clips: MontageClipInput[];
  plan: MontagePlan | null;
  outputUrl: string | null;
  outputDurationSec: number | null;
  generatedContentId: string | null;
  trimStartSec: number;
  trimEndSec: number | null;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
  coverUrl: string | null;
  coverTitle: string | null;
  coverFrameSec: number | null;
  coverCandidates: Array<{ sec: number; url: string }>;
  defaultCoverTitle: string;
};

export const MONTAGE_SOURCE_TEXT_NOTICE = "В исходнике уже есть текст - свои субтитры выключил, можно включить";

export function resolveMontageSubtitles(brief: MontageBrief, sourceTextDetected: boolean): MontageBrief {
  if (sourceTextDetected && brief.includeSubtitles && !brief.subtitlesOverride) {
    return { ...brief, includeSubtitles: false };
  }
  return brief;
}

export const DEFAULT_MONTAGE_BRIEF: MontageBrief = {
  goal: "",
  mode: "retakes",
  pace: "dynamic",
  firstPhrase: "",
  includeSubtitles: true,
  subtitleStyle: "classic",
  includeInserts: true,
  includeMusic: true,
  musicMood: "upbeat",
};

export const MONTAGE_PACE_OPTIONS: readonly { id: MontagePace; label: string; hint: string }[] = [
  { id: "calm", label: "Спокойный", hint: "Мягкие паузы, ровный ритм" },
  { id: "dynamic", label: "Динамичный", hint: "Плотный монтаж для Reels" },
  { id: "fast", label: "Быстрый", hint: "Резкие склейки без пауз" },
] as const;

export const MONTAGE_MUSIC_OPTIONS: readonly { id: MontageMusicMood; label: string }[] = [
  { id: "upbeat", label: "Бодрый ритм" },
  { id: "ambient", label: "Мягкий фон" },
  { id: "cinematic", label: "Киношный" },
] as const;

/**
 * Прозрачный расчёт стоимости монтажа (x2 к себестоимости распознавания, анализа и рендера 1080x1920).
 * Показывается пользователю сразу до запуска и совпадает со списанием на сервере.
 */
export function estimateMontageCredits(input: {
  totalDurationSec: number;
  includeSubtitles: boolean;
  includeInserts: boolean;
  includeMusic: boolean;
}): MontagePriceBreakdown {
  const safeDur = Number.isFinite(input.totalDurationSec) && input.totalDurationSec > 0 ? input.totalDurationSec : 1;
  const minutesCounted = Math.max(1, Math.ceil(safeDur / 60));
  const base = 3;
  const durationCredits = minutesCounted * 2;
  const subtitlesCredits = input.includeSubtitles ? 1 : 0;
  const insertsCredits = input.includeInserts ? 2 : 0;
  const musicCredits = input.includeMusic ? 1 : 0;
  const total = Math.max(4, base + durationCredits + subtitlesCredits + insertsCredits + musicCredits);
  return {
    total,
    base,
    durationCredits,
    minutesCounted,
    subtitlesCredits,
    insertsCredits,
    musicCredits,
  };
}

export function estimateMontageReeditCredits(): number {
  return MONTAGE_REEDIT_CREDITS;
}

export function normalizeMontageBrief(raw: Partial<MontageBrief> | null | undefined): MontageBrief {
  const mode: MontageMode = raw?.mode === "story" ? "story" : "retakes";
  const pace: MontagePace = raw?.pace === "calm" || raw?.pace === "fast" ? raw.pace : "dynamic";
  const includeMusic = typeof raw?.includeMusic === "boolean" ? raw.includeMusic : DEFAULT_MONTAGE_BRIEF.includeMusic;
  const rawMood = raw?.musicMood;
  const musicMood: MontageMusicMood =
    !includeMusic
      ? "none"
      : rawMood === "ambient" || rawMood === "cinematic" || rawMood === "upbeat"
        ? rawMood
        : "upbeat";
  const rawStyle = raw?.subtitleStyle;
  const subtitleStyle: SubtitleStyleId =
    rawStyle === "pill" ||
    rawStyle === "bold" ||
    rawStyle === "minimal" ||
    rawStyle === "karaoke" ||
    rawStyle === "cinema"
      ? rawStyle
      : "classic";
  return {
    goal: String(raw?.goal ?? "").trim().slice(0, 240),
    mode,
    pace,
    firstPhrase: String(raw?.firstPhrase ?? "").trim().slice(0, 120),
    includeSubtitles: typeof raw?.includeSubtitles === "boolean" ? raw.includeSubtitles : true,
    subtitleStyle,
    includeInserts: typeof raw?.includeInserts === "boolean" ? raw.includeInserts : true,
    includeMusic,
    musicMood,
    ...(raw?.subtitlesOverride === true ? { subtitlesOverride: true } : {}),
  };
}

export function validateMontageClips(
  clips: readonly MontageClipInput[],
): { ok: true; totalDurationSec: number } | { ok: false; error: string } {
  if (!Array.isArray(clips) || clips.length === 0) {
    return { ok: false, error: "Загрузи хотя бы один ролик" };
  }
  if (clips.length > MONTAGE_MAX_CLIPS) {
    return { ok: false, error: `Можно загрузить не больше ${MONTAGE_MAX_CLIPS} роликов` };
  }
  let totalDurationSec = 0;
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i]!;
    if (!clip.storagePath || typeof clip.storagePath !== "string") {
      return { ok: false, error: `Не загружен клип #${i + 1}` };
    }
    if (clip.sizeBytes > MONTAGE_MAX_CLIP_BYTES) {
      return { ok: false, error: `Клип «${clip.fileName}» больше 200 МБ` };
    }
    const dur = Number(clip.durationSec);
    if (Number.isFinite(dur) && dur > MONTAGE_MAX_CLIP_DURATION_SEC) {
      return { ok: false, error: `Клип «${clip.fileName}» длиннее 20 минут` };
    }
    totalDurationSec += Number.isFinite(dur) && dur > 0 ? dur : 0;
  }
  if (totalDurationSec > MONTAGE_MAX_TOTAL_DURATION_SEC) {
    return { ok: false, error: "Общая длительность клипов превышает 40 минут" };
  }
  return { ok: true, totalDurationSec };
}

/**
 * План музыкального монтажа, когда в исходных клипах нет речи.
 * Нарезает каждый клип по ритму (pace) и распределяет текстовые титры по всей длине ролика.
 */
export function buildSilentMusicMontagePlan(
  clipDurations: readonly number[],
  brief: MontageBrief,
): MontagePlan {
  const cutLen = brief.pace === "fast" ? 2.2 : brief.pace === "calm" ? 4.2 : 3.0;
  const segments: MontagePlanSegment[] = [];

  // Если клипов несколько, берём динамичные фрагменты из каждого (до 2 проходов, чтобы ролик был живым и до ~25 сек)
  const maxTotalSec = brief.pace === "fast" ? 18 : brief.pace === "calm" ? 30 : 24;
  let timelineCursor = 0;

  for (let pass = 0; pass < 2 && timelineCursor < maxTotalSec; pass++) {
    for (let i = 0; i < clipDurations.length && timelineCursor < maxTotalSec; i++) {
      const dur = Math.max(0.5, Number(clipDurations[i]) || 3);
      if (pass === 0) {
        const len = Math.min(cutLen, dur, maxTotalSec - timelineCursor);
        if (len < 0.6) continue;
        // Берём фрагмент чуть отступая от самого начала, если клип длинный
        const startSec = dur > len + 1.2 ? 0.5 : 0;
        const endSec = Math.min(dur, startSec + len);
        segments.push({
          clipIndex: i,
          startSec: Number(startSec.toFixed(2)),
          endSec: Number(endSec.toFixed(2)),
          text: "",
          isHighlight: brief.includeInserts && i % 2 === 1,
        });
        timelineCursor += endSec - startSec;
      } else if (dur > cutLen * 1.8) {
        const startSec = Math.min(dur - 1.2, cutLen + 0.6);
        const len = Math.min(cutLen, dur - startSec, maxTotalSec - timelineCursor);
        if (len < 0.8) continue;
        const endSec = Math.min(dur, startSec + len);
        segments.push({
          clipIndex: i,
          startSec: Number(startSec.toFixed(2)),
          endSec: Number(endSec.toFixed(2)),
          text: "",
          isHighlight: brief.includeInserts && (i + pass) % 2 === 1,
        });
        timelineCursor += endSec - startSec;
      }
    }
  }

  if (segments.length === 0 && clipDurations.length > 0) {
    const dur = Math.max(1, Math.min(10, Number(clipDurations[0]) || 3));
    segments.push({ clipIndex: 0, startSec: 0, endSec: dur, text: "", isHighlight: false });
    timelineCursor = dur;
  }

  const totalDurationSec = Number(timelineCursor.toFixed(2));
  const subtitles: SubtitleSegment[] = [];

  // Если пользователь задал первую фразу или цель - делаем аккуратные титры по всей длине ролика
  const captions: string[] = [];
  if (brief.firstPhrase) captions.push(brief.firstPhrase);
  if (brief.goal && brief.goal.toLowerCase() !== brief.firstPhrase.toLowerCase()) {
    captions.push(brief.goal);
  }

  if (captions.length > 0 && totalDurationSec >= 1.5) {
    const sliceDur = totalDurationSec / captions.length;
    for (let i = 0; i < captions.length; i++) {
      const startSec = Number((i * sliceDur + 0.2).toFixed(2));
      const endSec = Number(Math.min(totalDurationSec - 0.1, (i + 1) * sliceDur - 0.15).toFixed(2));
      if (endSec > startSec + 0.4) {
        subtitles.push({
          id: `silent-${i + 1}`,
          startSec,
          endSec,
          text: captions[i]!,
        });
      }
    }
  }

  return {
    segments,
    subtitles,
    totalDurationSec,
    summary: "Речь не обнаружена - собран динамичный монтаж под музыку",
  };
}

/**
 * Сдвигает и обрезает субтитры при постредакторе (тримминг начала/конца ролика).
 */
export function trimSubtitlesForWindow(
  subtitles: readonly SubtitleSegment[],
  trimStartSec: number,
  trimEndSec: number | null,
): SubtitleSegment[] {
  const start = Math.max(0, Number.isFinite(trimStartSec) ? trimStartSec : 0);
  const end = trimEndSec !== null && Number.isFinite(trimEndSec) && trimEndSec > start ? trimEndSec : Infinity;
  const out: SubtitleSegment[] = [];
  for (const seg of subtitles) {
    if (seg.endSec <= start || seg.startSec >= end) continue;
    const newStart = Math.max(0, seg.startSec - start);
    const newEnd = Math.min(end - start, seg.endSec - start);
    if (newEnd - newStart < 0.08) continue;
    const words = seg.words
      ?.filter((w) => w.endSec > start && w.startSec < end)
      .map((w) => ({
        word: w.word,
        startSec: Number(Math.max(0, w.startSec - start).toFixed(3)),
        endSec: Number(Math.min(end - start, w.endSec - start).toFixed(3)),
      }));
    out.push({
      id: seg.id,
      startSec: Number(newStart.toFixed(3)),
      endSec: Number(newEnd.toFixed(3)),
      text: seg.text,
      ...(words && words.length > 0 ? { words } : {}),
    });
  }
  return out;
}

export function formatMontageDuration(sec: number): string {
  const safe = Number.isFinite(sec) && sec > 0 ? Math.round(sec) : 0;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Заголовок обложки по умолчанию: первая фраза, иначе первая реплика монтажа, иначе цель. */
export function defaultMontageCoverTitle(
  brief: Pick<MontageBrief, "firstPhrase" | "goal">,
  plan: Pick<MontagePlan, "segments" | "subtitles"> | null | undefined,
): string {
  const clean = (value: string | undefined | null) => (value ?? "").replace(/\s+/g, " ").trim();
  const candidates = [
    clean(brief.firstPhrase),
    clean(plan?.subtitles?.find((s) => clean(s.text))?.text),
    clean(plan?.segments?.find((s) => clean(s.text))?.text),
    clean(brief.goal),
  ];
  const picked = candidates.find((c) => c.length > 0) ?? "Мой ролик";
  return picked.slice(0, MONTAGE_COVER_TITLE_MAX);
}

export function normalizeMontageCoverTitle(raw: unknown, fallback: string): string {
  const text = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  return (text || fallback).slice(0, MONTAGE_COVER_TITLE_MAX);
}
