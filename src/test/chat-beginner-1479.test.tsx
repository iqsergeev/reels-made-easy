import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const modelStatus = vi.fn(async (): Promise<import("@/lib/ai-models").OkiTextChatMode> => "openai-smart");
vi.mock("@/lib/oki-text-mode.functions", () => ({ getOkiTextMode: () => modelStatus() }));
const mcpStatus = vi.fn<() => Promise<import("@/lib/mcp-status.functions").McpStatus>>();
vi.mock("@/lib/mcp-status.functions", () => ({ getMcpStatus: () => mcpStatus() }));
const noMcp = { ok: true, connected: false, lastUsedAt: null, client: null, keys: 0, reachable: null, clients: {} };

const ask = vi.fn();
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/oki-voice-help-client", () => ({
  askCabinetHelpMaybeVoice: (a: { question: string; context: unknown; turn?: unknown; voice?: boolean }) =>
    ask({ data: { question: a.question, context: a.context, turn: a.turn, voice: a.voice } }),
}));
const proactive = vi.fn(async () => null as unknown);
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: () => proactive() }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })),
}));

const voiceStatus = vi.fn(async () => ({ available: false }));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: () => voiceStatus(),
  transcribeOkiSpeech: vi.fn(),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { resetOkiVoiceAvailability } from "@/components/cabinet/OkiVoiceControls";
import { endOkiVoiceSession, resetOkiVoiceSession } from "@/lib/oki-voice-session";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { casualHelpText, fallbackHelpText, isGreeting, looksLikeUnpackGate, mentionsProvider, rewriteDirectionToNiche } from "@/lib/cabinet-help";
import { isChatSectionId } from "@/lib/cabinet-chat-links";

afterEach(() => {
  cleanup();
  ask.mockReset();
  modelStatus.mockReset();
  modelStatus.mockResolvedValue("openai-smart");
  voiceStatus.mockReset();
  voiceStatus.mockResolvedValue({ available: false });
  window.localStorage.clear();
  resetOkiVoiceAvailability();
});

function wrap(props: Partial<React.ComponentProps<typeof AssistantChat>> = {}) {
  const onReady = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AssistantChat onReady={onReady} {...props} />
    </LangProvider>,
  );
  return { onReady };
}

import { resetTypedCache, TYPED_KEY, collectTypedIds } from "@/lib/chat-typed";
import { readChatScroll, restoreTarget, saveChatScroll, SCROLL_KEY, AT_END_PX } from "@/lib/chat-scroll";

beforeEach(() => {
  mcpStatus.mockReset().mockResolvedValue(noMcp);
  resetTypedCache();
  window.sessionStorage.clear();
});

const history = [
  { id: "h1", at: 1, user: "Первый вопрос", answer: { kind: "text" as const, text: "Ответ из истории один" } },
  { id: "h2", at: 2, user: "Второй вопрос", answer: { kind: "text" as const, text: "Ответ из истории два" } },
];

describe("1.479: стартовый экран для новичка", () => {
  it("компактный старт сохраняет вход к первому Reels без вызова модели", async () => {
    const onOpenCapability = vi.fn();
    const { onReady } = wrap({ onOpenCapability });
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: "Привет, я OKI" })).toBeVisible();
    expect(screen.getByTestId("assistant-start-chips").querySelectorAll("button")).toHaveLength(2);
    expect(screen.queryByTestId("assistant-start-utp")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Что ты умеешь?" }));
    fireEvent.click(screen.getByText("Создать контент"));
    fireEvent.click(screen.getByRole("button", { name: "Видео с подложкой" }));
    expect(onOpenCapability).toHaveBeenCalledExactlyOnceWith({ type: "kind", kind: "backing" });
    expect(ask).not.toHaveBeenCalled();
  });

  it("видео остаётся в меню вложений; выбор файла не отправляет запрос", async () => {
    const { onReady } = wrap();
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    expect(screen.queryByTestId("assistant-start-add-video")).toBeNull();
    const clicked = vi.spyOn(screen.getByTestId("chat-attach-input-video"), "click");
    fireEvent.keyDown(screen.getByTestId("assistant-start-plus"), { key: "Enter" });
    fireEvent.click(await screen.findByTestId("chat-attach-video"));
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
    clicked.mockRestore();
  });

  it("тексты подсказок: «ты», без длинного тире и сторонних названий", () => {
    const all = JSON.stringify(ru.assistantChat.start.focusedExamples);
    expect(all).not.toMatch(/—|\bвы\b|\bвас\b|Grok|xAI|Zernio|Virale|Viralia|ChatPlace/i);
  });
});

