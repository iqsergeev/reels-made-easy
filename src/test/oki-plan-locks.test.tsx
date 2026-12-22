import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  OKI_SCENARIO_CARD_ACCESS,
  isOkiScenarioCardLocked,
  isOkiTemplateKindLocked,
  resolveOkiSubscriptionTier,
  shouldShowTemplatesScrollHint,
} from "@/lib/oki-plan-access";
import { OKI_SCENARIO_CARDS } from "@/lib/oki-scenario-cards";
import { OkiScenarioCards } from "@/components/cabinet/OkiScenarioCards";
import { OkiChatTemplates } from "@/components/cabinet/OkiChatTemplates";

const saveChatHelpTurnMock = vi.fn().mockResolvedValue({ ok: true });
const getManualPlansMock = vi.fn().mockResolvedValue({ backings: true, full: true });
const createManualPlanInvoiceMock = vi.fn().mockResolvedValue({ ok: true, paymentUrl: "https://pay.example.test/invoice" });

vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn().mockResolvedValue({ helpTurns: [], conversationId: null }),
  saveChatHelpTurn: (...args: unknown[]) => saveChatHelpTurnMock(...args),
  askCabinetHelp: vi.fn(),
  getChatHistory: vi.fn().mockResolvedValue({ turns: [], conversationId: null }),
}));
vi.mock("@/lib/manual-plans.functions", () => ({
  getManualPlans: (...args: unknown[]) => getManualPlansMock(...args),
  createManualPlanInvoice: (...args: unknown[]) => createManualPlanInvoiceMock(...args),
}));
vi.mock("@/lib/chat-proactive.functions", () => ({
  getChatProactiveState: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({
  askCabinetHelpFn: vi.fn(),
}));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: false })),
  transcribeOkiSpeech: vi.fn(),
}));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysis: vi.fn(),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";

describe("oki-plan-access: уровни подписки и замки нового чата", () => {
  it("корректно определяет уровень подписки из plan, admin и legacyProductionAccess", () => {
    expect(resolveOkiSubscriptionTier({ plan: "demo", admin: false, legacyProductionAccess: false })).toBe("free");
    expect(resolveOkiSubscriptionTier({ plan: "demo", admin: false, legacyProductionAccess: true })).toBe("free");
    expect(resolveOkiSubscriptionTier({ plan: "active", admin: false, legacyProductionAccess: false })).toBe("basic");
    expect(resolveOkiSubscriptionTier({ plan: "active", admin: false, legacyProductionAccess: true })).toBe("full");
    expect(resolveOkiSubscriptionTier({ plan: "demo", admin: true, legacyProductionAccess: false })).toBe("full");
  });

  it("распределяет все 12 карточек и 3 витрины шаблонов по трём состояниям без выдумок", () => {
    expect(Object.keys(OKI_SCENARIO_CARD_ACCESS)).toHaveLength(12);

    // Бесплатная: открыты backing-video, yapping (5 сценариев в демо), unpack и 4 неопределённые; закрыты account-audit и 4 полного доступа
    const freeLocked = OKI_SCENARIO_CARDS.filter((c) => isOkiScenarioCardLocked(c.id, "free")).map((c) => c.id);
    expect(freeLocked).toEqual([
      "montage-footage",
      "neural-video",
      "script-video",
      "carousel",
      "account-audit",
    ]);

    // Базовый (1 690 ₽): открываются yapping и account-audit; остаются закрытыми 4 карточки полного доступа
    const basicLocked = OKI_SCENARIO_CARDS.filter((c) => isOkiScenarioCardLocked(c.id, "basic")).map((c) => c.id);
    expect(basicLocked).toEqual([
      "montage-footage",
      "neural-video",
      "script-video",
      "carousel",
    ]);

    // Полный доступ (4 990 ₽): все 12 карточек открыты
    const fullLocked = OKI_SCENARIO_CARDS.filter((c) => isOkiScenarioCardLocked(c.id, "full")).map((c) => c.id);
    expect(fullLocked).toEqual([]);

    // 4 неопределённые карточки остаются без замка на всех уровнях
    for (const id of ["content-studio", "hooks-30", "mediaplan-30", "reels-teardown"] as const) {
      expect(isOkiScenarioCardLocked(id, "free")).toBe(false);
      expect(isOkiScenarioCardLocked(id, "basic")).toBe(false);
      expect(isOkiScenarioCardLocked(id, "full")).toBe(false);
    }

    // Шаблоны под сценариями: закрыты на free и basic, открыты на full
    for (const kind of ["neural", "carousels", "images"] as const) {
      expect(isOkiTemplateKindLocked(kind, "free")).toBe(true);
      expect(isOkiTemplateKindLocked(kind, "basic")).toBe(true);
      expect(isOkiTemplateKindLocked(kind, "full")).toBe(false);
    }
  });

  it("правильно вычисляет видимость мобильной стрелки прокрутки к шаблонам", () => {
    expect(
      shouldShowTemplatesScrollHint({
        scrollHeight: 1600,
        clientHeight: 700,
        scrollTop: 0,
        templatesTopInViewport: 760,
      }),
    ).toBe(true);

    // Прокручивать нечего
    expect(
      shouldShowTemplatesScrollHint({
        scrollHeight: 700,
        clientHeight: 700,
        scrollTop: 0,
        templatesTopInViewport: 400,
      }),
    ).toBe(false);

    // Пользователь дошёл до шаблонов
    expect(
      shouldShowTemplatesScrollHint({
        scrollHeight: 1600,
        clientHeight: 700,
        scrollTop: 420,
        templatesTopInViewport: 340,
      }),
    ).toBe(false);

    // Лента в самом низу
    expect(
      shouldShowTemplatesScrollHint({
        scrollHeight: 1600,
        clientHeight: 700,
        scrollTop: 890,
        templatesTopInViewport: 100,
      }),
    ).toBe(false);
  });
});

