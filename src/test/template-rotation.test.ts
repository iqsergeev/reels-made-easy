import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetTemplateRotationMemory,
  beginTemplateVisit,
  nextVisitSeed,
  orderTemplatesForVisit,
  shuffleWithSeed,
} from "@/lib/template-rotation";

const items = Array.from({ length: 20 }, (_, i) => ({ id: "tpl-" + i }));
const ids = (list: readonly { id: string }[]) => list.map((x) => x.id);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  __resetTemplateRotationMemory();
});

describe("shuffleWithSeed", () => {
  it("сохраняет все элементы без потерь и дублей и не мутирует исходный массив", () => {
    const source = items.slice();
    const snapshot = ids(source);
    const shuffled = shuffleWithSeed(source, 42);
    expect(ids(source)).toEqual(snapshot);
    expect(shuffled).not.toBe(source);
    expect(shuffled).toHaveLength(source.length);
    expect(new Set(ids(shuffled)).size).toBe(source.length);
    expect([...ids(shuffled)].sort()).toEqual([...snapshot].sort());
  });

  it("детерминирован для одного seed и обычно разный для разных seed", () => {
    expect(ids(shuffleWithSeed(items, 7))).toEqual(ids(shuffleWithSeed(items, 7)));
    expect(ids(shuffleWithSeed(items, 7))).not.toEqual(ids(shuffleWithSeed(items, 8)));
  });
});

describe("чередование витрин", () => {
  it("два последовательных захода дают разный порядок и разную первую карточку", () => {
    let prevOrder: string[] | null = null;
    let prevFirst: string | null = null;
    const firsts = new Set<string>();
    for (let visit = 0; visit < 30; visit++) {
      const v = beginTemplateVisit("showcase");
      const order = ids(orderTemplatesForVisit(items, v));
      expect([...order].sort()).toEqual([...ids(items)].sort());
      if (prevOrder) {
        expect(order).not.toEqual(prevOrder);
        expect(order[0]).not.toBe(prevFirst);
      }
      firsts.add(order[0]!);
      prevOrder = order;
      prevFirst = order[0]!;
    }
    // Сверху за разные заходы показываются разные шаблоны.
    expect(firsts.size).toBeGreaterThan(5);
  });

  it("внутри одного захода порядок стабилен при повторных расчётах и смене фильтра", () => {
    const v = beginTemplateVisit("showcase");
    const first = ids(orderTemplatesForVisit(items, v));
    for (let i = 0; i < 5; i++) {
      expect(ids(orderTemplatesForVisit(items, v))).toEqual(first);
    }
    const filtered = items.filter((_, i) => i % 2 === 0);
    const filteredOrder = ids(orderTemplatesForVisit(filtered, v));
    expect(filteredOrder).toEqual(first.filter((id) => filtered.some((x) => x.id === id)));
    expect(ids(orderTemplatesForVisit(items, v))).toEqual(first);
  });

  it("подсписки одной витрины чередуются независимо и стабильны внутри захода", () => {
    const a = beginTemplateVisit("hub");
    const videoA = ids(orderTemplatesForVisit(items, a, undefined, "video"));
    const imageA = ids(orderTemplatesForVisit(items.slice(0, 10), a, undefined, "images"));
    const b = beginTemplateVisit("hub");
    const videoB = ids(orderTemplatesForVisit(items, b, undefined, "video"));
    const imageB = ids(orderTemplatesForVisit(items.slice(0, 10), b, undefined, "images"));
    expect(videoB[0]).not.toBe(videoA[0]);
    expect(imageB[0]).not.toBe(imageA[0]);
    expect(ids(orderTemplatesForVisit(items, b, undefined, "video"))).toEqual(videoB);
  });

  it("список, пришедший позже (асинхронная загрузка), тоже перемешивается и не прыгает", () => {
    const v = beginTemplateVisit("community");
    expect(orderTemplatesForVisit([], v)).toEqual([]);
    const loaded = ids(orderTemplatesForVisit(items, v));
    expect([...loaded].sort()).toEqual([...ids(items)].sort());
    expect(loaded).not.toEqual(ids(items));
    expect(ids(orderTemplatesForVisit(items, v))).toEqual(loaded);
  });

  it("nextVisitSeed увеличивает счётчик захода и хранит его в localStorage", () => {
    expect(nextVisitSeed("counter")).toBe(1);
    expect(nextVisitSeed("counter")).toBe(2);
    __resetTemplateRotationMemory();
    expect(nextVisitSeed("counter")).toBe(3);
  });

  it("работает без localStorage (приватный режим) через память", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("denied");
      },
    });
    try {
      const a = ids(orderTemplatesForVisit(items, beginTemplateVisit("private")));
      const b = ids(orderTemplatesForVisit(items, beginTemplateVisit("private")));
      expect(b[0]).not.toBe(a[0]);
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
    }
  });
});
