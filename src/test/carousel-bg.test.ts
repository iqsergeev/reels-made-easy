import { describe, expect, it, vi } from "vitest";
import { backgroundPrompt, docFromPlan, fallbackPlan, normalizeDoc, type CarouselAnswers } from "@/lib/carousel";
import { startBackgroundJobs, type BgJobDeps } from "@/lib/carousel-bg.server";

const answers: CarouselAnswers = { topic: "Reels без камеры", angle: "steps", slidesCount: 5, showUsername: false, username: "", showNumbers: true, ctaLast: true, notes: "" };
const doc = docFromPlan(answers, fallbackPlan(answers), { palette: "night", font: "inter" }, "ai");

function deps(over: Partial<BgJobDeps> = {}): BgJobDeps & { created: unknown[] } {
  const created: unknown[] = [];
  let n = 0;
  return {
    created,
    access: async () => null,
    buildTask: (prompt) => ({ ok: true, body: { model: "nano-banana-2-lite", input: { prompt, aspect_ratio: "4:5" } } }),
    createTask: async (body) => {
      created.push(body);
      return { ok: true, taskId: "t" + created.length };
    },
    insertRow: async () => "00000000-0000-0000-0000-00000000000" + ++n,
    ...over,
  };
}

describe("фоны от нейросети для карусели (1.443)", () => {
  it("без подписки ничего не запускает", async () => {
    const d = deps({ access: async () => "subscription" });
    expect(await startBackgroundJobs({ userId: "u", carouselId: "c", doc }, d)).toEqual({ ok: false, error: "subscription" });
    expect(d.created).toHaveLength(0);
  });
  it("суточного потолка нет - запускает все слайды", async () => {
    const d = deps({});
    expect((await startBackgroundJobs({ userId: "u", carouselId: "c", doc }, d)).ok).toBe(true);
    expect(d.created).toHaveLength(5);
  });
  it("по задаче на слайд, 4:5, самая дешёвая модель, id строк по порядку", async () => {
    const d = deps();
    const res = await startBackgroundJobs({ userId: "u", carouselId: "c", doc }, d);
    expect(res.ok).toBe(true);
    expect(d.created).toHaveLength(5);
    expect(d.created[0]).toMatchObject({ model: "nano-banana-2-lite", input: { aspect_ratio: "4:5" } });
    if (res.ok) expect(res.bgIds).toHaveLength(5);
  });
  it("сбой провайдера на первом слайде - ошибка; на следующем - пустой фон у этого слайда", async () => {
    const fail = deps({ createTask: async () => ({ ok: false, error: "busy" }) });
    expect(await startBackgroundJobs({ userId: "u", carouselId: "c", doc }, fail)).toEqual({ ok: false, error: "unavailable" });
    let k = 0;
    const flaky = deps({ createTask: vi.fn(async () => (++k === 2 ? { ok: false as const, error: "busy" } : { ok: true as const, taskId: "t" + k })) });
    const res = await startBackgroundJobs({ userId: "u", carouselId: "c", doc }, flaky);
    expect(res.ok && res.bgIds[1]).toBe("");
  });
  it("промпт фона без текста на картинке; документ хранит формат и id фонов", () => {
    expect(backgroundPrompt(doc, 1)).toMatch(/No text/);
    const id = "11111111-2222-3333-4444-555555555555";
    const back = normalizeDoc({ ...doc, bgIds: [id, "evil", ""] })!;
    expect(back.format).toBe("ai");
    expect(back.bgIds).toEqual([id, "", ""]);
    expect(normalizeDoc({ slides: [{ title: "x" }] })!.format).toBe("designer");
  });
});

describe("стоимость фонов карусели 1 к 1", () => {
  it("цена = 4 кредита за каждый слайд", async () => {
    const { carouselBackgroundUnitCost, carouselBackgroundsCost } = await import("@/lib/carousel");
    expect(carouselBackgroundUnitCost()).toBe(4);
    expect(carouselBackgroundsCost(5)).toBe(20);
    expect(carouselBackgroundsCost(10)).toBe(40);
  });
  it("списывает 4 x число слайдов и возвращает за слайд, который не запустился", async () => {
    const debits: number[] = [];
    const refunds: number[] = [];
    const stored: (number | undefined)[] = [];
    let call = 0;
    const d = deps({
      debit: async (_u, amount) => {
        debits.push(amount);
        return { ok: true, balance: 100 };
      },
      refund: async (_u, amount) => {
        refunds.push(amount);
      },
      createTask: async () => (++call === 3 ? { ok: false, error: "x" } : { ok: true, taskId: "t" + call }),
      insertRow: async (p) => {
        stored.push(p.credits);
        return "00000000-0000-0000-0000-000000000001";
      },
    });
    const res = await startBackgroundJobs({ userId: "u", carouselId: "c", doc, charge: true }, d);
    expect(res.ok).toBe(true);
    expect(debits).toEqual([20]);
    expect(refunds).toEqual([4]);
    expect(stored.every((c) => c === 4)).toBe(true);
  });
  it("все слайды упали - возврат ровно всей суммы", async () => {
    const refunds: number[] = [];
    const d = deps({
      debit: async () => ({ ok: true, balance: 100 }),
      refund: async (_u, amount) => {
        refunds.push(amount);
      },
      createTask: async () => ({ ok: false, error: "x" }),
    });
    const res = await startBackgroundJobs({ userId: "u", carouselId: "c", doc, charge: true }, d);
    expect(res).toEqual({ ok: false, error: "unavailable" });
    expect(refunds.reduce((a, b) => a + b, 0)).toBe(20);
  });
  it("не хватает кредитов - ничего не запускает", async () => {
    const d = deps({ debit: async () => ({ ok: false, reason: "insufficient" }) });
    const res = await startBackgroundJobs({ userId: "u", carouselId: "c", doc, charge: true }, d);
    expect(res).toMatchObject({ ok: false, error: "no_credits", cost: 20 });
    expect(d.created).toHaveLength(0);
  });
  it("без charge ничего не списывает", async () => {
    const debit = vi.fn();
    const d = deps({ debit });
    await startBackgroundJobs({ userId: "u", carouselId: "c", doc }, d);
    expect(debit).not.toHaveBeenCalled();
  });
});
