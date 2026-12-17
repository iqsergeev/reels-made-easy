import { afterEach, describe, expect, it, vi } from "vitest";
import { callAiModelText } from "@/lib/ai-model-call.server";
import { xaiChatText } from "@/lib/ai-client.server";
import { runDailyScriptsWithModel } from "@/lib/daily-script-model.server";
vi.mock("@/lib/ai-client.server", () => ({ useXai: () => true, xaiChatText: vi.fn() }));

const scope = { userId: "private-owner", accountId: "selected_id" };
const target = { user_id: scope.userId, account_key: "instagram:selected_id" };
const link = { user_id: scope.userId, zernio_account_id: scope.accountId, platform: "instagram" };
const brief = {
  ...target,
  status: "completed",
  brand_profile: "1. Кто автор и ниша\nГончарное дело\n6. Тон и язык\nКоротко",
};
function manual() {
  const freshBrief = { ...brief, analyzed_at: new Date(Date.now() - 3_600_000).toISOString() };
  const db = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    maybeSingle: vi
      .fn()
      .mockResolvedValueOnce({
        data: { ...target, daily_count: 1, lang: "ru", time_zone: "Europe/Moscow", enabled: true },
      })
      .mockResolvedValueOnce({ data: link })
      .mockResolvedValueOnce({ data: freshBrief })
      .mockResolvedValueOnce({ data: link })
      .mockResolvedValueOnce({ data: freshBrief }),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: "claim" } }),
  };
  const dispatch = vi.fn((request: Parameters<typeof callAiModelText>[0], _key: string) =>
    callAiModelText(request),
  );
  const run = () =>
    runDailyScriptsWithModel(db as never, scope, {
      call: { surface: "responses", model: "offline-fixture" },
      authorize: async () => true,
      dispatch,
    });
  return { run, db, dispatch };
}
describe("Ручная проверка адаптера в изоляции", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });
  it("проходит через штатную обёртку и подставной транспорт; тема, схема и хук доходят без утечки идентификаторов в текст", async () => {
    vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
    vi.mocked(xaiChatText).mockResolvedValueOnce(
      '```json\n{"scripts":[{"title":"Первая чашка","hook":"Глина трескается?","beats":["Дай ей просохнуть равномерно."]}]}\n```',
    );
    const task = manual();
    const out = await task.run();
    expect(out).toMatchObject({
      state: "ready",
      scripts: [
        {
          title: "Первая чашка",
          hook: "Глина трескается?",
          script: "Глина трескается?\nДай ей просохнуть равномерно.",
        },
      ],
    });
    expect(task.dispatch.mock.calls[0]?.[1]).toContain("instagram:selected_id");
    expect(xaiChatText).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(xaiChatText).mock.calls[0]![0];
    const messages = JSON.stringify(payload.messages);
    expect(messages).toContain("Гончарное дело");
    expect(messages).not.toMatch(/private-owner|selected_id/);
    expect(payload.json?.name).toBe("daily_scripts");
    expect(payload.kind).toBe("daily-scripts");
  });
  it("не отправляет модельный запрос по умолчанию и не сохраняет повреждённый ответ", async () => {
    vi.stubEnv("XREELS_DAILY_SCRIPTS", undefined);
    expect(await manual().run()).toEqual({ state: "disabled" });
    expect(xaiChatText).not.toHaveBeenCalled();
    vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
    vi.mocked(xaiChatText).mockResolvedValueOnce("not JSON");
    const broken = manual();
    expect(await broken.run()).toEqual({ state: "needs_review" });
    expect(xaiChatText).toHaveBeenCalledTimes(1);
    expect(broken.db.update).not.toHaveBeenCalled();
  });
});
