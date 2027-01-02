import { describe, expect, it } from "vitest";
import {
  areMontageRetakes,
  assignMontageWords,
  buildSpeechTimeline,
  type SpeechMontageClip,
} from "@/lib/video-montage-plan";
import {
  buildSilentMusicMontagePlan,
  DEFAULT_MONTAGE_BRIEF,
  normalizeMontageBrief,
  resolveMontageSubtitles,
} from "@/lib/video-montage";
import { buildAssSubtitles } from "@/lib/video-subtitles";
import { deduplicateMontageAss } from "@/lib/video-montage-captions";
import { frameHasCaptionPattern, ocrTsvHasCaption } from "@/lib/video-montage-text.server";

const brief = { ...DEFAULT_MONTAGE_BRIEF, includeInserts: false };

function clip(
  index: number,
  duration: number,
  parts: Array<[number, number, string]>,
  silences: Array<[number, number]> = [],
): SpeechMontageClip {
  const segments = parts.map(([startSec, endSec, text], i) => {
    const tokens = text.split(" ");
    const step = (endSec - startSec) / tokens.length;
    return {
      id: String(i),
      startSec,
      endSec,
      text,
      words: tokens.map((word, j) => ({
        word,
        startSec: startSec + j * step,
        endSec: startSec + (j + 1) * step,
      })),
    };
  });
  return {
    clipIndex: index,
    durationSec: duration,
    hasSpeech: true,
    text: parts.map((p) => p[2]).join(" "),
    segments,
    silences: silences.map(([start, end]) => ({ start, end })),
  };
}

