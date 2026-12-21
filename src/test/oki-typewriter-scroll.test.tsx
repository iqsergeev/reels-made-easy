import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import {
  TYPEWRITER_BOTTOM_MARGIN_PX,
  TYPEWRITER_TOP_INSET_FALLBACK_PX,
  replyStartTarget,
  typewriterFollowTarget,
} from "@/lib/chat-scroll";
import { OKI_TYPEWRITER_MS, OkiTypewriter } from "@/components/cabinet/OkiTypewriter";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("скролл чата OKI за печатной машинкой", () => {
  it("replyStartTarget: длинный ответ, не помещающийся в экран, ставит экран на начало ответа под шапкой OKI", () => {
    const res = replyStartTarget({
      feedTop: 0,
      feedClientHeight: 640,
      feedScrollTop: 500,
      feedScrollHeight: 2400,
      bubbleTop: 560, // в документе это 500 + 560 = 1060
      bubbleHeight: 1200,
      topInset: 60,
      bottomMargin: 36,
    });
    expect(res).toEqual({ top: 1000, overflows: true });
  });

  it("replyStartTarget: короткий ответ, помещающийся на экране, остаётся естественно у низа ленты без прыжка", () => {
    const res = replyStartTarget({
      feedTop: 0,
      feedClientHeight: 700,
      feedScrollTop: 2200,
      feedScrollHeight: 2976, // maxScroll = 2276
      bubbleTop: 700, // в документе 2900 -> startTop = min(2276, 2840) = 2276
      bubbleHeight: 60,
      topInset: 60,
      bottomMargin: 36,
    });
    expect(res).toEqual({ top: 2276, overflows: false });
  });

  it("replyStartTarget: в начале пустой ленты не уходит в отрицательный scrollTop", () => {
    const res = replyStartTarget({
      feedTop: 0,
      feedClientHeight: 700,
      feedScrollTop: 0,
      feedScrollHeight: 1500,
      bubbleTop: 40,
      bubbleHeight: 1300,
      topInset: TYPEWRITER_TOP_INSET_FALLBACK_PX,
      bottomMargin: TYPEWRITER_BOTTOM_MARGIN_PX,
    });
    expect(res).toEqual({ top: 0, overflows: true });
  });

  it("typewriterFollowTarget: пока каретка выше нижнего порога, экран стоит на месте", () => {
    const next = typewriterFollowTarget({
      feedBottom: 700,
      feedScrollTop: 1000,
      feedScrollHeight: 2400,
      feedClientHeight: 700,
      caretBottom: 420,
      bottomMargin: 36,
    });
    expect(next).toBeNull();
  });

  it("typewriterFollowTarget: как только каретка доходит до низа экрана, двигает ленту вниз за строкой", () => {
    const next = typewriterFollowTarget({
      feedBottom: 700,
      feedScrollTop: 1000,
      feedScrollHeight: 2400,
      feedClientHeight: 700,
      caretBottom: 690, // threshold = 664 -> overflow = 26
      bottomMargin: 36,
    });
    expect(next).toBe(1026);
  });

  it("typewriterFollowTarget: не прокручивает дальше конца ленты", () => {
    const next = typewriterFollowTarget({
      feedBottom: 700,
      feedScrollTop: 1690,
      feedScrollHeight: 2400, // maxScroll = 1700
      feedClientHeight: 700,
      caretBottom: 720,
      bottomMargin: 36,
    });
    expect(next).toBe(1700);

    const atEnd = typewriterFollowTarget({
      feedBottom: 700,
      feedScrollTop: 1700,
      feedScrollHeight: 2400,
      feedClientHeight: 700,
      caretBottom: 720,
      bottomMargin: 36,
    });
    expect(atEnd).toBeNull();
  });

  it("OkiTypewriter вызывает onProgress с кареткой по мере печати", () => {
    vi.useFakeTimers();
    const carets: (HTMLElement | null)[] = [];
    const onDone = vi.fn();
    render(
      <OkiTypewriter testId="tw" onProgress={(c) => carets.push(c)} onDone={onDone}>
        Привет
      </OkiTypewriter>,
    );
    expect(carets.length).toBeGreaterThanOrEqual(1);
    expect(carets[0]?.className).toBe("oki-tw-caret");

    act(() => vi.advanceTimersByTime(OKI_TYPEWRITER_MS * 6));
    expect(carets.length).toBeGreaterThanOrEqual(7);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("AssistantChat: привязывает новый ответ к началу, следует за кареткой и отпускает скролл при ручной прокрутке", () => {
    const src = readFileSync("src/components/cabinet/AssistantChat.tsx", "utf8");
    expect(src).toContain("replyStartTarget(");
    expect(src).toContain("typewriterFollowTarget(");
    expect(src).toContain('el.addEventListener("touchmove", onManualScrollIntent');
    expect(src).toContain('el.addEventListener("wheel", onManualScrollIntent');
    expect(src).toContain("cancelTypewriterFollow()");
  });
});
