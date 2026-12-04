import { describe, expect, it, vi } from "vitest";
import {
  SCENARIO_CAPTION_MAX,
  SCENARIO_HOOK_MAX,
  finalizeScenarioCaption,
  finalizeScenarioHook,
  isScenarioHookUsable,
  parseReelStyle,
} from "@/lib/scenario-reels";
import { handleRenderWorker, type WorkerStore } from "@/lib/render-worker.server";
import { hookForVideo, HOOK_TEXT_MAX } from "@/lib/hook-text";

const HOOK =
  "Клиентка 2 года платила маркетологу по 80 ТЫСЯЧ в месяц. Заявок не было ни одной (а когда попросила доступы к рекламе - выяснилось, что кабинета вообще не существует):";

describe("scenario hook", () => {
  it("keeps the formula and ends with «):»", () => {
    expect(finalizeScenarioHook(HOOK)).toBe(HOOK);
    expect(isScenarioHookUsable(HOOK)).toBe(true);
  });
  it("fixes a missing colon, a missing bracket and long dashes", () => {
    expect(finalizeScenarioHook("Эксперт поднял цену — в 3 РАЗА (через месяц все вернулись)")).toBe(
      "Эксперт поднял цену - в 3 РАЗА (через месяц все вернулись):",
    );
    expect(finalizeScenarioHook("«Клиент ушёл к конкуренту (а потом вернулся.»")).toBe(
      "Клиент ушёл к конкуренту (а потом вернулся):",
    );
  });
  it("never exceeds the on-video limit", () => {
    const long = finalizeScenarioHook(
      `${"Очень длинная история про клиента ".repeat(12)}(и поворот)`,
    );
    expect(long.length).toBeLessThanOrEqual(SCENARIO_HOOK_MAX);
    expect(long.endsWith(":")).toBe(true);
  });
  it("simple hooks keep the old limit, stored scenario hooks are shown in full", () => {
    expect(hookForVideo(HOOK).length).toBe(HOOK_TEXT_MAX);
    expect(hookForVideo(HOOK, SCENARIO_HOOK_MAX)).toBe(HOOK);
  });
  it("parses the batch style", () => {
    expect(parseReelStyle("scenario")).toBe("scenario");
    expect(parseReelStyle(null)).toBe("simple");
    expect(parseReelStyle("other")).toBe("simple");
  });
});

describe("scenario caption", () => {
  const raw = [
    "Два года она платила — и ни одной заявки.",
    "",
    "1️⃣ Первый месяц.",
    "2️⃣ Второй.",
    "3️⃣ Третий. Скоро продолжение: что она сделала дальше.",
    "4️⃣ Четвёртый.",
    "5️⃣ Развязка.",
    "",
    "Кто прав: она или маркетолог?",
    "",
    "Напиши «ГАЙД» в комментариях. Перешли тому, кто платит за рекламу. Сохрани.",
    "",
    "❤️ Подпишись @someone_else, здесь истории про клиентов",
    "",
    "Скоро продолжение!",
    "#маркетинг #эксперт #клиенты #бизнес #реклама #лишний",
  ].join("\n");
  it("removes sequels, code words, foreign @ and extra hashtags; short dashes only", () => {
    const c = finalizeScenarioCaption(raw, { handle: "my.account" });
    expect(c).not.toMatch(/продолжени/i);
    expect(c).not.toMatch(/ГАЙД/);
    expect(c).not.toMatch(/[\u2013\u2014]/);
    expect(c).toContain("❤️ Подпишись @my.account, здесь истории про клиентов");
    expect(c).not.toContain("@someone_else");
    expect(c).toContain("3️⃣ Третий.");
    expect(c).toContain("Перешли тому, кто платит за рекламу. Сохрани.");
    expect(c.split("\n").at(-1)).toBe("#маркетинг #эксперт #клиенты #бизнес");
  });
  it("drops the @ when the account is not connected", () => {
    const c = finalizeScenarioCaption(raw, { handle: "" });
    expect(c).toContain("❤️ Подпишись, здесь истории про клиентов");
    expect(c).not.toMatch(/@/);
  });
  it("keeps the caption within the Instagram limit", () => {
    const body = Array.from(
      { length: 12 },
      (_, i) => `${i + 1}️⃣ ${"Длинный абзац истории. ".repeat(20)}`,
    ).join("\n\n");
    const c = finalizeScenarioCaption(
      `${body}\n\nКто прав: X или Y?\n\nНапиши, что думаешь.\n\n❤️ Подпишись\n\n#a #b`,
    );
    expect(c.length).toBeLessThanOrEqual(SCENARIO_CAPTION_MAX);
    expect(c).toContain("Кто прав: X или Y?");
    expect(c.endsWith("#a #b")).toBe(true);
  });
});

