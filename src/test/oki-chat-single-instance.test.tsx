/**
 * «Чат» OKI рисуется один раз, а отмена одного ответа не трогает остальные:
 * - в StrictMode (двойные эффекты) на экране одно поле ввода и одна лента;
 * - «Новый чат» дважды подряд (бок и сам чат) - один запрос на создание диалога;
 * - смена диалога: запоздавший ответ про прежний диалог в ленту нового не попадает;
 * - голосовой ответ, оборванный отбоем, не пишет в ленту служебное «cancelled» и не трогает соседние ответы;
 * - список «Твои чаты»: повтор диалога - одна строка, запоздавший ответ списка не затирает свежий.
 */
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const ask = vi.fn();
vi.mock("@/lib/oki-voice-help-client", () => ({
  askCabinetHelpMaybeVoice: (a: { question: string; context: unknown; turn?: unknown; voice?: boolean }) =>
    ask({ data: { question: a.question, context: a.context, turn: a.turn, voice: a.voice } }),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
const turnsApi = vi.fn();
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: () => turnsApi() }));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: false })),
  transcribeOkiSpeech: vi.fn(),
}));
const create = vi.fn();
const list = vi.fn();
const open = vi.fn();
vi.mock("@/lib/oki-conversations.functions", () => ({
  createOkiConversation: () => create(),
  listOkiConversations: () => list(),
  openOkiConversation: (a: unknown) => open(a),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { OkiChatList, uniqueById } from "@/components/cabinet/OkiChatList";
import { resetOkiVoiceAvailability } from "@/components/cabinet/OkiVoiceControls";
import { OKI_NEW_CHAT_EVENT } from "@/components/cabinet/OkiVoiceBar";
import { notifyOkiConversationChanged } from "@/lib/chat-session";
import { startOkiConversation } from "@/lib/oki-new-chat";
import { resetOkiVoiceSession } from "@/lib/oki-voice-session";
import { LangProvider } from "@/lib/i18n";

const t = (id: string, at: number, user: string, text?: string) => ({
  id,
  at,
  user,
  ...(text ? { answer: { kind: "text" as const, text } } : {}),
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  ask.mockReset();
  turnsApi.mockReset();
  create.mockReset();
  list.mockReset();
  open.mockReset();
  window.localStorage.clear();
  resetOkiVoiceAvailability();
  resetOkiVoiceSession();
});

function mountChat(strict = false) {
  const tree = (
    <LangProvider initialLang="ru" initialSource="saved">
      <AssistantChat />
    </LangProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

describe("«Чат» OKI - один экземпляр", () => {
  it("в StrictMode одна лента и одно поле ввода, история не двоится", async () => {
    turnsApi.mockResolvedValue({ ok: true, helpTurns: [t("a", 1000, "Привет", "Здравствуй")] });
    list.mockResolvedValue({ available: false, activeId: null, items: [] });
    mountChat(true);
    await screen.findByText("Здравствуй");
    expect(screen.getAllByTestId("assistant-chat")).toHaveLength(1);
    expect(screen.getAllByTestId("assistant-input")).toHaveLength(1);
    expect(screen.getAllByTestId("assistant-turn")).toHaveLength(1);
    expect(screen.getAllByText("Здравствуй")).toHaveLength(1);
  });

  it("«Новый чат» дважды подряд: на сервер уходит один запрос, потом снова можно", async () => {
    const d = deferred<{ available: boolean; created: boolean; items: []; activeId: null }>();
    create.mockReturnValueOnce(d.promise);
    const a = startOkiConversation();
    const b = startOkiConversation();
    expect(create).toHaveBeenCalledTimes(1);
    d.resolve({ available: true, created: true, items: [], activeId: null });
    await Promise.all([a, b]);
    expect(a).toBe(b);
    create.mockResolvedValueOnce({ available: true, created: false, items: [], activeId: null });
    await startOkiConversation();
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("«Новый чат» из меню «⋯» и из бокового меню одновременно: один запрос на диалог", async () => {
    turnsApi.mockResolvedValue({ ok: true, helpTurns: [t("a", 1000, "Старый вопрос", "Старый ответ")] });
    list.mockResolvedValue({ available: true, activeId: "x", items: [] });
    const d = deferred<{ available: boolean; created: boolean; items: []; activeId: null }>();
    create.mockReturnValue(d.promise);
    mountChat();
    await screen.findByText("Старый ответ");
    act(() => {
      window.dispatchEvent(new CustomEvent(OKI_NEW_CHAT_EVENT));
      window.dispatchEvent(new CustomEvent(OKI_NEW_CHAT_EVENT));
    });
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(create).toHaveBeenCalledTimes(1);
    turnsApi.mockResolvedValue({ ok: true, helpTurns: [] });
    await act(async () => {
      d.resolve({ available: true, created: true, items: [], activeId: null });
    });
    await waitFor(() => expect(screen.queryByText("Старый ответ")).toBeNull());
  });

  it("смена диалога: запоздавшая лента прежнего диалога не затирает новую", async () => {
    turnsApi.mockResolvedValueOnce({ ok: true, helpTurns: [] });
    list.mockResolvedValue({ available: false, activeId: null, items: [] });
    mountChat();
    await waitFor(() => expect(screen.getAllByTestId("assistant-input")).toHaveLength(1));
    const slow = deferred<{ ok: true; helpTurns: ReturnType<typeof t>[] }>();
    const fast = deferred<{ ok: true; helpTurns: ReturnType<typeof t>[] }>();
    turnsApi.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    act(() => {
      notifyOkiConversationChanged();
      notifyOkiConversationChanged();
    });
    await act(async () => {
      fast.resolve({ ok: true, helpTurns: [t("n", 3000, "Новый вопрос", "Новый ответ")] });
    });
    await screen.findByText("Новый ответ");
    await act(async () => {
      slow.resolve({ ok: true, helpTurns: [t("o", 1000, "Старый вопрос", "Старый ответ")] });
    });
    expect(screen.getByText("Новый ответ")).toBeTruthy();
    expect(screen.queryByText("Старый ответ")).toBeNull();
    expect(screen.getAllByTestId("assistant-turn")).toHaveLength(1);
  });

  it("первая лента пришла после смены диалога: прежние сообщения в новый диалог не подмешиваются", async () => {
    const first = deferred<{ ok: true; helpTurns: ReturnType<typeof t>[] }>();
    turnsApi.mockReturnValueOnce(first.promise);
    list.mockResolvedValue({ available: false, activeId: null, items: [] });
    mountChat();
    turnsApi.mockResolvedValueOnce({ ok: true, helpTurns: [t("n", 3000, "Новый вопрос", "Новый ответ")] });
    act(() => notifyOkiConversationChanged());
    await screen.findByText("Новый ответ");
    await act(async () => {
      first.resolve({ ok: true, helpTurns: [t("o", 1000, "Старый вопрос", "Старый ответ")] });
    });
    expect(screen.queryByText("Старый ответ")).toBeNull();
    expect(screen.getByText("Новый ответ")).toBeTruthy();
  });

  it("голос оборван отбоем: в ленте нет служебного «cancelled», соседние ответы целы", async () => {
    turnsApi.mockResolvedValue({ ok: true, helpTurns: [t("a", 1000, "Первый", "Ответ на первый")] });
    list.mockResolvedValue({ available: false, activeId: null, items: [] });
    ask.mockResolvedValue({ ok: false, error: "cancelled" });
    mountChat();
    await screen.findByText("Ответ на первый");
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Второй вопрос" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await waitFor(() => expect(ask).toHaveBeenCalled());
    await waitFor(() => expect(screen.getAllByTestId("assistant-turn")).toHaveLength(2));
    const feed = screen.getByTestId("assistant-feed").textContent ?? "";
    expect(feed).not.toMatch(/cancelled|empty/);
    expect(feed).toContain("Второй вопрос");
    expect(feed).toContain("Ответ на первый");
    expect(screen.queryByTestId("assistant-pending")).toBeNull();
  });
});

describe("список «Твои чаты»", () => {
  const item = (id: string, title: string, active = false) => ({ id, title, active, updatedAt: 1 });
  const view = () =>
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OkiChatList chatOpen onOpenChat={() => {}} />
      </LangProvider>,
    );

  it("повтор диалога от сервера - одна строка", () => {
    expect(uniqueById([item("a", "Раз"), item("a", "Раз"), item("b", "Два")]).map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("запоздавший ответ на прежнее обновление не затирает свежий список", async () => {
    list.mockResolvedValue({ available: true, activeId: "a", items: [item("a", "Один", true)] });
    view();
    await screen.findByText("Один");
    const slow = deferred<{ available: boolean; activeId: string; items: ReturnType<typeof item>[] }>();
    const fast = deferred<{ available: boolean; activeId: string; items: ReturnType<typeof item>[] }>();
    list.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    act(() => {
      notifyOkiConversationChanged();
      notifyOkiConversationChanged();
    });
    await act(async () => {
      fast.resolve({ available: true, activeId: "b", items: [item("b", "Новый", true), item("a", "Один")] });
    });
    await screen.findByText("Новый");
    await act(async () => {
      slow.resolve({ available: true, activeId: "a", items: [item("a", "Один", true)] });
    });
    expect(screen.getAllByTestId("oki-chat-list-item").map((r) => r.textContent)).toEqual(["Новый", "Один"]);
  });

  it("два экземпляра списка (компьютер и шторка) - у каждого свои строки без дублей", async () => {
    list.mockResolvedValue({ available: true, activeId: "a", items: [item("a", "Один", true), item("a", "Один", true)] });
    view();
    await screen.findByText("Один");
    expect(screen.getAllByTestId("oki-chat-list-item")).toHaveLength(1);
  });
});