describe("режим ответа берётся с сервера", () => {
  it("оставляет Grok активным, показывает закрытый Смарт и отдельно ведёт в настройки MCP без запроса к модели", async () => {
    window.localStorage.setItem("xreels.chat_ai_model", "gemini-3.8-flash");
    modelStatus.mockResolvedValue("grok");
    const onOpenSection = vi.fn();
    wrap({ initialTurns: [], onOpenSection });
    await waitFor(() => expect(screen.getByTestId("chat-model-label")).toHaveTextContent("Grok"));
    expect(screen.queryByTestId("mcp-status-badge")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("chat-mode-trigger"));
    const menu = await screen.findByTestId("chat-model-menu");
    expect(menu).toHaveTextContent("Для текстовых ответов OKI использует настроенный Grok.");
    expect(menu).not.toHaveTextContent(/Gemini|OpenAI/);
    expect(within(menu).getByText("Подключить MCP")).toBeVisible();
    expect(within(menu).getByText("Подключить внешний MCP-сервис к агенту OKI в xReels пока нельзя.")).toBeVisible();
    const smart = within(menu).getByRole("button", { name: "Смарт-режим" });
    expect(smart).toBeDisabled();
    expect(smart).toHaveAccessibleDescription("Нужно подтверждённое подключение MCP-сервиса к агенту OKI в xReels.");
    fireEvent.click(smart);
    expect(onOpenSection).not.toHaveBeenCalled();
    const setup = within(menu).getByRole("link", { name: "Подключить xReels к другому ассистенту" });
    expect(setup).toHaveAttribute("href", "/cabinet?section=mcp");
    fireEvent.click(setup);
    expect(onOpenSection).toHaveBeenCalledExactlyOnceWith("mcp");
    expect(screen.getByTestId("chat-model-label")).toHaveTextContent("Grok");
    expect(modelStatus).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
  });

  it("не разблокирует Смарт в открытом чате при реальном входящем подключении Grok к xReels", async () => {
    modelStatus.mockResolvedValue("grok");
    const at = new Date().toISOString();
    mcpStatus.mockResolvedValue({ ...noMcp, connected: true, keys: 1, client: "Grok",
      lastUsedAt: at, reachable: true, clients: { grok: at } });
    wrap({ initialTurns: history });
    await waitFor(() => expect(screen.getByTestId("chat-model-label")).toHaveTextContent("Grok"));
    await waitFor(() => expect(screen.getByTestId("mcp-status-badge-text")).toHaveTextContent("MCP подключён · Grok"));
    fireEvent.click(screen.getByTestId("chat-mode-trigger"));
    const menu = await screen.findByTestId("chat-model-menu");
    expect(within(menu).getByRole("button", { name: "Смарт-режим" })).toBeDisabled();
    expect(ask).not.toHaveBeenCalled();
  });

  it("в начатом чате при недоступности не обещает моделей и показывает статус", async () => {
    modelStatus.mockResolvedValue("unavailable");
    wrap({ initialTurns: history });
    await waitFor(() => expect(screen.getByTestId("chat-model-label")).toHaveTextContent("Модель недоступна"));
    fireEvent.click(screen.getByTestId("chat-mode-trigger"));
    const menu = await screen.findByTestId("chat-model-menu");
    expect(menu).not.toHaveTextContent(/Gemini|OpenAI|Grok|Смарт/);
    expect(modelStatus).toHaveBeenCalledTimes(1);
  });
});

