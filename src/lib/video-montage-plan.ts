import type { SubtitleSegment, SubtitleWord } from "./video-subtitles";
import type { MontageBrief, MontagePlan, MontagePlanSegment } from "./video-montage";

export const MONTAGE_WORD_PADDING_SEC = 0.15;
const FINAL_TAIL_SEC = 0.5;
const FPS = 30;

export type SpeechMontageClip = {
  clipIndex: number;
  durationSec: number;
  hasSpeech: boolean;
  text: string;
  segments: SubtitleSegment[];
  silences: Array<{ start: number; end: number }>;
  sceneChanges?: number[];
};

type Range = { start: number; end: number };
type Unit = {
  id: number;
  clipIndex: number;
  start: number;
  end: number;
  segmentIndex: number;
  text: string;
  words: SubtitleWord[];
};

const round = (n: number) => Number(n.toFixed(3));
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function montageTokens(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/ё/g, "е")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function lcs(a: readonly string[], b: readonly string[]): number {
  let prev = new Uint16Array(b.length + 1);
  let next = new Uint16Array(b.length + 1);
  for (let i = 0; i < a.length; i++) {
    next[0] = 0;
    for (let j = 0; j < b.length; j++) {
      next[j + 1] = a[i] === b[j] ? (prev[j] ?? 0) + 1 : Math.max(prev[j + 1] ?? 0, next[j] ?? 0);
    }
    [prev, next] = [next, prev];
  }
  return prev[b.length] ?? 0;
}

export function montageTranscriptSimilarity(a: string, b: string): number {
  const x = montageTokens(a);
  const y = montageTokens(b);
  if (!x.length || !y.length) return 0;
  if (x.join(" ") === y.join(" ")) return 1;
  const longest = Math.max(x.length, y.length);
  if (x.length * y.length > 4_000_000 || longest > 65000) {
    // Для очень длинных расшифровок не удаляем содержимое без уверенного совпадения.
    return 0;
  }
  return lcs(x, y) / longest;
}

const NEGATIONS = new Set([
  "не",
  "нет",
  "ни",
  "без",
  "нельзя",
  "никогда",
  "никто",
  "ничего",
  "not",
  "no",
  "never",
  "without",
  "don",
  "dont",
  "doesn",
  "didn",
  "isn",
  "aren",
  "can",
  "t",
]);

export function areMontageRetakes(a: string, b: string): boolean {
  const x = montageTokens(a);
  const y = montageTokens(b);
  if (x.length < 3 || y.length < 3) return false;
  if (Math.min(x.length, y.length) / Math.max(x.length, y.length) < 0.82) return false;
  const marks = (v: string[]) => v.filter((w) => NEGATIONS.has(w) || /\p{N}/u.test(w)).join(" ");
  if (marks(x) !== marks(y)) return false;
  return montageTranscriptSimilarity(a, b) >= 0.85;
}

/** Каждое распознанное слово относится только к одному фрагменту. */
export function assignMontageWords(
  segments: readonly SubtitleSegment[],
  words: readonly SubtitleWord[],
): SubtitleSegment[] {
  const result = segments.map((s) => ({ ...s, words: [] as SubtitleWord[] }));
  if (!result.length) return result;
  for (const w of words) {
    const mid = (w.startSec + w.endSec) / 2;
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < result.length; i++) {
      const s = result[i]!;
      const distance = mid < s.startSec ? s.startSec - mid : mid > s.endSec ? mid - s.endSec : 0;
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    }
    const s = result[best]!;
    s.words.push({ ...w });
    s.startSec = Math.min(s.startSec, w.startSec);
    s.endSec = Math.max(s.endSec, w.endSec);
  }
  return result.map((s) => {
    if (s.words.length) return s;
    const { words: _words, ...rest } = s;
    return rest;
  });
}

function overlap(a: number, b: number, c: number, d: number): number {
  return Math.max(0, Math.min(b, d) - Math.max(a, c));
}

