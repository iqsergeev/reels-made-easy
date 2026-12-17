import { afterEach, describe, expect, it, vi } from "vitest";
import { dailyChange, type DailyChange } from "@/lib/daily-script-feed";
import {
  readDailyFeed,
  changeDailySettings,
  stagedDailyScriptGate,
} from "@/lib/daily-script-feed.server";
const scope = { userId: "owner", accountId: null };
const author = {
  user_id: "owner",
  status: "confirmed",
  confirmed_at: "2026-03-01T10:00:00Z",
  profile: { about: "Бариста" },
};
const settings = {
  user_id: "owner",
  account_key: "author",
  enabled: true,
  daily_count: 3,
  time_zone: "Europe/Moscow",
  lang: "ru",
  selected_topics: ["Как выбрать кофе"],
  source_mode: "memory",
};
const script = { title: "Кофе", hook: "Зачем помол?", script: "Зачем помол?\nНачни со среднего." };
const batch = {
  user_id: "owner",
  account_key: "author",
  daily_count: 1,
  scripts: [script],
  local_day: "2026-10-12",
};
const change: DailyChange = {
  accountId: null,
  enabled: true,
  count: 3,
  timeZone: "Europe/Moscow",
  lang: "ru",
  topics: ["Как выбрать кофе"],
  sourceMode: "memory",
};
function fixture() {
  const db = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [batch] }),
    maybeSingle: vi
      .fn()
      .mockResolvedValueOnce({ data: author })
      .mockResolvedValueOnce({ data: settings }),
  };
  const admin = {
    from: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: settings }),
  };
  const gate = vi.fn().mockResolvedValue(null);
  return { db, admin, gate };
}
describe("Лента и согласие", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("доступ только к выбранному автору, без сырых полей, неготовых и повреждённых карточек", async () => {
    vi.stubEnv("XREELS_DAILY_SCRIPTS", undefined);
    const { db, gate } = fixture();
    db.limit.mockResolvedValue({
      data: [
        batch,
        { ...batch, user_id: "another" },
        { ...batch, account_key: "instagram:abc" },
        { ...batch, scripts: null },
        { ...batch, scripts: [{ ...script, hook: "не тот хук" }] },
      ],
    });
    const result = await readDailyFeed(db as never, scope, gate);
    expect(result).toEqual({
      availability: "paused",
      settings: {
        enabled: true,
        count: 3,
        timeZone: "Europe/Moscow",
        lang: "ru",
        topics: ["Как выбрать кофе"],
        sourceMode: "memory",
      },
      days: [{ day: "2026-10-12", scripts: [script] }],
    });
    expect(db.eq.mock.calls.slice(-2)).toEqual([
      ["user_id", "owner"],
      ["account_key", "author"],
    ]);
    expect(gate).not.toHaveBeenCalled();
  });
  it("не принимает userId клиента, неявный выбор, ложный часовой пояс или дробное количество", () => {
    for (const patch of [
      { userId: "foreign" },
      { enabled: undefined },
      { accountId: undefined },
      { accountId: "" },
      { count: 2.5 },
      { count: 4 },
      { topics: ["https://example.test"] },
      { topics: ["SAME", "same"] },
      { topics: ["Один", "Два", "Три", "Четыре"] },
      { sourceMode: "memory_plus_news" },
      { timeZone: "Fake/Moscow" },
      { timeZone: "" },
    ])
      expect(dailyChange.safeParse({ ...change, ...patch }).success).toBe(false);
  });
  it("включает только после opt-in, с готовой памятью, доступом и флагом", async () => {
    vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
    const { db, admin, gate } = fixture();
    expect(await changeDailySettings(db as never, admin as never, "owner", change, gate)).toBe(
      true,
    );
    expect(admin.upsert).toHaveBeenCalledExactlyOnceWith(settings, {
      onConflict: "user_id,account_key",
    });
    for (const mode of ["missing", "paused", "unpaid"]) {
      const w = fixture();
      if (mode === "missing") w.db.maybeSingle.mockReset().mockResolvedValue({ data: null });
      if (mode === "unpaid") w.gate.mockResolvedValue("subscription");
      vi.stubEnv("XREELS_DAILY_SCRIPTS", mode === "paused" ? undefined : "true");
      expect(
        await changeDailySettings(w.db as never, w.admin as never, "owner", change, w.gate),
      ).toBe(false);
      expect(w.admin.from).not.toHaveBeenCalled();
    }
  });
  it("на смонтированном стенде ключ обычного OKI не включает ежедневный воркер или новую подписку", async () => {
    vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
    vi.stubEnv("OKI_XAI_API_KEY", "synthetic-chat-provider-only");
    const { db, admin } = fixture();
    const result = await readDailyFeed(db as never, scope, stagedDailyScriptGate);
    expect(result).toMatchObject({ availability: "paused", days: [{ scripts: [script] }] });
    const mutation = fixture();
    await expect(
      changeDailySettings(
        mutation.db as never,
        admin as never,
        "owner",
        change,
        stagedDailyScriptGate,
      ),
    ).resolves.toBe(false);
    expect(admin.from).not.toHaveBeenCalled();
  });
  it("позволяет выключить после окончания подписки даже без ключей модели", async () => {
    const { db, admin, gate } = fixture();
    vi.stubEnv("XREELS_DAILY_SCRIPTS", undefined);
    admin.single.mockResolvedValue({ data: { ...settings, enabled: false } });
    expect(
      await changeDailySettings(
        db as never,
        admin as never,
        "owner",
        { enabled: false, accountId: null },
        gate,
      ),
    ).toBe(true);
    expect(gate).not.toHaveBeenCalled();
    expect(admin.eq.mock.calls).toEqual([
      ["user_id", "owner"],
      ["account_key", "author"],
    ]);
  });
});
