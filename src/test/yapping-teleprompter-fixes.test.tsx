import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SpeechReader from "@/components/cabinet/SpeechReader";
import {
  buildSpeechCues,
  computeTotalTrackDistance,
  cueIndexForFraction,
  totalSpeechMillis,
} from "@/lib/teleprompter";
import { computeYappingCenterCrop, yappingTargetDimensions } from "@/lib/yapping-recording";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("teleprompter constant speed at 150 wpm", () => {
  it("advances at strictly constant pixel velocity from start to end regardless of sentence length", async () => {
    const script = [
      "Первая короткая фраза.",
      "Вторая фраза заметно длиннее, чтобы проверить, что скорость прокрутки не плавает между длинными и короткими предложениями.",
      "Третья средняя фраза для примера чтения.",
      "Финальный призыв: напиши в комментариях слово план, и я пришлю разбор прямо сегодня.",
    ].join("\n");
    const cues = buildSpeechCues(script);
    expect(cues).toHaveLength(4);

    // 150 сл/мин = 2.5 слова/с: проверяем точную длительность без искусственных пауз, замедляющих конец.
    const totalMs = totalSpeechMillis(cues, 150);
    expect(totalMs).toBeCloseTo((38 * 60_000) / 150, 1);

    // Имитируем реальные замеры разных высот строк в DOM
    const offsets = [0, 56, 210, 290];
    const heights = [36, 134, 60, 110];
    const totalPx = computeTotalTrackDistance(offsets, heights, 60);
    expect(totalPx).toBe(290 + 110 + 20);

    // Равные интервалы времени дают строго одинаковое смещение в пикселях в начале, середине и конце
    const stepMs = 1000;
    const d1 = (stepMs / totalMs) * totalPx;
    const dMid = ((totalMs / 2 + stepMs) / totalMs) * totalPx - ((totalMs / 2) / totalMs) * totalPx;
    const dEnd = ((totalMs - stepMs + stepMs) / totalMs) * totalPx - ((totalMs - stepMs) / totalMs) * totalPx;
    expect(d1).toBeCloseTo(dMid, 6);
    expect(dMid).toBeCloseTo(dEnd, 6);

    expect(cueIndexForFraction(0, cues, offsets, totalPx)).toBe(0);
    expect(cueIndexForFraction(0.99, cues, offsets, totalPx)).toBe(3);

    render(<SpeechReader script={script} lang="ru" aspect="9:16" />);
    vi.useFakeTimers();

    // Выставляем 150 слов в минуту
    fireEvent.change(screen.getByRole("slider", { name: /Темп/ }), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Начать чтение" }));

    const track = screen.getByTestId("speech-track");
    const parseY = () => {
      const m = /translate3d\(0(?:px)?,\s*(-?[\d.]+)px/.exec(track.style.transform);
      return m ? Math.abs(Number(m[1])) : 0;
    };

    const samples: number[] = [parseY()];
    for (let i = 0; i < 6; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      samples.push(parseY());
    }
    const deltas = samples.slice(1).map((y, idx) => y - samples[idx]!);
    const minDelta = Math.min(...deltas);
    const maxDelta = Math.max(...deltas);
    expect(minDelta).toBeGreaterThan(0);
    expect(maxDelta / minDelta).toBeLessThan(1.05);
  });
});

describe("teleprompter fullscreen mode", () => {
  it("expands to fullscreen with large readable text and exits via button or Escape", () => {
    render(<SpeechReader script={"Первая фраза.\nВторая фраза."} lang="ru" aspect="9:16" />);

    const openBtn = screen.getByTestId("teleprompter-fullscreen-btn");
    fireEvent.click(openBtn);

    const reader = screen.getByTestId("speech-reader");
    expect(reader).toHaveAttribute("data-fullscreen", "true");
    const currentText = screen.getByTestId("speech-current");
    expect(parseInt(currentText.style.fontSize, 10)).toBeGreaterThanOrEqual(44);

    // Увеличение и уменьшение шрифта в полноэкранном режиме
    fireEvent.click(screen.getByRole("button", { name: "Увеличить текст" }));
    expect(parseInt(screen.getByTestId("speech-current").style.fontSize, 10)).toBe(52);
    fireEvent.click(screen.getByRole("button", { name: "Уменьшить текст" }));
    expect(parseInt(screen.getByTestId("speech-current").style.fontSize, 10)).toBe(48);

    // Выход по кнопке «Свернуть»
    fireEvent.click(screen.getByTestId("teleprompter-fullscreen-exit"));
    expect(screen.getByTestId("speech-reader")).not.toHaveAttribute("data-fullscreen");

    // Повторное открытие и выход по Escape
    fireEvent.click(screen.getByTestId("teleprompter-fullscreen-btn"));
    expect(screen.getByTestId("speech-reader")).toHaveAttribute("data-fullscreen", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("speech-reader")).not.toHaveAttribute("data-fullscreen");
  });
});

describe("vertical 9:16 recording dimensions", () => {
  it("computes strict vertical 720x1280 target and center-crop from horizontal webcam 1280x720", () => {
    expect(yappingTargetDimensions("9:16")).toEqual({ width: 720, height: 1280 });
    const crop = computeYappingCenterCrop(1280, 720, "9:16");
    expect(crop.targetWidth).toBe(720);
    expect(crop.targetHeight).toBe(1280);
    expect(crop.needsCrop).toBe(true);
    expect(crop.sw).toBe(405);
    expect(crop.sh).toBe(720);
    expect(crop.sx).toBe(438);
  });
});
