import { beforeEach, describe, expect, it, vi } from "vitest";

const gen = vi.fn();
vi.mock("./ai-gateway.server", () => ({
  generateResponse: (...a: unknown[]) => gen(...a),
  GatewayError: class extends Error {},
}));

import { extractProfile, isTransientAiError } from "./author-unpack.server";
import { attachSources, emptyProfile, profileIsEmpty } from "./author-unpack";

// Провайдер подменён: настоящий Grok не вызывается.
const ans = (t: string, i: number) => ({ id: String(i), topic: "who", question: "q", answer: t, followup: false, created_at: "2026-01-01" });
const text = (o: unknown) => ({ output_text: JSON.stringify(o) });
const item = (t: string, src: number[]) => ({ text: t, src });
const base = (over: Record<string, unknown>) => ({
  summary: item("", []), about: item("", []), offer: item("", []), client: item("", []),
  pains: [], desires: [], nowAfter: [], tried: [], fears: [], faq: [], stories: [], results: [], myths: [],
  tone: item("", []), taboo: [], ...over,
});
const answers = [ans("Я фитнес-тренер, 7 лет", 1), ans("Клиенты не знают с чего начать тренировки", 2)];

describe("extractProfile: нормальный ответ Grok не должен ронять сборку профиля", () => {
  beforeEach(() => gen.mockReset());

  it("номера источников мимо (за пределами списка) - пункты находят свои ответы по словам", async () => {
    gen.mockResolvedValueOnce(
      text(base({ about: item("Фитнес-тренер, 7 лет", [5]), pains: [item("не знаю с чего начать тренировки", [7])] })),
    );
    gen.mockResolvedValue(text({ verdicts: [] }));
    const p = await extractProfile(answers, null);
    expect(p).not.toBeNull();
    expect(p!.about.text).toContain("Фитнес-тренер");
    expect(p!.about.src).toEqual([1]);
    expect(p!.pains).toHaveLength(1);
    expect(p!.pains[0]!.src).toEqual([2]);
  });

  it("пункт без общих слов с ответами по-прежнему отсеивается (выдумки не пускаем)", async () => {
    gen.mockResolvedValueOnce(
      text(base({ about: item("Фитнес-тренер, 7 лет", []), results: [item("Клиентка выиграла марафон в Берлине", [])] })),
    );
    gen.mockResolvedValue(text({ verdicts: [] }));
    const p = await extractProfile(answers, null);
    expect(p!.about.text).toContain("Фитнес-тренер");
    expect(p!.results).toHaveLength(0);
  });

  it("вторая проверка забраковала всё - сохраняется ответ автора, а не пустой профиль", async () => {
    gen.mockResolvedValueOnce(text(base({ about: item("Фитнес-тренер, 7 лет", [1]), pains: [item("не знаю с чего начать", [2])] })));
    gen.mockResolvedValueOnce(text({ verdicts: [{ key: "about", verdict: "no" }, { key: "pains.0", verdict: "no" }] }));
    const p = await extractProfile(answers, null);
    expect(p).not.toBeNull();
    expect(profileIsEmpty(p!)).toBe(false);
    expect(p!.about.text).toContain("фитнес-тренер");
  });

  it("сбой запроса к Grok (перегрузка 502) - один повтор, профиль собирается", async () => {
    vi.useFakeTimers();
    try {
      gen.mockRejectedValueOnce(Object.assign(new Error("upstream"), { code: "upstream_error", status: 502 }));
      gen.mockResolvedValueOnce(text(base({ about: item("Фитнес-тренер, 7 лет", [1]) })));
      gen.mockResolvedValue(text({ verdicts: [{ key: "about", verdict: "yes" }] }));
      const pending = extractProfile(answers, null);
      await vi.advanceTimersByTimeAsync(2000);
      const p = await pending;
      expect(p!.about.text).toContain("Фитнес-тренер");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("isTransientAiError", () => {
  it("повторяем только сбои запроса, не отказ по смыслу", () => {
    expect(isTransientAiError({ code: "rate_limited", status: 429 })).toBe(true);
    expect(isTransientAiError({ code: "upstream_error", status: 503 })).toBe(true);
    expect(isTransientAiError(new Error("socket hang up"))).toBe(true);
    expect(isTransientAiError({ code: "upstream_error", status: 400 })).toBe(false);
    expect(isTransientAiError(new Error("bad json"))).toBe(false);
  });
});

describe("attachSources / profileIsEmpty", () => {
  it("пустой профиль определяется, профиль с одним пунктом - нет", () => {
    expect(profileIsEmpty(emptyProfile())).toBe(true);
    const p = emptyProfile();
    p.pains = [{ text: "боль", src: [1] }];
    expect(profileIsEmpty(p)).toBe(false);
  });
  it("не трогает пункты, у которых источник уже есть", () => {
    const p = emptyProfile();
    p.about = { text: "Фитнес-тренер", src: [2] };
    expect(attachSources(p, ["Я фитнес-тренер", "другое"]).about.src).toEqual([2]);
  });
});
