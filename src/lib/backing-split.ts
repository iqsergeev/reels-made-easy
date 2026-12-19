/**
 * Длинную подложку режем на куски до 15 секунд. Короткий хвост оставляем как есть:
 * загрузку не отклоняем. Лимит бесплатных подложек учитывает вызывающий код.
 */
import { BACKING_MAX_SEC, mp4DurationSec, sliceMp4 } from "./mp4-trim";
import { probeVideoDuration } from "./video-preview";

export const BACKING_SPLIT_SEC = BACKING_MAX_SEC;

export type BackingSegmentPlan = { startSec: number; endSec: number; durationSec: number };

/** План нарезки: ролик до 15 с остаётся одним куском, длиннее - шаги по 15 с. */
export function planBackingSegments(durationSec: number, maxSec = BACKING_SPLIT_SEC): BackingSegmentPlan[] {
  if (!(durationSec > 0) || !Number.isFinite(durationSec)) return [];
  if (durationSec <= maxSec + 0.05) {
    return [{ startSec: 0, endSec: durationSec, durationSec }];
  }
  const out: BackingSegmentPlan[] = [];
  let start = 0;
  while (start < durationSec - 0.05) {
    const end = Math.min(durationSec, start + maxSec);
    out.push({ startSec: start, endSec: end, durationSec: end - start });
    start = end;
  }
  return out;
}

export type SplitBackingResult = {
  files: File[];
  split: boolean;
  originalSec: number | null;
  planned: number;
  kept: number;
  skipped: number;
};

type Probe = (file: Blob) => Promise<number | "error" | null>;

function renamePart(file: File, index: number, total: number): string {
  if (total <= 1) return file.name;
  const dot = file.name.lastIndexOf(".");
  const base = dot > 0 ? file.name.slice(0, dot) : file.name;
  const ext = dot > 0 ? file.name.slice(dot) : ".mp4";
  return `${base}-${index + 1}${ext}`;
}

/**
 * Режет файл на подложки до 15 секунд. `maxParts` ограничивает число кусков
 * оставшимся лимитом. Если нарезка не удалась, возвращаем исходник одним файлом.
 */
export async function splitBackingFile(
  file: File,
  opts: { maxParts?: number; probe?: Probe } = {},
): Promise<SplitBackingResult> {
  const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|m4v)$/i.test(file.name);
  if (!isVideo) {
    return { files: [file], split: false, originalSec: null, planned: 1, kept: 1, skipped: 0 };
  }
  const boxed = await mp4DurationSec(file);
  let duration = boxed;
  if (duration == null) {
    try {
      const probed = await (opts.probe ?? probeVideoDuration)(file);
      if (typeof probed === "number") duration = probed;
    } catch {
      duration = null;
    }
  }
  if (duration == null || duration <= BACKING_SPLIT_SEC + 0.05) {
    return { files: [file], split: false, originalSec: duration, planned: 1, kept: 1, skipped: 0 };
  }
  const plan = planBackingSegments(duration);
  const maxParts = opts.maxParts == null ? plan.length : Math.max(0, Math.floor(opts.maxParts));
  const take = plan.slice(0, maxParts);
  if (!take.length) {
    return { files: [], split: true, originalSec: duration, planned: plan.length, kept: 0, skipped: plan.length };
  }
  const files: File[] = [];
  for (let i = 0; i < take.length; i++) {
    const part = take[i]!;
    const cut = await sliceMp4(file, part.startSec, part.endSec);
    if (!cut) {
      if (i === 0) {
        return { files: [file], split: false, originalSec: duration, planned: plan.length, kept: 1, skipped: 0 };
      }
      break;
    }
    files.push(
      new File([cut.blob], renamePart(file, i, take.length), {
        type: file.type || "video/mp4",
        lastModified: file.lastModified,
      }),
    );
  }
  if (!files.length) {
    return { files: [file], split: false, originalSec: duration, planned: plan.length, kept: 1, skipped: 0 };
  }
  return {
    files,
    split: files.length > 1 || plan.length > 1,
    originalSec: duration,
    planned: plan.length,
    kept: files.length,
    skipped: Math.max(0, plan.length - files.length),
  };
}

export function splitProgressText(
  args: { current: number; total: number; kept: number; skipped: number },
  lang: "ru" | "en" = "ru",
): string {
  if (lang === "en") {
    const extra = args.skipped > 0 ? ` ${args.skipped} extra parts skipped because of the free limit.` : "";
    return `Splitting a long clip into ${args.total} backgrounds: ${args.current} of ${args.total}.${extra}`;
  }
  const extra = args.skipped > 0 ? ` Лишние ${args.skipped} не взяли: упёрлись в бесплатный лимит.` : "";
  return `Режу длинное видео на подложки: ${args.current} из ${args.total}.${extra}`;
}

export function splitResultText(
  args: { kept: number; planned: number; skipped: number },
  lang: "ru" | "en" = "ru",
): string {
  if (lang === "en") {
    if (args.skipped > 0) {
      return `Saved ${args.kept} of ${args.planned} backgrounds. The rest need a subscription.`;
    }
    return `Saved ${args.kept} backgrounds from the long clip.`;
  }
  if (args.skipped > 0) {
    return `Сохранил ${args.kept} из ${args.planned} подложек. Остальные - по подписке.`;
  }
  return `Сохранил ${args.kept} подложки из длинного видео.`;
}
