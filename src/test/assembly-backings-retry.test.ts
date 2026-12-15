import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BACKING_RETRY_DELAYS_MS, loadBackingsWithRetry, retryUrl } from "@/lib/assembly-backings";

type FakeImg = { src: string; onload: (() => void) | null; onerror: (() => void) | null };

function fakeFactory() {
  const made: FakeImg[] = [];
  const create = () => {
    const img: FakeImg = { src: "", onload: null, onerror: null };
    made.push(img);
    return img as unknown as HTMLImageElement;
  };
  return { made, create };
}

describe("подложки на главной: повтор загрузки при обрыве", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("после обрыва повторяет через 1 с, 3 с и 8 с и ставит картинку на своё место", () => {
    const { made, create } = fakeFactory();
    const updates: (HTMLImageElement | null)[][] = [];
    const stop = loadBackingsWithRetry(["/a.jpg", "/b.jpg"], { onUpdate: (i) => updates.push(i), createImage: create });
    expect(made.map((m) => m.src)).toEqual(["/a.jpg", "/b.jpg"]);
    made[0]!.onload!();
    made[1]!.onerror!(); // обрыв
    expect(updates.at(-1)![1]).toBeNull();

    vi.advanceTimersByTime(BACKING_RETRY_DELAYS_MS[0] - 1);
    expect(made).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(made).toHaveLength(3);
    expect(made[2]!.src).toBe("/b.jpg?retry=1");
    made[2]!.onerror!();

    vi.advanceTimersByTime(BACKING_RETRY_DELAYS_MS[1]);
    expect(made).toHaveLength(4);
    expect(made[3]!.src).toBe("/b.jpg?retry=2");
    made[3]!.onerror!();

    vi.advanceTimersByTime(BACKING_RETRY_DELAYS_MS[2]);
    expect(made).toHaveLength(5);
    made[4]!.onload!();
    const last = updates.at(-1)!;
    expect(last[0]).toBe(made[0]);
    expect(last[1]).toBe(made[4]);

    vi.advanceTimersByTime(60000);
    expect(made).toHaveLength(5);
    stop();
  });

  it("после трёх неудачных повторов ждёт событие online и пробует снова", () => {
    const { made, create } = fakeFactory();
    const updates: (HTMLImageElement | null)[][] = [];
    const stop = loadBackingsWithRetry(["/a.jpg"], { onUpdate: (i) => updates.push(i), createImage: create });
    made[0]!.onerror!();
    for (const d of BACKING_RETRY_DELAYS_MS) {
      vi.advanceTimersByTime(d);
      made.at(-1)!.onerror!();
    }
    expect(made).toHaveLength(4);
    vi.advanceTimersByTime(60000);
    expect(made).toHaveLength(4);

    window.dispatchEvent(new Event("online"));
    expect(made).toHaveLength(5);
    made.at(-1)!.onload!();
    expect(updates.at(-1)![0]).toBe(made.at(-1));
    stop();
  });

  it("online не перезагружает уже загруженные подложки, размонтирование снимает повторы", () => {
    const { made, create } = fakeFactory();
    const stop = loadBackingsWithRetry(["/a.jpg", "/b.jpg"], { onUpdate: () => {}, createImage: create });
    made[0]!.onload!();
    made[1]!.onerror!();
    window.dispatchEvent(new Event("online"));
    expect(made.map((m) => m.src)).toEqual(["/a.jpg", "/b.jpg", "/b.jpg"]);
    stop();
    made[2]!.onerror!();
    vi.advanceTimersByTime(60000);
    window.dispatchEvent(new Event("online"));
    expect(made).toHaveLength(3);
  });

  it("retryUrl добавляет параметр повтора", () => {
    expect(retryUrl("/x.jpg", 0)).toBe("/x.jpg");
    expect(retryUrl("/x.jpg", 2)).toBe("/x.jpg?retry=2");
    expect(retryUrl("/x.jpg?v=1", 1)).toBe("/x.jpg?v=1&retry=1");
  });
});