describe("1.479: история не печатается машинкой заново", () => {
  it("лента из истории - сразу целиком, без приветствия", async () => {
    wrap({ initialTurns: history });
    await screen.findByText("Ответ из истории два");
    expect(document.querySelectorAll("[data-typing=true]").length).toBe(0);
    expect(screen.queryByTestId("assistant-greeting")).toBeNull();
  });

  it("показывает текущий режим модели в открытом диалоге", async () => {
    wrap({ initialTurns: history });
    await screen.findByText("Ответ из истории два");
    expect(screen.getAllByTestId("chat-mode-trigger")).toHaveLength(1);
    await waitFor(() => expect(screen.getByTestId("chat-model-label").textContent).toBe(ru.assistantChat.modelPicker.smart));
    fireEvent.click(screen.getByTestId("chat-mode-trigger"));
    const menu = await screen.findByTestId("chat-model-menu");
    expect(menu).toHaveTextContent(ru.assistantChat.modelPicker.smartHint);
    expect(within(menu).queryByRole("button", { name: "Смарт-режим" })).toBeNull();
    expect(within(menu).queryByText("Подключить MCP")).toBeNull();
  });

  it("новый ответ печатается один раз; повторный показ ленты (remount) - сразу целиком", async () => {
    ask.mockResolvedValue({ ok: true, intent: "help", answer: { kind: "text", text: "Свежий ответ помощника" } });
    wrap({ initialTurns: [] });
    fireEvent.change(screen.getByTestId("assistant-input"), { target: { value: "Привет" } });
    fireEvent.click(screen.getByTestId("assistant-send"));
    await waitFor(() => expect(document.querySelectorAll("[data-typing=true]").length).toBe(1));
    const stored = JSON.parse(window.localStorage.getItem(TYPED_KEY) ?? "[]") as string[];
    expect(stored.length).toBe(1);
    const id = stored[0]!;
    cleanup();
    // Тот же ход снова пришёл с сервера (возврат в чат): печати нет.
    wrap({ initialTurns: [{ id, at: Date.now(), user: "Привет", answer: { kind: "text", text: "Свежий ответ помощника" } }] });
    await screen.findAllByText("Свежий ответ помощника");
    expect(document.querySelectorAll("[data-typing=true]").length).toBe(0);
  });

  it("collectTypedIds: только ход, бывший в ожидании на этом показе, и только один раз", () => {
    const store = new Set<string>();
    const s = { has: (x: string) => store.has(x), add: (x: string) => void store.add(x) };
    const live = new Set<string>();
    const anim = new Set<string>();
    collectTypedIds([{ id: "a", answer: { t: 1 } }, { id: "b", pending: true }], live, anim, s);
    expect([...anim]).toEqual([]);
    collectTypedIds([{ id: "a", answer: { t: 1 } }, { id: "b", answer: { t: 2 } }], live, anim, s);
    expect([...anim]).toEqual(["b"]);
    // новый показ: b уже напечатан раньше
    const anim2 = collectTypedIds([{ id: "b", pending: true }], new Set(), new Set(), s);
    collectTypedIds([{ id: "b", answer: { t: 2 } }], new Set(["b"]), anim2, s);
    expect([...anim2]).toEqual([]);
  });
});

describe("1.479: позиция прокрутки чата", () => {
  it("помнит расстояние до конца ленты; у конца - позиции нет (откроется внизу)", () => {
    saveChatScroll("c1", 500);
    expect(readChatScroll("c1")).toBe(500);
    saveChatScroll("c1", AT_END_PX - 1);
    expect(readChatScroll("c1")).toBeNull();
    expect(window.sessionStorage.getItem(SCROLL_KEY)).toBe("{}");
  });

  it("restoreTarget: нет позиции - конец ленты, есть - то же место от конца, никогда не верх", () => {
    const el = { scrollHeight: 3000, clientHeight: 800 };
    expect(restoreTarget(el, null)).toEqual({ top: 2200, stick: true });
    expect(restoreTarget(el, 700)).toEqual({ top: 1500, stick: false });
    expect(restoreTarget(el, 99999)).toEqual({ top: 0, stick: false });
  });

  it("открытие чата с историей ставит ленту в конец (без сохранённой позиции)", async () => {
    const proto = Object.getOwnPropertyDescriptors(HTMLElement.prototype);
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get() { return 2000; } });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get() { return 500; } });
    try {
      wrap({ initialTurns: history });
      await screen.findByText("Ответ из истории два");
      expect(screen.getByTestId("assistant-feed").scrollTop).toBe(1500);
    } finally {
      if (proto.scrollHeight) Object.defineProperty(HTMLElement.prototype, "scrollHeight", proto.scrollHeight);
      else Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
      if (proto.clientHeight) Object.defineProperty(HTMLElement.prototype, "clientHeight", proto.clientHeight);
      else Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
    }
  });

  it("сохранённая позиция восстанавливается при открытии", async () => {
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get() { return 2000; } });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get() { return 500; } });
    try {
      saveChatScroll("default", 600);
      wrap({ initialTurns: history });
      await screen.findByText("Ответ из истории два");
      expect(screen.getByTestId("assistant-feed").scrollTop).toBe(900);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
      Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
    }
  });
});

void readFileSync; void act; void afterAll; void beforeAll; void endOkiVoiceSession; void resetOkiVoiceSession;
void casualHelpText; void fallbackHelpText; void isGreeting; void looksLikeUnpackGate; void mentionsProvider; void rewriteDirectionToNiche; void isChatSectionId;
