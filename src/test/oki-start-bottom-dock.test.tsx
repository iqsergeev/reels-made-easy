import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: vi.fn(async () => ({ ok: true, answer: { kind: "text", text: "Готово." } })) }));
vi.mock("@/lib/oki-voice-help-client", () => ({ askCabinetHelpMaybeVoice: vi.fn(async () => ({ ok: true, answer: { kind: "text", text: "Готово." } })) }));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({ getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [] })) }));
vi.mock("@/lib/oki-voice.functions", () => ({ getOkiVoiceStatus: vi.fn(async () => ({ available: false })), transcribeOkiSpeech: vi.fn() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysisTurn: vi.fn(async () => ({ ok: true })),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const rect = (top: number, height: number, bottom = top + height) => () =>
  ({ top, height, bottom, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => {} }) as DOMRect;

describe("OKI: при прокрутке стартового экрана чат переезжает вниз", () => {
  it("внизу появляется плавающая панель «Чат с OKI», когда верхняя карточка ушла за край, и прячется при возврате наверх", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat plan="demo" admin={false} legacyProductionAccess={false} initialTurns={[]} />
      </LangProvider>,
    );
    const feed = await screen.findByTestId("assistant-feed");
    const dock = screen.getByTestId("oki-start-bottom-dock");
    const card = document.querySelector<HTMLElement>('[data-testid="assistant-composer"][data-dock="center"]')!;
    Object.defineProperty(feed, "scrollTop", { value: 0, writable: true, configurable: true });
    feed.getBoundingClientRect = rect(0, 700);

    expect(dock).toHaveAttribute("data-visible", "false");
    expect(screen.getByTestId("assistant-start-form")).toBeInTheDocument();
    expect(screen.queryByTestId("assistant-start-bottom-form")).toBeNull();

    // Карточка ещё частично видна - нижней панели нет, верхняя карточка не гаснет.
    feed.scrollTop = 150;
    card.getBoundingClientRect = rect(-100, 210, 110);
    fireEvent.scroll(feed);
    expect(dock).toHaveAttribute("data-visible", "false");
    expect(card.className).not.toContain("opacity-0");

    // Карточка целиком ушла вверх - появляется нижняя панель с полем, «+», микрофоном и отправкой.
    feed.scrollTop = 400;
    card.getBoundingClientRect = rect(-350, 210, -140);
    fireEvent.scroll(feed);
    expect(dock).toHaveAttribute("data-visible", "true");
    expect(card.className).toContain("opacity-0");
    const bottomForm = screen.getByTestId("assistant-start-bottom-form");
    expect(bottomForm.querySelector('[data-testid="assistant-input"]')).not.toBeNull();
    expect(bottomForm.querySelector('[data-testid="assistant-start-plus"]')).not.toBeNull();
    expect(bottomForm.querySelector('[data-testid="assistant-send"]')).not.toBeNull();
    expect(screen.getByTestId("oki-start-bottom-dock-face")).toBeInTheDocument();
    // В кадре только одно поле ввода.
    expect(screen.getAllByTestId("assistant-input")).toHaveLength(1);
    expect(screen.getByTestId("assistant-start-form-placeholder")).toBeInTheDocument();
    expect(feed.className).toContain("pb-[calc(env(safe-area-inset-bottom,0px)+7rem)]");
    expect(dock.className).toContain("pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]");

    // Текст из нижней панели сохраняется при возврате в верхнюю карточку.
    fireEvent.change(bottomForm.querySelector('[data-testid="assistant-input"]')!, { target: { value: "привет" } });

    // Гистерезис: карточка вернулась на 10px - панель ещё внизу.
    feed.scrollTop = 250;
    card.getBoundingClientRect = rect(-200, 210, 10);
    fireEvent.scroll(feed);
    expect(dock).toHaveAttribute("data-visible", "true");

    // Вернулись наверх - нижняя панель прячется, верхняя карточка снова на месте.
    feed.scrollTop = 0;
    card.getBoundingClientRect = rect(72, 210, 282);
    fireEvent.scroll(feed);
    expect(dock).toHaveAttribute("data-visible", "false");
    expect(screen.queryByTestId("assistant-start-bottom-form")).toBeNull();
    expect(screen.getByTestId("assistant-start-form").querySelector('[data-testid="assistant-input"]')).toHaveValue("привет");
  });

  it("в начатом диалоге нижней панели стартового экрана нет", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat plan="demo" initialTurns={[{ id: "t1", at: Date.now(), user: "Привет", answer: { kind: "text", text: "Привет!" } }]} />
      </LangProvider>,
    );
    await screen.findByTestId("assistant-feed");
    expect(screen.queryByTestId("oki-start-bottom-dock")).toBeNull();
    expect(document.querySelector('[data-testid="assistant-composer"][data-dock="bottom"]')).not.toBeNull();
  });
});

describe("Заголовки витрин шаблонов без приставки «Шаблоны: »", () => {
  it("на старте OKI секции называются «Видео с нейросетями», «Карусели», «Картинки»", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat plan="demo" admin={false} legacyProductionAccess={false} initialTurns={[]} />
      </LangProvider>,
    );
    const templates = await screen.findByTestId("oki-chat-templates");
    const headings = Array.from(templates.querySelectorAll("h3")).map((h) => h.textContent?.trim());
    expect(headings).toContain("Видео с нейросетями");
    expect(headings).toContain("Карусели");
    expect(headings).toContain("Картинки");
    expect(templates.textContent).not.toContain("Шаблоны: ");
  });
});
