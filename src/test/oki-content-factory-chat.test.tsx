import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BarChart3, CalendarDays, Images, TrendingUp } from "lucide-react";

const ask = vi.fn();
const startConversation = vi.fn();
vi.mock("@/lib/oki-new-chat", () => ({ startOkiConversation: () => startConversation() }));
vi.mock("@/lib/account-analysis.functions", () => ({
  requestChatAccountAnalysis: vi.fn(),
  saveChatAccountAnalysis: vi.fn(),
}));
vi.mock("@/lib/cabinet-help.functions", () => ({ askCabinetHelp: (a: unknown) => ask(a) }));
vi.mock("@/lib/oki-voice-help-client", () => ({
  askCabinetHelpMaybeVoice: (a: { question: string; context: unknown; turn?: unknown; voice?: boolean }) =>
    ask({ data: { question: a.question, context: a.context, turn: a.turn, voice: a.voice } }),
}));
vi.mock("@/lib/chat-proactive.functions", () => ({ getChatProactiveState: vi.fn(async () => null) }));
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getChatHelpTurns: vi.fn(async () => ({ ok: true, helpTurns: [], conversationId: null })),
}));
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: false })),
  transcribeOkiSpeech: vi.fn(),
}));

import { AssistantChat } from "@/components/cabinet/AssistantChat";
import { CabinetSidebar, type SidebarItem } from "@/components/cabinet/CabinetSidebar";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { IMAGE_TEMPLATES, VIDEO_TEMPLATES } from "@/lib/prompt-templates";
import { CAROUSEL_STYLE_TEMPLATES } from "@/lib/carousel-style-templates";
import { buildOkiFromScratchPrompt, buildOkiTemplatePrompt } from "@/lib/oki-template-prompt";

afterEach(() => {
  cleanup();
  ask.mockReset();
  startConversation.mockReset();
  window.localStorage.clear();
});

