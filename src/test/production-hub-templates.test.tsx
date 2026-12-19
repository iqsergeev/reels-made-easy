import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import {
  ProductionEditor,
  ProductionKindsGrid,
  ProductionStart,
  TOP_PRODUCTION_KINDS,
  EXPANDABLE_PRODUCTION_KINDS,
  type ProductionTemplatePick,
} from "@/components/cabinet/ProductionStart";
import { IMAGE_TEMPLATES, VIDEO_TEMPLATES } from "@/lib/prompt-templates";
import { CAROUSEL_STYLE_TEMPLATES } from "@/lib/carousel-style-templates";

const mockPlanCarousel = vi.fn();
const mockPrepareVideo = vi.fn();
const mockPrepareImage = vi.fn();

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: vi.fn().mockResolvedValue({ ok: true, items: [] }),
  createGeneratedContent: vi.fn().mockResolvedValue({ ok: true, id: "g-1" }),
  prepareImageGeneration: (...args: unknown[]) => mockPrepareImage(...args),
  prepareVideoGeneration: (...args: unknown[]) => mockPrepareVideo(...args),
  hideGeneratedContent: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock("@/lib/carousel.functions", () => ({
  carouselAiAccess: vi.fn().mockResolvedValue({ ok: true, allowed: false }),
  planCarousel: (...args: unknown[]) => mockPlanCarousel(...args),
  saveCarousel: vi.fn().mockResolvedValue({ ok: true, id: "c-1" }),
  startCarouselBackgrounds: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock("@/lib/video-studio-chat.functions", () => ({
  loadVideoStudioConversation: vi.fn().mockResolvedValue({ ok: true, entries: [] }),
  saveVideoStudioConversation: vi.fn().mockResolvedValue({ ok: true, id: "vc-1" }),
}));

vi.mock("@/lib/credits.functions", () => ({
  getMyCredits: vi.fn().mockResolvedValue({ ok: true, credits: { balance: 100 } }),
  getCreditsBalance: vi.fn().mockResolvedValue({ ok: true, balance: 100 }),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  mockPlanCarousel.mockReset();
  mockPrepareVideo.mockReset();
  mockPrepareImage.mockReset();
});

describe("Студия -> Контент-завод: экран «Что создаём?» с шаблонами «Хочу такое же»", () => {
  it("рендерит 3 уровня: верхний ряд быстрых кнопок, средний ряд раскрывающихся карточек и 3 витрины шаблонов", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionStart
          readyItems={3}
          onPickKind={vi.fn()}
          onPickTemplate={vi.fn()}
          onPickTab={vi.fn()}
          legacyAccess
        />
      </LangProvider>,
    );

    // Шапка «Студия» и две вкладки «Контент-завод» и «Мой контент»
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Студия");
    expect(screen.getAllByRole("tab").map((el) => el.textContent)).toEqual(["Контент-завод", "Мой контент3"]);

    // Уровень 1: верхний ряд
    const topIds = Array.from(screen.getByTestId("production-kinds-top").querySelectorAll("[data-testid^=production-kind-]"))
      .map((el) => el.getAttribute("data-testid"));
    expect(topIds).toEqual(TOP_PRODUCTION_KINDS.map((k) => "production-kind-" + k));

    // Уровень 2: средний ряд раскрывающихся карточек
    const midIds = Array.from(screen.getByTestId("production-kinds-expandable").querySelectorAll("[data-testid^=production-kind-]"))
      .map((el) => el.getAttribute("data-testid"));
    expect(midIds).toEqual(EXPANDABLE_PRODUCTION_KINDS.map((k) => "production-kind-" + k));

    // По умолчанию раскрыта панель «Видео с нейросетями»
    expect(screen.getByTestId("production-hub-drawer-neural")).toBeInTheDocument();

    // Уровень 3: все 3 полные галереи шаблонов
    expect(screen.getByTestId("hub-gallery-neural")).toBeInTheDocument();
    expect(screen.getByTestId("hub-gallery-carousels")).toBeInTheDocument();
    expect(screen.getByTestId("hub-gallery-images")).toBeInTheDocument();
  });

  it("переключает и сворачивает раскрывающуюся панель шаблонов (Видео -> Картинки -> Карусели -> свернуть)", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} onPickTemplate={vi.fn()} legacyAccess />
      </LangProvider>,
    );

    expect(screen.getByTestId("production-hub-drawer-neural")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("production-kind-images"));
    expect(screen.queryByTestId("production-hub-drawer-neural")).toBeNull();
    expect(screen.getByTestId("production-hub-drawer-images")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("production-kind-carousels"));
    expect(screen.queryByTestId("production-hub-drawer-images")).toBeNull();
    expect(screen.getByTestId("production-hub-drawer-carousels")).toBeInTheDocument();

    // Повторный клик сворачивает панель
    fireEvent.click(screen.getByTestId("production-kind-carousels"));
    expect(screen.queryByTestId("production-hub-drawer-carousels")).toBeNull();
  });

  it("клик «Хочу такое же» на видео, картинках и каруселях передаёт нужный шаблон в onPickTemplate", () => {
    const picks: ProductionTemplatePick[] = [];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} onPickTemplate={(p) => picks.push(p)} legacyAccess />
      </LangProvider>,
    );

    const firstVideo = VIDEO_TEMPLATES[0]!;
    const firstImage = IMAGE_TEMPLATES[0]!;
    const firstCarousel = CAROUSEL_STYLE_TEMPLATES[0]!;

    fireEvent.click(screen.getByTestId("hub-gallery-neural-" + firstVideo.id + "-want-same"));
    fireEvent.click(screen.getByTestId("hub-gallery-images-" + firstImage.id + "-want-same"));
    fireEvent.click(screen.getByTestId("hub-gallery-carousels-" + firstCarousel.id + "-want-same"));

    expect(picks).toHaveLength(3);
    expect(picks[0]).toEqual({ kind: "neural", template: firstVideo });
    expect(picks[1]).toEqual({ kind: "images", template: firstImage });
    expect(picks[2]).toEqual({ kind: "carousels", template: firstCarousel });
  });

  it("клик по карточке открывает модалку с промптом и кнопкой «Хочу такое же»", () => {
    const picks: ProductionTemplatePick[] = [];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} onPickTemplate={(p) => picks.push(p)} legacyAccess />
      </LangProvider>,
    );

    const tpl = CAROUSEL_STYLE_TEMPLATES[1]!;
    fireEvent.click(screen.getByTestId("hub-gallery-carousels-" + tpl.id + "-preview"));
    expect(screen.getByTestId("hub-template-modal")).toBeInTheDocument();
    expect(screen.getByTestId("hub-template-modal-prompt")).toHaveTextContent(tpl.prompt.ru);

    fireEvent.click(screen.getByTestId("hub-template-modal-want-same"));
    expect(screen.queryByTestId("hub-template-modal")).toBeNull();
    expect(picks).toEqual([{ kind: "carousels", template: tpl }]);
  });

  it("ProductionEditor с initialTemplate для видео сразу отправляет промпт в чат", async () => {
    const tpl = VIDEO_TEMPLATES[0]!;
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionEditor
          kind="neural"
          onBack={vi.fn()}
          onCreated={vi.fn()}
          onOpenChat={vi.fn()}
          initialTemplate={{ kind: "neural", template: tpl }}
        />
      </LangProvider>,
    );

    expect((await screen.findAllByText(tpl.prompt.ru)).length).toBeGreaterThan(0);
  });

  it("ProductionEditor с initialTemplate для картинок сразу отправляет промпт в чат", async () => {
    const tpl = IMAGE_TEMPLATES[0]!;
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionEditor
          kind="images"
          onBack={vi.fn()}
          onCreated={vi.fn()}
          onOpenChat={vi.fn()}
          initialTemplate={{ kind: "images", template: tpl }}
        />
      </LangProvider>,
    );

    expect((await screen.findAllByText(tpl.prompt.ru)).length).toBeGreaterThan(0);
  });

  it("ProductionEditor с initialTemplate для каруселей подставляет тему и стиль сразу отправляет промпт в чат", async () => {
    const tpl = CAROUSEL_STYLE_TEMPLATES[0]!;
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionEditor
          kind="carousels"
          onBack={vi.fn()}
          onCreated={vi.fn()}
          onOpenChat={vi.fn()}
          initialTemplate={{ kind: "carousels", template: tpl }}
        />
      </LangProvider>,
    );

    expect((await screen.findAllByText(tpl.prompt.ru)).length).toBeGreaterThan(0);
    expect(screen.queryByTestId("carousel-topic-input")).toBeNull();
  });

  it("шаблоны идут горизонтальным слайдером со стрелками", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} onPickTemplate={vi.fn()} legacyAccess />
      </LangProvider>,
    );
    for (const id of ["hub-slider-drawer", "hub-slider-neural", "hub-slider-carousels", "hub-slider-images"]) {
      const scroller = screen.getByTestId(id + "-scroller");
      expect(scroller.className).toContain("overflow-x-auto");
      expect(scroller.className).toContain("snap-x");
      expect(screen.getByTestId(id + "-prev")).toHaveTextContent("‹");
      expect(screen.getByTestId(id + "-next")).toHaveTextContent("›");
    }
  });

  it("в галереях каруселей нет фиолетовых и жёлтых классов", () => {
    const { container } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} onPickTemplate={vi.fn()} legacyAccess />
      </LangProvider>,
    );
    const html = container.innerHTML;
    expect(html).not.toMatch(/(?:bg|text|border|from|to|via)-(?:purple|violet|indigo|fuchsia|yellow|amber)-/);
  });
});