describe("OkiScenarioCards и OkiChatTemplates: отображение и клики", () => {
  it("на бесплатной подписке затемняет закрытые карточки, показывает замок и ведёт в подписку", () => {
    const onSelect = vi.fn();
    const onLockedSelect = vi.fn();
    render(<OkiScenarioCards tier="free" onSelect={onSelect} onLockedSelect={onLockedSelect} />);

    const yapping = screen.getByTestId("oki-scenario-card-yapping");
    expect(yapping).toHaveAttribute("data-locked", "false");
    expect(yapping).toHaveTextContent("Начать");

    const audit = screen.getByTestId("oki-scenario-card-account-audit");
    expect(audit).toHaveAttribute("data-locked", "true");
    expect(audit).toHaveAttribute("data-required-tier", "basic");
    expect(audit).toHaveTextContent("В «Базовом»");

    const neural = screen.getByTestId("oki-scenario-card-neural-video");
    expect(neural).toHaveAttribute("data-locked", "true");
    expect(neural).toHaveAttribute("data-required-tier", "full");
    expect(neural).toHaveTextContent("Полный доступ");

    const backing = screen.getByTestId("oki-scenario-card-backing-video");
    expect(backing).toHaveAttribute("data-locked", "false");
    expect(backing).toHaveTextContent("Начать");

    // Без запрещённых слов и длинного тире
    expect(screen.getByTestId("oki-scenario-cards").textContent).not.toMatch(/тариф|Цех|—/i);

    fireEvent.click(audit);
    expect(onLockedSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(backing);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("на подписке «Базовый» открывает Яппинг и Разбор аккаунта, оставляя «Полный доступ» под замком", () => {
    const onSelect = vi.fn();
    const onLockedSelect = vi.fn();
    render(<OkiScenarioCards tier="basic" onSelect={onSelect} onLockedSelect={onLockedSelect} />);

    expect(screen.getByTestId("oki-scenario-card-yapping")).toHaveAttribute("data-locked", "false");
    expect(screen.getByTestId("oki-scenario-card-account-audit")).toHaveAttribute("data-locked", "false");
    expect(screen.getByTestId("oki-scenario-card-neural-video")).toHaveAttribute("data-locked", "true");
    expect(screen.getByTestId("oki-scenario-card-carousel")).toHaveAttribute("data-locked", "true");
  });

  it("на «Полном доступе» снимает все замки с карточек и шаблонов", () => {
    render(<OkiScenarioCards tier="full" onSelect={vi.fn()} onLockedSelect={vi.fn()} />);
    expect(screen.queryAllByTestId("oki-scenario-card-lock")).toHaveLength(0);
    for (const card of OKI_SCENARIO_CARDS) {
      expect(screen.getByTestId(`oki-scenario-card-${card.id}`)).toHaveAttribute("data-locked", "false");
    }
  });

  it("в OkiChatTemplates закрывает все 3 витрины на free и basic и открывает подписку при клике", () => {
    const onUse = vi.fn();
    const onScratch = vi.fn();
    const onLocked = vi.fn();
    const { rerender } = render(
      <OkiChatTemplates
        lang="ru"
        tier="basic"
        onUseTemplate={onUse}
        onCreateFromScratch={onScratch}
        onLockedClick={onLocked}
      />,
    );

    expect(screen.getByTestId("hub-gallery-neural")).toHaveAttribute("data-locked", "true");
    expect(screen.getByTestId("hub-gallery-carousels")).toHaveAttribute("data-locked", "true");
    expect(screen.getByTestId("hub-gallery-images")).toHaveAttribute("data-locked", "true");
    expect(screen.getByTestId("hub-gallery-lock-neural")).toHaveTextContent("Полный доступ");

    fireEvent.click(screen.getByTestId("hub-gallery-create-neural"));
    expect(onLocked).toHaveBeenCalledWith("neural");
    expect(onScratch).not.toHaveBeenCalled();

    rerender(
      <OkiChatTemplates
        lang="ru"
        tier="full"
        onUseTemplate={onUse}
        onCreateFromScratch={onScratch}
        onLockedClick={onLocked}
      />,
    );
    expect(screen.getByTestId("hub-gallery-neural")).toHaveAttribute("data-locked", "false");
    expect(screen.queryByTestId("hub-gallery-lock-neural")).not.toBeInTheDocument();
  });
});

describe("AssistantChat: оплата подписки в чате по закрытой карточке и кнопка «Шаблоны ниже»", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getManualPlansMock.mockResolvedValue({ backings: true, full: true });
    createManualPlanInvoiceMock.mockResolvedValue({ ok: true, paymentUrl: "https://pay.example.test/invoice" });
  });

  it("клик по закрытой карточке остаётся в чате, показывает обе подписки и запускает оплату без перехода в другой раздел", async () => {
    const onPickSubscription = vi.fn();
    const onOpenSection = vi.fn();
    render(
      <AssistantChat
        plan="demo"
        admin={false}
        legacyProductionAccess={false}
        onPickSubscription={onPickSubscription}
        onOpenSection={onOpenSection}
        initialTurns={[]}
      />,
    );

    const audit = await screen.findByTestId("oki-scenario-card-account-audit");
    expect(audit).toHaveAttribute("data-locked", "true");
    fireEvent.click(audit);

    // Остаёмся в чате - отдельный раздел подписки не открывается
    expect(onPickSubscription).not.toHaveBeenCalled();
    expect(onOpenSection).not.toHaveBeenCalled();

    // В чате появилось сообщение OKI с описанием обеих подписок
    const card = await screen.findByTestId("oki-chat-subscription-card");
    expect(card).toHaveAttribute("data-selected-plan", "backings");
    expect(screen.getByTestId("oki-chat-plan-backings")).toHaveTextContent("Базовый");
    expect(screen.getByTestId("oki-chat-plan-backings")).toHaveTextContent("1 690 ₽");
    expect(screen.getByTestId("oki-chat-plan-backings")).toHaveTextContent("Автоподложки и Яппинг");
    expect(screen.getByTestId("oki-chat-plan-full")).toHaveTextContent("Полный доступ");
    expect(screen.getByTestId("oki-chat-plan-full")).toHaveTextContent("4 990 ₽");
    expect(screen.getByTestId("oki-chat-plan-full")).toHaveTextContent("Нейросети, автопилот и авторазмещение");

    // Ход сохранён в истории чата
    expect(saveChatHelpTurnMock).toHaveBeenCalledTimes(1);

    // Без запрещённых слов, сторонних сервисов и длинного тире
    const chatText = screen.getByTestId("assistant-chat").textContent ?? "";
    expect(chatText).not.toMatch(/тариф|Цех|Lava|Zernio|—/i);

    // Переключаем выбор на «Полный доступ» и проверяем кнопку «Оплатить»
    const payBtn = screen.getByTestId("oki-chat-pay-button");
    expect(payBtn).toHaveTextContent("Оплатить 1 690 ₽");
    fireEvent.click(screen.getByTestId("oki-chat-plan-full"));
    expect(card).toHaveAttribute("data-selected-plan", "full");
    expect(payBtn).toHaveTextContent("Оплатить 4 990 ₽");

    // Проверяем вызов серверного checkout с returnTo: "chat" (при ошибке остаёмся в чате)
    createManualPlanInvoiceMock.mockResolvedValueOnce({ ok: false, error: "Оплата временно недоступна" });
    fireEvent.click(payBtn);
    const err = await screen.findByTestId("oki-chat-pay-error");
    expect(err).toHaveTextContent("Оплата временно недоступна");
    expect(createManualPlanInvoiceMock).toHaveBeenCalledWith({
      data: {
        plan: "full",
        origin: window.location.origin,
        returnTo: "chat",
      },
    });

    // Поле ввода чата активно - можно продолжать общение в этом же чате
    expect(screen.getByTestId("assistant-composer")).toHaveAttribute("data-dock", "bottom");
  });

  it("клик по закрытому шаблону тоже открывает описание подписок в текущем чате с выбором «Полного доступа»", async () => {
    const onPickSubscription = vi.fn();
    render(
      <AssistantChat
        plan="demo"
        admin={false}
        legacyProductionAccess={false}
        onPickSubscription={onPickSubscription}
        initialTurns={[]}
      />,
    );

    const lockedTemplateBtn = await screen.findByTestId("hub-gallery-create-neural");
    fireEvent.click(lockedTemplateBtn);

    expect(onPickSubscription).not.toHaveBeenCalled();
    const card = await screen.findByTestId("oki-chat-subscription-card");
    expect(card).toHaveAttribute("data-selected-plan", "full");
    expect(screen.getByTestId("oki-chat-pay-button")).toHaveTextContent("Оплатить 4 990 ₽");
  });

  it("показывает кнопку «Шаблоны ниже» без нижней полосы и линии, скроллит по клику и скрывает после прокрутки", async () => {
    render(
      <AssistantChat
        plan="demo"
        admin={false}
        legacyProductionAccess={false}
        initialTurns={[]}
      />,
    );

    const feed = await screen.findByTestId("assistant-feed");
    const anchor = await screen.findByTestId("oki-chat-templates-anchor");

    const scrollIntoView = vi.fn();
    anchor.scrollIntoView = scrollIntoView;

    Object.defineProperty(feed, "scrollHeight", { value: 1800, configurable: true });
    Object.defineProperty(feed, "clientHeight", { value: 700, configurable: true });
    Object.defineProperty(feed, "scrollTop", { value: 0, writable: true, configurable: true });
    feed.getBoundingClientRect = () => ({ top: 0, height: 700, bottom: 700, left: 0, right: 390, width: 390, x: 0, y: 0, toJSON: () => {} });
    anchor.getBoundingClientRect = () => ({ top: 760, height: 900, bottom: 1660, left: 0, right: 390, width: 390, x: 0, y: 760, toJSON: () => {} });

    fireEvent.scroll(feed);
    expect(screen.queryByTestId("oki-scroll-to-templates-bar")).not.toBeInTheDocument();
    const arrow = await screen.findByTestId("oki-scroll-to-templates");
    expect(arrow).toBeVisible();
    expect(arrow).toHaveTextContent("Шаблоны ниже");
    const wrapper = arrow.parentElement!;
    expect(wrapper.className).toContain("fixed");
    expect(wrapper.className).toContain("bg-transparent");
    expect(wrapper.className).not.toContain("border-t");
    expect(wrapper.className).not.toContain("bg-background");
    expect(wrapper.className).not.toContain("pt-3.5");

    fireEvent.click(arrow);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });

    // Имитируем, что пользователь долистал до шаблонов
    feed.scrollTop = 520;
    anchor.getBoundingClientRect = () => ({ top: 240, height: 900, bottom: 1140, left: 0, right: 390, width: 390, x: 0, y: 240, toJSON: () => {} });
    fireEvent.scroll(feed);
    expect(screen.queryByTestId("oki-scroll-to-templates")).not.toBeInTheDocument();
  });
});
