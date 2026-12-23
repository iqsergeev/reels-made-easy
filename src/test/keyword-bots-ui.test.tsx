import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/keyword-bots.functions", () => ({
  listKeywordBots: vi.fn(),
  keywordBotSummaries: vi.fn(),
  retryKeywordBotSync: vi.fn(),
  saveKeywordBot: vi.fn(),
  setKeywordBotActive: vi.fn(),
  duplicateKeywordBot: vi.fn(),
  deleteKeywordBot: vi.fn(),
  keywordBotStats: vi.fn(),
  keywordBotPosts: vi.fn(),
  keywordBotWords: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: vi.fn() }));

import { KeywordBotsScreen } from "@/components/cabinet/keyword-bots/KeywordBotsScreen";
import type { KeywordBotsApi } from "@/components/cabinet/keyword-bots/api";
import { LangProvider } from "@/lib/i18n";
import { defaultKeywordBotDraft, type KeywordBot } from "@/lib/keyword-bots";

afterEach(cleanup);

const bot = (p: Partial<KeywordBot> = {}): KeywordBot => ({
  ...defaultKeywordBotDraft("ru", { platform: "instagram", id: "acc_1", username: "alex.sergeev_live" }),
  keywords: ["ДОСТУП"],
  linkUrl: "https://x.ru/g",
  id: "11111111-1111-4111-8111-111111111111",
  createdAt: "2026-11-30T00:00:00.000Z",
  liveKeywords: ["ДОСТУП"],
  syncError: null,
  synced: true,
  summary: { contacts: 12, conversion: 25, runs: 15 },
  ...p,
});

function api(over: Partial<KeywordBotsApi> = {}, bots: KeywordBot[] = [bot()], accounts = [{ platform: "instagram" as const, id: "acc_1", username: "alex.sergeev_live" }]): KeywordBotsApi {
  return {
    list: vi.fn(async () => ({ ok: true as const, bots, accounts, workshopWords: ["ГАЙД"] })),
    summaries: vi.fn(async () => []),
    retrySync: vi.fn(async () => ({ ok: true as const, bot: bot() })),
    save: vi.fn(async (_id, draft) => ({ ok: true as const, bot: bot({ ...draft, id: "22222222-2222-4222-8222-222222222222", summary: null }) })),
    setActive: vi.fn(async () => ({ ok: true as const })),
    duplicate: vi.fn(),
    remove: vi.fn(async () => ({ ok: true as const })),
    stats: vi.fn(async () => ({
      ok: true as const,
      truncated: false,
      contacts: [],
      started: 3,
      gotLink: 2,
      opened: 1,
      chart: [{ day: "2026-11-30", clients: 3 }],
    })),
    posts: vi.fn(async () => ({ ok: true as const, posts: [] })),
    ...over,
  };
}

const wrap = (node: React.ReactNode) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );

function openMenu() {
  const trigger = screen.getByTestId("keyword-bot-menu");
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.keyDown(trigger, { key: "Enter" });
}