describe("render worker: scenario batches", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const owner = "22222222-2222-4222-8222-222222222222";
  const token = "fixture-worker-credential";
  function setup(action: "claim" | "complete", body: unknown = {}) {
    const store = {
      claim: vi.fn<WorkerStore["claim"]>().mockResolvedValue({ id, user_id: owner }),
      assets: vi
        .fn()
        .mockResolvedValue([
          { object_path: `${owner}/source.mp4`, file_name: "source.mp4", hook_text: HOOK },
        ]),
      download: vi.fn().mockResolvedValue("https://storage.example/source"),
      batch: vi
        .fn()
        .mockResolvedValue({ id, user_id: owner, status: "processing", reel_style: "scenario" }),
      upload: vi.fn().mockResolvedValue("https://storage.example/upload"),
      complete: vi.fn().mockResolvedValue(true),
      fail: vi.fn().mockResolvedValue(true),
      applyScenarioCaptions: vi.fn().mockResolvedValue(1),
    } satisfies WorkerStore;
    const deps = { token, store: vi.fn().mockResolvedValue(store), log: vi.fn() };
    const request = new Request(`https://example.test/api/public/worker/${action}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { store, run: () => handleRenderWorker(request, action, deps) };
  }
  it("sends the full story hook with hook_style scenario", async () => {
    const s = setup("claim");
    const json = (await (await s.run()).json()) as {
      assets: { hook_text: string; hook_style?: string }[];
    };
    expect(json.assets[0]!.hook_text).toBe(HOOK);
    expect(json.assets[0]!.hook_style).toBe("scenario");
  });
  it("story by samples (1.168): three paragraphs go as hook_paragraphs, the current track goes along", async () => {
    const s = setup("claim");
    const text = "Абзац один при всех.\n\nОна молча вышла.\n\nА утром позвонил брат…";
    s.store.assets.mockResolvedValue([
      { object_path: `${owner}/source.mp4`, file_name: "source.mp4", hook_text: text },
    ]);
    const music = vi.fn().mockResolvedValue({
      id: "t1",
      download_url: "https://storage.example/track",
      title: "Трек",
    });
    Object.assign(s.store, { scenarioMusic: music });
    const json = (await (await s.run()).json()) as {
      assets: { hook_text: string; hook_paragraphs?: string[] }[];
      music?: { download_url: string };
    };
    expect(json.assets[0]!.hook_paragraphs).toEqual([
      "Абзац один при всех.",
      "Она молча вышла.",
      "А утром позвонил брат...",
    ]);
    expect(json.assets[0]!.hook_text).toBe(
      "Абзац один при всех. Она молча вышла. А утром позвонил брат...",
    );
    expect(json.music?.download_url).toBe("https://storage.example/track");
  });
  it("no track in the collection - no music field, the reel keeps its sound", async () => {
    const s = setup("claim");
    Object.assign(s.store, { scenarioMusic: vi.fn().mockResolvedValue(null) });
    const json = (await (await s.run()).json()) as {
      music?: unknown;
      assets: { hook_paragraphs?: string[] }[];
    };
    expect(json.music).toBeUndefined();
    expect(json.assets[0]!.hook_paragraphs).toBeUndefined();
  });
  it("simple batches get no hook_style and the old hook limit", async () => {
    const s = setup("claim");
    s.store.batch.mockResolvedValue({
      id,
      user_id: owner,
      status: "processing",
      reel_style: "simple",
    });
    const json = (await (await s.run()).json()) as {
      assets: { hook_text: string; hook_style?: string }[];
    };
    expect(json.assets[0]!.hook_style).toBeUndefined();
    expect(json.assets[0]!.hook_text.length).toBe(HOOK_TEXT_MAX);
  });
  it("copies scenario captions after completion", async () => {
    const s = setup("complete", {
      batch_id: id,
      outputs: [{ sequence: 1, object_path: `${owner}/${id}/reel-1.mp4`, hook_text: HOOK }],
    });
    expect((await s.run()).status).toBe(200);
    expect(s.store.applyScenarioCaptions).toHaveBeenCalledWith(id);
  });
});
