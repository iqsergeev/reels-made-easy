import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dailyBatchKey,
  dailyPrompt,
  planDailyScripts,
  presentDailyScripts,
} from "@/lib/daily-scripts";
import { runDailyScripts } from "@/lib/daily-scripts.server";
import { buildAuthorContext } from "@/lib/author-context";

const scope = { userId: "owner", accountId: null };
const settings = {
  user_id: "owner",
  account_key: "author",
  enabled: true,
  daily_count: 3,
  time_zone: "Europe/Moscow",
  lang: "ru",
};
const author = {
  user_id: "owner",
  status: "confirmed",
  confirmed_at: "2026-03-01T10:00:00Z",
  profile: { about: "Бариста" },
  memory_portrait: "Обжарка кофе",
  memory_portrait_at: "2026-04-02T03:00:00Z",
};
const instant = new Date("2026-10-28T21:00:00Z");
const fixture = (count: number) => ({
  scripts: Array.from({ length: count }, (_, i) => ({
    title: "Кофе " + i,
    hook: "Как выбрать кофе " + i + "?",
    beats: ["Посмотри дату обжарки.", "Начни с варианта " + i + "."],
  })),
});
describe("Ежедневный маппинг", () => {
  it.each([1, 3, 5, 7, 20])("даёт ровно выбранное число сценариев: %i", (count) => {
    const p = planDailyScripts(scope, { ...settings, daily_count: count }, instant)!;
    const context = buildAuthorContext(
      { ...scope, format: "script", purpose: "daily", lang: "ru" },
      { author },
    )!;
    const prompt = dailyPrompt(p, context);
    expect(JSON.parse(prompt.input).angles).toHaveLength(count);
    expect(prompt.input).toContain("Обжарка кофе");
    expect(prompt.input).not.toContain("owner");
    expect(presentDailyScripts(fixture(count), count)).toHaveLength(count);
  });
  it("нет автоматического включения и неявного количества, подмены аккаунта или часового пояса", () => {
    for (const patch of [
      { enabled: false },
      { enabled: undefined },
      { daily_count: undefined },
      { daily_count: 0 },
      { daily_count: 3.5 },
      { daily_count: 21 },
      { time_zone: "Mars/Nowhere" },
      { time_zone: "" },
      { user_id: "foreign" },
      { account_key: "instagram:foreign" },
    ])
      expect(planDailyScripts(scope, { ...settings, ...patch }, instant)).toBeNull();
    expect(planDailyScripts(scope, null, instant)).toBeNull();
  });
  it("ключ меняется в местную полночь, но не при смене настроек и осеннем переводе часов", () => {
    const day = planDailyScripts(scope, settings, instant)!;
    expect(day.local_day).toBe("2026-10-29");
    const previous = planDailyScripts(scope, settings, new Date(+instant - 1))!;
    expect(previous.local_day).toBe("2026-10-28");
    expect(dailyBatchKey(day)).not.toBe(dailyBatchKey(previous));
    expect(dailyBatchKey(day)).toBe(dailyBatchKey({ ...day, daily_count: 5, lang: "en" }));
    expect(dailyBatchKey(day)).not.toBe(dailyBatchKey({ ...day, user_id: "another" }));
    expect(dailyBatchKey(day)).not.toBe(dailyBatchKey({ ...day, account_key: "instagram:abc" }));
    const dst = (iso: string) =>
      dailyBatchKey(
        planDailyScripts(scope, { ...settings, time_zone: "America/New_York" }, new Date(iso))!,
      );
    expect(dst("2026-11-01T05:30:00Z")).toBe(dst("2026-11-01T06:30:00Z"));
  });
  it("отдаёт хук и речь без заголовка; не допускает дубль, неполный пакет или ремарки", () => {
    const data = fixture(2);
    expect(presentDailyScripts(data, 2)?.[0]).toEqual({
      title: "Кофе 0",
      hook: "Как выбрать кофе 0?",
      script: "Как выбрать кофе 0?\nПосмотри дату обжарки.\nНачни с варианта 0.",
    });
    expect(presentDailyScripts(data, 3)).toBeNull();
    for (const patch of [
      { hook: "КАК выбрать кофе 0!" },
      { beats: ["[смена плана]"] },
      { beats: ["Кадр: стол"] },
      { beats: [] },
      { beats: data.scripts[0]!.beats },
      { beats: ["Как выбрать кофе 1?"] },
      { title: "" },
    ])
      expect(
        presentDailyScripts({ scripts: [data.scripts[0], { ...data.scripts[1], ...patch }] }, 2),
      ).toBeNull();
  });
});

// Узкая имитация Supabase, без сети, реальных аккаунтов, вызовов модели или биллинга.
function worker() {
  const db = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    maybeSingle: vi
      .fn()
      .mockResolvedValueOnce({ data: settings })
      .mockResolvedValue({ data: author }),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: "claim" } }),
  };
  const deps = {
    authorize: vi.fn().mockResolvedValue(true),
    generate: vi.fn().mockResolvedValue(fixture(3)),
  };
  return { db, deps, run: () => runDailyScripts(db as never, scope, deps) };
}
describe("Выключенный серверный адаптер", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("не читает БД без явного включения; не генерирует без разрешения или профиля", async () => {
    vi.stubEnv("XREELS_DAILY_SCRIPTS", undefined);
    const off = worker();
    expect(await off.run()).toEqual({ state: "disabled" });
    expect(off.db.from).not.toHaveBeenCalled();
    vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
    const unpaid = worker();
    unpaid.deps.authorize.mockResolvedValue(false);
    expect(await unpaid.run()).toEqual({ state: "denied" });
    const missing = worker();
    missing.db.maybeSingle.mockResolvedValue({ data: null });
    expect(await missing.run()).toEqual({ state: "needs_profile" });
    for (const w of [unpaid, missing]) {
      expect(w.db.insert).not.toHaveBeenCalled();
      expect(w.deps.generate).not.toHaveBeenCalled();
    }
  });
  it("при конфликте резерва не обращается к генератору; выдаёт только после записи", async () => {
    vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
    const duplicate = worker();
    duplicate.db.single.mockResolvedValue({ error: { code: "23505" } });
    expect(await duplicate.run()).toEqual({ state: "already_claimed" });
    expect(duplicate.deps.generate).not.toHaveBeenCalled();
    const w = worker();
    const result = await w.run();
    expect(result).toMatchObject({ state: "ready", scripts: presentDailyScripts(fixture(3), 3) });
    expect(w.db.update).toHaveBeenCalledExactlyOnceWith({
      scripts: presentDailyScripts(fixture(3), 3),
    });
    expect(w.deps.generate).toHaveBeenCalledTimes(1);
    expect(w.deps.generate.mock.calls[0]?.[1]).toBe(dailyBatchKey(w.db.insert.mock.calls[0]![0]));
  });
  it("не выдаёт сценарии при тайм-ауте, изменении памяти или некорректном результате", async () => {
    vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
    const failed = worker(),
      revoked = worker(),
      partial = worker();
    failed.deps.generate.mockRejectedValue(new Error("timeout"));
    revoked.db.maybeSingle
      .mockResolvedValueOnce({ data: author })
      .mockResolvedValue({ data: null });
    partial.deps.generate.mockResolvedValue(fixture(2));
    for (const w of [failed, revoked, partial]) {
      expect(await w.run()).toEqual({ state: "needs_review" });
      expect(w.deps.generate).toHaveBeenCalledTimes(1);
      expect(w.db.update).not.toHaveBeenCalled();
    }
  });
});