describe("«Кодовые слова»: список ботов", () => {
  it("bot card: handle, «СЛОВО в Комментарий», «Включена», counters", async () => {
    wrap(<KeywordBotsScreen onBack={() => {}} api={api()} />);
    const card = await screen.findByTestId("keyword-bot-item");
    expect(within(card).getByText("@alex.sergeev_live")).toBeTruthy();
    expect(within(card).getByText("ДОСТУП в Комментарий")).toBeTruthy();
    expect(within(card).getByTestId("keyword-bot-status").textContent).toContain("Включена");
    expect(within(card).getByText("12")).toBeTruthy();
    expect(within(card).getByText("25%")).toBeTruthy();
    expect(within(card).getByText("15")).toBeTruthy();
  });

  it("shows rules and opens their editor without waiting for provider counters", async () => {
    const current = bot({ summary: null });
    let finish!: (value: Awaited<ReturnType<KeywordBotsApi["summaries"]>>) => void;
    const slow = new Promise<Awaited<ReturnType<KeywordBotsApi["summaries"]>>>((resolve) => {
      finish = resolve;
    });
    const a = api({ summaries: vi.fn(() => slow) }, [current]);
    wrap(<KeywordBotsScreen api={a} />);
    const card = await screen.findByTestId("keyword-bot-item");
    expect(a.summaries).toHaveBeenCalledWith([current.id]);
    expect(screen.getByTestId("keyword-bot-create")).toBeEnabled();
    expect(within(card).getAllByText("-")).toHaveLength(3);
    openMenu();
    fireEvent.click(await screen.findByText("Редактировать"));
    expect(await screen.findByText("Шаг 2 из 3")).toBeInTheDocument();
    await act(async () => finish([{ id: current.id, summary: { contacts: 7, conversion: 25, runs: 15 } }]));
    expect(screen.getByText("Шаг 2 из 3")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Назад"));
    expect(within(await screen.findByTestId("keyword-bot-item")).getByText("7")).toBeInTheDocument();
  });

  it("does not reconnect a failed rule just because the page was opened", async () => {
    const broken = bot({ syncError: "unavailable", synced: false, summary: null });
    const a = api({}, [broken]);
    wrap(<KeywordBotsScreen api={a} />);
    const retry = await screen.findByRole("button", { name: "Повторить подключение" });
    expect(a.retrySync).not.toHaveBeenCalled();
    expect(a.save).not.toHaveBeenCalled();
    fireEvent.click(retry);
    await waitFor(() => expect(a.retrySync).toHaveBeenCalledOnce());
    expect(a.retrySync).toHaveBeenCalledWith(broken.id);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Повторить подключение" })).toBeNull());
  });

  it("three-dots menu has all actions; delete needs confirmation", async () => {
    const a = api();
    wrap(<KeywordBotsScreen onBack={() => {}} api={a} />);
    await screen.findByTestId("keyword-bot-item");
    openMenu();
    for (const label of ["Выключить", "Редактировать", "Аналитика", "Контакты", "Ссылка на автоматизацию", "Дублировать", "Настройки", "Удалить автоматизацию"]) {
      expect(await screen.findByRole("menuitem", { name: new RegExp(label) })).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId("keyword-bot-delete"));
    expect(a.remove).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId("keyword-bot-delete-confirm"));
    await waitFor(() => expect(a.remove).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111"));
    await waitFor(() => expect(screen.queryByTestId("keyword-bot-item")).toBeNull());
  });
});

describe("«Кодовые слова»: мастер", () => {
  it("3 steps, keyword tags by Enter and comma, creates and shows «Настройка завершена»", async () => {
    const a = api({}, []);
    wrap(<KeywordBotsScreen onBack={() => {}} api={a} />);
    fireEvent.click(await screen.findByTestId("keyword-bot-create"));
    expect(screen.getByText("Шаг 1 из 3")).toBeTruthy();
    expect(screen.getAllByTestId("keyword-phone-preview").length).toBeGreaterThan(0);
    const input = screen.getByLabelText("Кодовые слова");
    fireEvent.change(input, { target: { value: "доступ" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "хочу," } });
    const tags = screen.getByTestId("keyword-tag-input");
    expect(tags.textContent).toContain("ДОСТУП");
    expect(tags.textContent).toContain("ХОЧУ");
    fireEvent.click(screen.getByTestId("kw-next"));
    expect(await screen.findByText("Шаг 2 из 3")).toBeTruthy();
    // Без ссылки дальше нельзя.
    fireEvent.click(screen.getByTestId("kw-next"));
    expect((await screen.findByTestId("kw-error")).textContent).toMatch(/https/);
    fireEvent.change(screen.getByLabelText("Ссылка на лид-магнит"), { target: { value: "https://x.ru/g" } });
    fireEvent.click(screen.getByTestId("kw-next"));
    expect(await screen.findByText("Шаг 3 из 3")).toBeTruthy();
    expect(screen.getByText("Напоминание через 10 минут")).toBeTruthy();
    fireEvent.click(screen.getByText("Добавить"));
    expect(screen.getByRole("button", { name: "Создать" })).toBeTruthy();
    fireEvent.click(screen.getByTestId("kw-next"));
    expect(await screen.findByText("Настройка завершена")).toBeTruthy();
    expect(screen.getByText("Как протестировать")).toBeTruthy();
    const [, draft] = (a.save as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(draft).toMatchObject({ accountId: "acc_1", linkUrl: "https://x.ru/g" });
    expect(draft.keywords).toEqual(expect.arrayContaining(["ДОСТУП", "ХОЧУ"]));
  });

  it("no account: «Продолжить с Instagram» and «Продолжить с Facebook»", async () => {
    const ig = vi.fn();
    const fb = vi.fn();
    wrap(<KeywordBotsScreen onBack={() => {}} api={api({}, [], [])} onConnectInstagram={ig} onConnectFacebook={fb} />);
    await screen.findByTestId("keyword-bots-connect-step");
    // Без аккаунта конструктор и кнопка «Создать автоматизацию» не показываются.
    expect(screen.queryByTestId("keyword-bot-create")).toBeNull();
    expect(screen.queryByTestId("keyword-bot-wizard")).toBeNull();
    expect(screen.queryByText("Автоматизаций пока нет. Создай первую - это пара минут.")).toBeNull();
    fireEvent.click(screen.getByText("Продолжить с Instagram"));
    fireEvent.click(screen.getByText("Продолжить с Facebook"));
    expect(ig).toHaveBeenCalled();
    expect(fb).toHaveBeenCalled();
  });

  it("no account but existing bots: still only the connect step", async () => {
    wrap(<KeywordBotsScreen api={api({}, [bot()], [])} onConnectInstagram={() => {}} onConnectFacebook={() => {}} />);
    await screen.findByTestId("keyword-bots-connect-step");
    expect(screen.queryByTestId("keyword-bot-item")).toBeNull();
  });

  it("facebook account connected: constructor is available", async () => {
    wrap(
      <KeywordBotsScreen
        api={api({}, [], [{ platform: "facebook" as const, id: "fb_1", username: "Page" } as never])}
      />,
    );
    expect(await screen.findByTestId("keyword-bot-create")).toBeTruthy();
    expect(screen.queryByTestId("keyword-bots-connect-step")).toBeNull();
  });

  it("analytics: periods and the funnel", async () => {
    const a = api();
    wrap(<KeywordBotsScreen onBack={() => {}} api={a} />);
    await screen.findByTestId("keyword-bot-item");
    openMenu();
    fireEvent.click(await screen.findByText("Аналитика"));
    const funnel = await screen.findByTestId("keyword-bot-funnel");
    expect(funnel.textContent).toContain("Запустили");
    expect(funnel.textContent).toContain("Получили ссылку");
    expect(funnel.textContent).toContain("Открыли");
    fireEvent.click(screen.getByRole("radio", { name: "30 дней" }));
    await waitFor(() => expect(a.stats).toHaveBeenLastCalledWith("11111111-1111-4111-8111-111111111111", 30));
    fireEvent.click(screen.getByRole("radio", { name: "Всё время" }));
    await waitFor(() => expect(a.stats).toHaveBeenLastCalledWith("11111111-1111-4111-8111-111111111111", 0));
  });
});