describe("монтаж: сохранение речи и склейки", () => {
  it("сохраняет разные фразы и финальную сцену, даже если модель предложила удалить их", () => {
    const c = clip(
      0,
      15.5,
      [
        [0, 4.9, "Just a quick catch up in the car"],
        [4.9, 6.28, "that makes the ride feel shorter"],
      ],
      [[12.48, 15.5]],
    );
    c.sceneChanges = [6.2, 11];
    const plan = buildSpeechTimeline([c], brief, { keep: [0] });
    expect(plan.totalDurationSec).toBeCloseTo(15.5, 1);
    expect(plan.segments).toHaveLength(1);
    expect(plan.subtitles.map((s) => s.text).join(" ")).toBe(c.text);
  });

  it("сохраняет продолжение видео с музыкой после речи", () => {
    const c = clip(0, 12, [[0, 3, "Сегодня покажем новый продукт"]], [[10, 12]]);
    const plan = buildSpeechTimeline([c], brief);
    expect(plan.totalDurationSec).toBeCloseTo(12, 1);
  });

  it("вырезает только тихие паузы и оставляет запас вокруг слов и последней фразы", () => {
    const c = clip(
      0,
      12,
      [
        [1, 3, "Первая законченная фраза"],
        [5, 7, "Вторая законченная фраза"],
      ],
      [
        [0, 1],
        [3, 5],
        [7, 12],
      ],
    );
    const plan = buildSpeechTimeline([c], { ...brief, pace: "fast" });
    expect(plan.segments).toHaveLength(2);
    expect(plan.segments[0]!.startSec).toBeLessThanOrEqual(0.85);
    expect(plan.segments[0]!.endSec).toBeGreaterThanOrEqual(3.15);
    expect(plan.segments[1]!.startSec).toBeLessThanOrEqual(4.85);
    expect(plan.segments[1]!.endSec).toBeGreaterThanOrEqual(7.5);
    expect(plan.segments[1]!.endSec).toBeLessThan(8);
    for (const seg of c.segments) {
      for (const w of seg.words ?? []) {
        expect(plan.segments.some((s) => s.startSec <= w.startSec && s.endSec >= w.endSec)).toBe(
          true,
        );
      }
    }
  });

  it("объединяет соседние фрагменты без повторения звука и изображения", () => {
    const c = clip(0, 4, [
      [0.1, 2, "Начало одной общей фразы"],
      [2, 4, "и её завершение здесь"],
    ]);
    const plan = buildSpeechTimeline([c], { ...brief, includeInserts: true }, { highlights: [1] });
    expect(plan.segments[0]!.startSec).toBe(0);
    for (let i = 1; i < plan.segments.length; i++) {
      expect(plan.segments[i]!.startSec).toBeCloseTo(plan.segments[i - 1]!.endSec, 2);
    }
    expect(plan.totalDurationSec).toBeCloseTo(4, 1);
  });

  it("удаляет только подтверждённые дубли одинакового текста", () => {
    const a = clip(0, 4, [[0, 4, "Сегодня мы расскажем о новом продукте"]]);
    const b = clip(1, 4, [[0, 4, "Сегодня мы расскажем о новом продукте!"]]);
    const c = clip(2, 4, [[0, 4, "Завтра поедем отдыхать на море"]]);
    const plan = buildSpeechTimeline([a, b, c], brief, { keep: [0, 2] });
    expect([...new Set(plan.segments.map((s) => s.clipIndex))]).toEqual([0, 2]);

    const story = buildSpeechTimeline([a, b, c], { ...brief, mode: "story" });
    expect([...new Set(story.segments.map((s) => s.clipIndex))]).toEqual([0, 1, 2]);
  });

  it("убирает повтор внутри одного ролика, не восстанавливая его как паузу", () => {
    const c = clip(0, 9, [
      [0, 3, "Сегодня мы расскажем о новом продукте"],
      [3, 6, "Сегодня мы расскажем о новом продукте"],
      [6, 9, "Подписывайся на наш канал"],
    ]);
    const plan = buildSpeechTimeline([c], brief);
    expect(plan.totalDurationSec).toBeCloseTo(6, 0);
    expect(plan.subtitles.filter((s) => s.text.startsWith("Сегодня"))).toHaveLength(1);
    expect(plan.subtitles.at(-1)!.text).toBe("Подписывайся на наш канал");
  });

  it("сохраняет сомнительные совпадения и фразы с разным смыслом", () => {
    expect(
      areMontageRetakes(
        "Мы будем запускать этот новый продукт",
        "Мы не будем запускать этот новый продукт",
      ),
    ).toBe(false);
    expect(
      areMontageRetakes("Сегодня я расскажу про продажи", "Сегодня я расскажу про команду"),
    ).toBe(false);
    expect(
      areMontageRetakes("Сегодня я расскажу", "Сегодня я расскажу про продажи и маркетинг"),
    ).toBe(false);
    expect(areMontageRetakes("Привет друзья", "Привет друзья")).toBe(false);
    expect(areMontageRetakes("Привет, мои дорогие друзья!", "привет мои дорогие друзья")).toBe(
      true,
    );
  });

  it("сохраняет клип без речи среди разговорных клипов", () => {
    const a = clip(0, 2, [[0, 2, "Начинаем нашу историю"]]);
    const b: SpeechMontageClip = {
      clipIndex: 1,
      durationSec: 3,
      hasSpeech: false,
      text: "",
      segments: [],
      silences: [],
    };
    const plan = buildSpeechTimeline([a, b], brief);
    expect(plan.segments.map((s) => s.clipIndex)).toEqual([0, 1]);
    expect(plan.totalDurationSec).toBeCloseTo(5, 1);
  });

  it("привязывает каждое слово к одному фрагменту и расширяет границы по словам", () => {
    const result = assignMontageWords(
      [
        { id: "1", startSec: 0, endSec: 1, text: "Привет" },
        { id: "2", startSec: 1, endSec: 2, text: "друзья" },
      ],
      [
        { word: "Привет", startSec: 0, endSec: 1.05 },
        { word: "друзья", startSec: 1.1, endSec: 2.2 },
      ],
    );
    expect(result.flatMap((s) => s.words ?? []).map((w) => w.word)).toEqual(["Привет", "друзья"]);
    expect(result[1]!.endSec).toBe(2.2);
  });
});