describe("Перенос «Контент-завода» в чаты OKI", () => {
  it("пункта «Контент-завод» нет в sidebarItems в cabinet.tsx, остальные пункты в правильном порядке", () => {
    const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const menu = cab.slice(cab.indexOf("const sidebarItems: SidebarItem[]"), cab.indexOf("const navItems"));
    expect(menu).not.toContain('id: "studio"');
    expect(menu).not.toContain("label: t.myContent.production");
    expect(menu).not.toMatch(/label:\s*["«]?Контент-завод/);

    const ids = Array.from(menu.matchAll(/id:\s*"([^"]+)"/g), (m) => m[1]);
    expect(ids.slice(0, 4)).toEqual(["ready", "calendar", "trends", "stats"]);
  });

  it("в десктопном меню и мобильной шторке нет «Контент-завода», порядок пунктов сохранён", () => {
    const items: SidebarItem[] = [
      { id: "ready", label: ru.myContent.readyTab, icon: Images, active: false, onSelect: vi.fn(), group: ru.nav.production },
      { id: "calendar", label: ru.nav.calendar, icon: CalendarDays, active: false, onSelect: vi.fn(), group: ru.nav.production },
      { id: "trends", label: ru.nav.trends, icon: TrendingUp, active: false, onSelect: vi.fn(), group: ru.nav.production },
      { id: "stats", label: ru.nav.stats, icon: BarChart3, active: false, onSelect: vi.fn(), group: ru.nav.production },
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items} onNewChat={vi.fn()} />
      </LangProvider>,
    );

    const rail = screen.getByTestId("cabinet-sidebar");
    expect(within(rail).queryByText("Контент-завод")).toBeNull();
    const desktopLabels = Array.from(rail.querySelectorAll("[data-nav]")).map((el) => el.getAttribute("data-nav"));
    expect(desktopLabels).toEqual(["ready", "calendar", "trends", "stats"]);

    fireEvent.click(screen.getByTestId("drawer-open"));
    const drawer = screen.getByTestId("cabinet-drawer");
    expect(within(drawer).queryByText("Контент-завод")).toBeNull();
    const mobileLabels = Array.from(drawer.querySelectorAll("[data-nav]")).map((el) => el.getAttribute("data-nav"));
    expect(mobileLabels).toEqual(["ready", "calendar", "trends", "stats"]);
  });

  it("шаблоны видны внизу нового чата OKI под карточками сценариев", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={vi.fn()} />
      </LangProvider>,
    );

    expect(await screen.findByTestId("oki-scenario-cards")).toBeVisible();
    const templatesBlock = screen.getByTestId("oki-chat-templates");
    expect(templatesBlock).toBeVisible();
    expect(within(templatesBlock).getByTestId("hub-gallery-neural")).toBeVisible();
    expect(within(templatesBlock).getByTestId("hub-gallery-carousels")).toBeVisible();
    expect(within(templatesBlock).getByTestId("hub-gallery-images")).toBeVisible();
    expect(templatesBlock.textContent).not.toMatch(/—|тариф|цех/i);
  });

  it("нажатие «Хочу такое же» на шаблоне запускает его прямо в чате OKI без перехода в другой раздел", async () => {
    ask.mockResolvedValueOnce({ ok: true, answer: { kind: "text", text: "Отличный стиль, адаптирую под твою нишу." } });
    const onOpenSection = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={vi.fn()} onOpenSection={onOpenSection} />
      </LangProvider>,
    );

    await screen.findByTestId("oki-chat-templates");
    const firstCarousel = CAROUSEL_STYLE_TEMPLATES[0]!;
    fireEvent.click(screen.getByTestId("hub-gallery-carousels-" + firstCarousel.id + "-want-same"));

    await waitFor(() => expect(ask).toHaveBeenCalledOnce());
    const sent = (ask.mock.calls[0]?.[0] as { data: { question: string } }).data.question;
    expect(sent).toContain(firstCarousel.title.ru);
    expect(sent).toContain("карусель");
    expect(onOpenSection).not.toHaveBeenCalled();
  });

  it("нажатие «Создать с нуля» у витрины запускает сценарий или запрос прямо в чате OKI", async () => {
    const onOpenSection = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AssistantChat onReady={vi.fn()} onOpenSection={onOpenSection} />
      </LangProvider>,
    );

    await screen.findByTestId("oki-chat-templates");
    fireEvent.click(screen.getByTestId("hub-gallery-create-carousels"));

    // Запустился пошаговый сценарий «Карусель в Instagram» прямо в чате
    expect(await screen.findByTestId("oki-scenario-flow")).toBeVisible();
    expect(onOpenSection).not.toHaveBeenCalled();
  });

  it("тексты промптов шаблонов без длинного тире и запрещённых слов", () => {
    const samples = [
      buildOkiTemplatePrompt({ kind: "neural", template: VIDEO_TEMPLATES[0]! }, "ru"),
      buildOkiTemplatePrompt({ kind: "carousels", template: CAROUSEL_STYLE_TEMPLATES[0]! }, "ru"),
      buildOkiTemplatePrompt({ kind: "images", template: IMAGE_TEMPLATES[0]! }, "ru"),
      buildOkiFromScratchPrompt("images", "ru"),
    ];
    for (const text of samples) {
      expect(text).not.toMatch(/—|тариф|цех|контент-завод/i);
    }
  });

  it("клик по видеошаблону «Комикс» и любым видео-/фотошаблонам в Новом чате не вставляет копирайт панели «Мой контент» («Первый кадр» / «Сгенерировать»)", () => {
    const comic = VIDEO_TEMPLATES.find((t) => t.id === "comic-book");
    expect(comic).toBeTruthy();
    const comicPrompt = buildOkiTemplatePrompt({ kind: "neural", template: comic! }, "ru");
    expect(comicPrompt).toContain("Комикс");
    expect(comicPrompt).toContain("9:16");
    expect(comicPrompt).toContain("«+»");
    expect(comicPrompt).not.toMatch(/Первый кадр|Последний кадр|нажми «Сгенерировать»/i);

    const wave = VIDEO_TEMPLATES.find((t) => t.inputSlots?.includes("lastFrame"));
    expect(wave).toBeTruthy();
    const wavePrompt = buildOkiTemplatePrompt({ kind: "neural", template: wave! }, "ru");
    expect(wavePrompt).toContain("«+»");
    expect(wavePrompt).not.toMatch(/Первый кадр|Последний кадр|нажми «Сгенерировать»/i);

    for (const lang of ["ru", "en"] as const) {
      for (const tpl of VIDEO_TEMPLATES) {
        const text = buildOkiTemplatePrompt({ kind: "neural", template: tpl }, lang);
        expect(text, `video:${tpl.id}:${lang}`).not.toMatch(
          /«Первый кадр»|«Последний кадр»|нажми «Сгенерировать»|«First frame»|«Last frame»|press «Generate»|[—–]/i,
        );
        const attachLine = text.split("\n").find((l) => /^(Что прикрепить|What to attach):/.test(l)) ?? "";
        expect(attachLine, `video-attach:${tpl.id}:${lang}`).not.toMatch(
          /Первый кадр|Последний кадр|Сгенерировать|First frame|Last frame|Generate/i,
        );
      }
      for (const tpl of IMAGE_TEMPLATES) {
        const text = buildOkiTemplatePrompt({ kind: "images", template: tpl }, lang);
        expect(text, `image:${tpl.id}:${lang}`).not.toMatch(
          /Первый кадр|Последний кадр|нажми «Сгенерировать»|First frame|Last frame|press «Generate»|[—–]/i,
        );
      }
    }
  });
});