function silentDuration(clip: SpeechMontageClip, start: number, end: number): number {
  if (end <= start) return 0;
  return Math.min(
    end - start,
    clip.silences.reduce((sum, s) => sum + overlap(start, end, s.start, s.end), 0),
  );
}

function isSilentPause(clip: SpeechMontageClip, start: number, end: number): boolean {
  return end > start && silentDuration(clip, start, end) >= (end - start) * 0.7;
}

function hasSceneChange(clip: SpeechMontageClip, start: number, end: number): boolean {
  return (clip.sceneChanges ?? []).some((t) => t >= start && t <= end);
}

/** Длинный участок без речи с музыкой или сменой кадров сохраняем как отдельную сцену. */
function isVisualContinuation(clip: SpeechMontageClip, start: number, end: number): boolean {
  if (end - start < 1.2) return false;
  if (hasSceneChange(clip, Math.max(0, start - 0.25), end)) return true;
  return end - start - silentDuration(clip, start, end) >= 1.2;
}

export type MontageSelectionHints = {
  keep?: number[];
  highlights?: number[];
};

export function buildSpeechTimeline(
  clips: readonly SpeechMontageClip[],
  brief: MontageBrief,
  hints: MontageSelectionHints = {},
): MontagePlan {
  const pad = brief.pace === "calm" ? 0.3 : 0.15;
  const pauseThreshold = brief.pace === "fast" ? 0.65 : brief.pace === "calm" ? 1.2 : 0.8;
  const preferred = new Set(hints.keep ?? []);
  const highlighted = new Set(hints.highlights ?? []);
  const unitsByClip: Unit[][] = [];
  let segmentId = 0;
  let unitId = 0;

  for (const clip of clips) {
    const units: Unit[] = [];
    if (clip.hasSpeech) {
      for (const seg of clip.segments) {
        const id = segmentId++;
        const words = (seg.words ?? []).filter(
          (w) => w.endSec > 0 && w.startSec < clip.durationSec,
        );
        const start = clamp(
          Math.min(seg.startSec, ...words.map((w) => w.startSec)),
          0,
          clip.durationSec,
        );
        const end = clamp(
          Math.max(seg.endSec, ...words.map((w) => w.endSec)),
          start,
          clip.durationSec,
        );
        if (end <= start) continue;
        const tokens = seg.text.trim().split(/\s+/);
        const aligned = tokens.length === words.length;

        let groupStart = 0;
        const groups: Array<{ from: number; to: number }> = [];
        for (let i = 1; i < words.length; i++) {
          const prev = words[i - 1]!;
          const cur = words[i]!;
          if (
            cur.startSec - prev.endSec >= pauseThreshold &&
            isSilentPause(clip, prev.endSec, cur.startSec)
          ) {
            groups.push({ from: groupStart, to: i });
            groupStart = i;
          }
        }
        if (!groups.length || !aligned) {
          units.push({
            id: unitId++,
            clipIndex: clip.clipIndex,
            start,
            end,
            segmentIndex: id,
            text: seg.text,
            words,
          });
          continue;
        }
        groups.push({ from: groupStart, to: words.length });
        for (const g of groups) {
          const part = words.slice(g.from, g.to);
          units.push({
            id: unitId++,
            clipIndex: clip.clipIndex,
            start: g.from === 0 ? start : part[0]!.startSec,
            end: g.to === words.length ? end : part[part.length - 1]!.endSec,
            segmentIndex: id,
            text: tokens.slice(g.from, g.to).join(" "),
            words: part,
          });
        }
      }
    }
    units.sort((a, b) => a.start - b.start);
    unitsByClip.push(units);
  }

  const droppedClips = new Set<number>();
  const dropped = new Set<number>();
  const preference = (units: Unit[]) =>
    units.length ? units.filter((u) => preferred.has(u.segmentIndex)).length / units.length : 0;

  if (brief.mode === "retakes") {
    for (let j = 0; j < clips.length; j++) {
      if (!clips[j]!.hasSpeech) continue;
      for (let i = 0; i < j; i++) {
        if (droppedClips.has(i) || !clips[i]!.hasSpeech) continue;
        if (!areMontageRetakes(clips[i]!.text, clips[j]!.text)) continue;
        // При одинаковой оценке оставляем более поздний дубль.
        if (preference(unitsByClip[i]!) > preference(unitsByClip[j]!)) droppedClips.add(j);
        else droppedClips.add(i);
        break;
      }
    }

    const kept: Unit[] = [];
    for (let ci = 0; ci < clips.length; ci++) {
      if (droppedClips.has(ci)) continue;
      const units = unitsByClip[ci]!;
      for (let ui = 0; ui < units.length; ui++) {
        const u = units[ui]!;
        // Ищем повтор одной фразы или той же фразы, разбитой распознаванием иначе.
        let removed = false;
        for (let len = Math.min(3, units.length - ui); len >= 1 && !removed; len--) {
          const group = units.slice(ui, ui + len);
          const text = group.map((x) => x.text).join(" ");
          for (let k = kept.length - 1; k >= 0 && !removed; k--) {
            for (let m = 1; m <= 3 && k - m + 1 >= 0; m++) {
              const prevGroup = kept.slice(k - m + 1, k + 1);
              const first = prevGroup[0]!;
              if (prevGroup.some((p) => p.clipIndex !== first.clipIndex)) continue;
              if (prevGroup.some((p, idx) => idx > 0 && p.id !== prevGroup[idx - 1]!.id + 1))
                continue;
              // Внутри одного клипа убираем только повтор, сказанный сразу после предыдущей попытки.
              if (first.clipIndex === u.clipIndex) {
                const last = prevGroup[prevGroup.length - 1]!;
                if (u.id - last.id > 3) continue;
              }
              const prevText = prevGroup.map((p) => p.text).join(" ");
              if (!areMontageRetakes(prevText, text)) continue;
              if (preference(prevGroup) > preference(group)) {
                group.forEach((p) => dropped.add(p.id));
              } else {
                prevGroup.forEach((p) => dropped.add(p.id));
                kept.splice(k - m + 1, m);
                kept.push(...group);
              }
              ui += len - 1;
              removed = true;
              break;
            }
          }
        }
        if (!removed) kept.push(u);
      }
    }
  }

  type Interval = Range & { units: Unit[] };
  const planSegments: MontagePlanSegment[] = [];
  const subtitles: SubtitleSegment[] = [];
  let cursorFrames = 0;

  const allUnits = unitsByClip
    .flat()
    .filter(
      (u) =>
        !dropped.has(u.id) &&
        !droppedClips.has(clips.findIndex((c) => c.clipIndex === u.clipIndex)),
    );
  const highlightUnit = (u: Unit): boolean => {
    if (!brief.includeInserts) return false;
    if (highlighted.size) return highlighted.has(u.segmentIndex);
    return allUnits.indexOf(u) % 2 === 1;
  };

  for (let ci = 0; ci < clips.length; ci++) {
    if (droppedClips.has(ci)) continue;
    const clip = clips[ci]!;
    const duration = clip.durationSec;
    const units = unitsByClip[ci]!;
    let intervals: Interval[] = [];

    if (!clip.hasSpeech || !units.length) {
      // Клип без речи в смешанном монтаже тоже остаётся в ролике.
      intervals.push({ start: 0, end: duration, units: [] });
    } else {
      const cuts: Range[] = [];
      const boundary = (a: Unit, b: Unit) => clamp((a.end + b.start) / 2, 0, duration);

      // Удаляем только подтверждённые повторы.
      for (let i = 0; i < units.length; i++) {
        if (!dropped.has(units[i]!.id)) continue;
        let j = i;
        while (j + 1 < units.length && dropped.has(units[j + 1]!.id)) j++;
        const first = units[i]!;
        const last = units[j]!;
        const prev = units[i - 1];
        const next = units[j + 1];

        let from: number;
        if (prev) {
          from = Math.min(boundary(prev, first), prev.end + pad);
          // Если между фразами остаётся смысловая сцена, не удаляем её вместе с повтором.
          if (isVisualContinuation(clip, prev.end, first.start))
            from = Math.max(prev.end, first.start - 0.05);
        } else {
          from = isVisualContinuation(clip, 0, first.start) ? Math.max(0, first.start - 0.05) : 0;
        }

        let to: number;
        if (next) {
          to = Math.max(boundary(last, next), next.start - pad);
          if (isVisualContinuation(clip, last.end, next.start))
            to = Math.min(next.start, last.end + 0.05);
        } else {
          to = isVisualContinuation(clip, last.end, duration)
            ? Math.min(duration, last.end + 0.05)
            : duration;
        }
        if (to > from) cuts.push({ start: from, end: to });
        i = j;
      }

      const first = units[0]!;
      if (
        !dropped.has(first.id) &&
        first.start > 0.6 &&
        !isVisualContinuation(clip, 0, first.start) &&
        isSilentPause(clip, 0, first.start)
      ) {
        cuts.push({ start: 0, end: Math.max(0, first.start - pad) });
      }

      for (let i = 0; i + 1 < units.length; i++) {
        const a = units[i]!;
        const b = units[i + 1]!;
        if (dropped.has(a.id) || dropped.has(b.id)) continue;
        const gap = b.start - a.end;
        if (gap < pauseThreshold || !isSilentPause(clip, a.end, b.start)) continue;
        if (
          isVisualContinuation(clip, a.end + 0.3, b.start) &&
          hasSceneChange(clip, a.end, b.start)
        )
          continue;
        const from = a.end + pad;
        const to = b.start - pad;
        if (to - from >= 0.15) cuts.push({ start: from, end: to });
      }

      const last = units[units.length - 1]!;
      if (!dropped.has(last.id)) {
        const remaining = duration - last.end;
        if (
          remaining > 1.2 &&
          !isVisualContinuation(clip, last.end, duration) &&
          isSilentPause(clip, last.end, duration)
        ) {
          cuts.push({
            start: Math.min(duration, last.end + Math.max(FINAL_TAIL_SEC, pad)),
            end: duration,
          });
        } else if (
          remaining > 1.2 &&
          !isVisualContinuation(clip, last.end, duration) &&
          clip.silences.length
        ) {
          // Небольшая часть остатка может быть слышна; оставляем её и короткий хвост.
          const tail = clip.silences.find((s) => s.end >= duration - 0.1 && s.start >= last.end);
          if (tail && duration - tail.start > 1.2) {
            cuts.push({
              start: Math.min(duration, Math.max(last.end + FINAL_TAIL_SEC, tail.start + 0.3)),
              end: duration,
            });
          }
        }
      }

      cuts.sort((a, b) => a.start - b.start);
      let pos = 0;
      const keptRanges: Range[] = [];
      for (const cut of cuts) {
        if (cut.start > pos + 0.001) keptRanges.push({ start: pos, end: cut.start });
        pos = Math.max(pos, cut.end);
      }
      if (pos < duration - 0.001) keptRanges.push({ start: pos, end: duration });

      intervals = keptRanges.map((r) => ({
        ...r,
        units: units.filter((u) => {
          if (dropped.has(u.id)) return false;
          const mid = (u.start + u.end) / 2;
          return mid >= r.start && mid < r.end + (r.end >= duration - 0.001 ? 0.001 : 0);
        }),
      }));
    }

    // Выделяем акценты, разделяя непрерывный интервал только между фразами.
    const pieces: Array<Interval & { highlight: boolean }> = [];
    for (const interval of intervals) {
      if (!interval.units.length) {
        pieces.push({ ...interval, highlight: brief.includeInserts && ci % 2 === 1 });
        continue;
      }
      let start = interval.start;
      let current: Unit[] = [interval.units[0]!];
      let highlight = highlightUnit(interval.units[0]!);
      for (let i = 1; i < interval.units.length; i++) {
        const prev = interval.units[i - 1]!;
        const u = interval.units[i]!;
        const nextHighlight = highlightUnit(u);
        const split = (prev.end + u.start) / 2;
        if (
          nextHighlight !== highlight &&
          split > start + 0.25 &&
          interval.end - split > 0.25 &&
          prev.end <= u.start
        ) {
          pieces.push({ start, end: split, units: current, highlight });
          start = split;
          current = [];
          highlight = nextHighlight;
        }
        current.push(u);
      }
      const lastUnit = current[current.length - 1];
      const tailStart = lastUnit ? lastUnit.end + FINAL_TAIL_SEC : interval.end;
      if (highlight && lastUnit && interval.end - lastUnit.end > 1.5 && tailStart > start + 0.25) {
        // Приближение действует на выбранную фразу, последующие сцены остаются без приближения.
        pieces.push({ start, end: tailStart, units: current, highlight });
        pieces.push({ start: tailStart, end: interval.end, units: [], highlight: false });
      } else {
        pieces.push({ start, end: interval.end, units: current, highlight });
      }
    }

    // Синхронизируем каждый фрагмент с кадрами 30 fps.
    for (let pi = 0; pi < pieces.length; pi++) {
      const p = pieces[pi]!;
      const start = p.start;
      let frames = Math.max(1, Math.ceil((p.end - start) * FPS - 0.001));
      const next = pieces[pi + 1];
      const continuous = next && Math.abs(next.start - p.end) < 0.002;
      if (continuous && next) {
        // Округляем границу внутри фразы к ближайшему кадру, не создавая наложения.
        const aligned = Math.max(1, Math.round((p.end - start) * FPS));
        const alignedEnd = start + aligned / FPS;
        if (alignedEnd < next.end) {
          frames = aligned;
          next.start = alignedEnd;
        }
      }
      if (duration - p.end < 0.001 && (p.end - start) * FPS < frames) {
        // Небольшой недостаток в конце дополняется последним кадром и тишиной при рендере.
      }
      const dur = frames / FPS;
      const base = cursorFrames / FPS;
      planSegments.push({
        clipIndex: clip.clipIndex,
        startSec: round(start),
        endSec: round(start + dur),
        text: p.units.map((u) => u.text).join(" "),
        isHighlight: p.highlight,
      });

      for (const u of p.units) {
        const subStart = clamp(u.start - start, 0, dur);
        const subEnd = clamp(Math.max(u.end, u.start + 0.08) - start, subStart, dur);
        const words = u.words
          .filter((w) => w.endSec > start && w.startSec < start + dur)
          .map((w) => ({
            word: w.word,
            startSec: round(base + clamp(w.startSec - start, 0, dur)),
            endSec: round(
              base + clamp(Math.max(w.endSec, w.startSec + 0.04) - start, subStart, dur),
            ),
          }));
        // Точные границы произнесённых слов: небольшой запас до начала не выводим как субтитр.
        const ws = words.length ? Math.min(base + subStart, words[0]!.startSec) : base + subStart;
        const we = words.length
          ? Math.max(base + subEnd, words[words.length - 1]!.endSec)
          : base + subEnd;
        subtitles.push({
          id: `m-${subtitles.length + 1}`,
          startSec: round(ws),
          endSec: round(Math.min(base + dur, we)),
          text: u.text,
          ...(words.length ? { words } : {}),
        });
      }
      cursorFrames += frames;
    }
  }

  subtitles.sort((a, b) => a.startSec - b.startSec);
  for (let i = 0; i + 1 < subtitles.length; i++) {
    const cur = subtitles[i]!;
    const next = subtitles[i + 1]!;
    if (cur.endSec > next.startSec && next.startSec > cur.startSec) {
      cur.endSec = next.startSec;
      if (cur.words) {
        cur.words = cur.words
          .filter((w) => w.startSec < cur.endSec)
          .map((w) => ({ ...w, endSec: Math.min(w.endSec, cur.endSec) }));
      }
    }
  }

  const removedAny = dropped.size > 0 || droppedClips.size > 0;
  return {
    segments: planSegments,
    subtitles,
    totalDurationSec: round(cursorFrames / FPS),
    summary: removedAny
      ? "Выбраны лучшие дубли и вырезаны паузы"
      : "Сохранены все фразы и собраны сцены ролика",
  };
}