function seconds(t: string) {
  const [h, m, s] = t.split(":").map(Number);
  return (h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0);
}
function events(ass: string) {
  return ass
    .split(String.fromCharCode(10))
    .filter((l) => l.startsWith("Dialogue:"))
    .map((l) => {
      const p = l.split(",");
      return {
        start: seconds(p[1]!),
        end: seconds(p[2]!),
        style: p[3],
        text: p
          .slice(9)
          .join(",")
          .replace(/{[^}]*}/g, ""),
      };
    });
}

describe("монтаж: один слой субтитров", () => {
  it("не дублирует первую фразу в музыкальном монтаже", () => {
    const b = {
      ...brief,
      firstPhrase: "Как собрать ролик за минуту",
      goal: "Напиши ХОЧУ в директ",
    };
    const plan = buildSilentMusicMontagePlan([7.8, 6.8, 5.3], b);
    const ass = deduplicateMontageAss(
      buildAssSubtitles(plan.subtitles, "classic", {
        openingHook: { text: b.firstPhrase, durationSec: 2.6 },
      }),
    );
    const ev = events(ass);
    expect(ev.filter((e) => e.style === "Hook")).toHaveLength(1);
    expect(ev.some((e) => e.style === "Default" && e.start < 2.6)).toBe(false);
    expect(ev.some((e) => e.style === "Default" && e.text.includes("ХОЧУ"))).toBe(true);
  });

  it("убирает пересечения субтитров и сохраняет отдельный заголовок", () => {
    const ass = deduplicateMontageAss(
      buildAssSubtitles(
        [
          { id: "1", startSec: 0, endSec: 2, text: "Первая фраза" },
          { id: "2", startSec: 1, endSec: 3, text: "Вторая фраза" },
        ],
        "classic",
        { openingHook: { text: "Смотри до конца", durationSec: 2 } },
      ),
    );
    const sub = events(ass).filter((e) => e.style === "Default");
    expect(sub.length).toBeGreaterThan(0);
    for (let i = 1; i < sub.length; i++)
      expect(sub[i]!.start).toBeGreaterThanOrEqual(sub[i - 1]!.end);
    expect(events(ass).some((e) => e.style === "Hook")).toBe(true);
  });

  it("отключает субтитры при готовом тексте и разрешает явно включить их снова", () => {
    const disabled = resolveMontageSubtitles(brief, true);
    expect(disabled.includeSubtitles).toBe(false);
    const enabled = normalizeMontageBrief({
      ...disabled,
      includeSubtitles: true,
      subtitlesOverride: true,
    });
    expect(resolveMontageSubtitles(enabled, true).includeSubtitles).toBe(true);
    expect(resolveMontageSubtitles(brief, false).includeSubtitles).toBe(true);
    expect(
      resolveMontageSubtitles({ ...brief, includeSubtitles: false }, false).includeSubtitles,
    ).toBe(false);
  });

  it("распознаёт строку буквоподобных элементов и данные распознавания текста", () => {
    const w = 200,
      h = 200;
    const frame = new Uint8Array(w * h);
    expect(frameHasCaptionPattern(frame, w, h)).toBe(false);
    for (let letter = 0; letter < 8; letter++) {
      for (let y = 140; y < 156; y++) {
        for (let x = 0; x < 5; x++) frame[y * w + 30 + letter * 9 + x] = 255;
      }
    }
    expect(frameHasCaptionPattern(frame, w, h)).toBe(true);
    const row = (...values: string[]) => values.join(String.fromCharCode(9));
    const header = row("level", "page");
    const nl = String.fromCharCode(10);
    const first = row("5", "1", "1", "1", "1", "1", "0", "0", "10", "10", "95", "Привет");
    const second = row("5", "1", "1", "1", "1", "2", "0", "0", "10", "10", "94", "друзья");
    const low = row("5", "1", "1", "1", "1", "1", "0", "0", "10", "10", "20", "Привет");
    expect(ocrTsvHasCaption([header, first, second].join(nl))).toBe(true);
    expect(ocrTsvHasCaption([header, low].join(nl))).toBe(false);
  });
});
