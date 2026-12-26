import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import {
  ProductionEditor,
  ProductionKindsGrid,
  ProductionStart,
  TOP_PRODUCTION_KINDS,
  EXPANDABLE_PRODUCTION_KINDS,
  type ProductionTemplatePick,
} from "@/components/cabinet/ProductionStart";
import { ProductionHubGalleries } from "@/components/cabinet/ProductionTemplateHub";
import { IMAGE_TEMPLATES, VIDEO_TEMPLATES } from "@/lib/prompt-templates";
import { CAROUSEL_STYLE_TEMPLATES } from "@/lib/carousel-style-templates";
import { CAROUSEL_PRESETS } from "@/lib/carousel-presets";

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
  vi.useRealTimers();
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
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Контент-завод");
    expect(screen.queryByTestId("content-pills")).toBeNull();
    expect(screen.queryByTestId("oki-free-start")).toBeNull();
    expect(screen.queryByTestId("free-backing-counter")).toBeNull();
    expect(screen.queryByTestId("oki-welcome")).toBeNull();
    expect(screen.queryByText("Привет, я OKI")).toBeNull();

    // Уровень 1: верхний ряд
    const topIds = Array.from(screen.getByTestId("production-kinds-top").querySelectorAll("[data-testid^=production-kind-]"))
      .map((el) => el.getAttribute("data-testid"));
    expect(topIds).toEqual(TOP_PRODUCTION_KINDS.map((k) => "production-kind-" + k));

    // Уровень 2: средний ряд раскрывающихся карточек
    const midIds = Array.from(screen.getByTestId("production-kinds-expandable").querySelectorAll("[data-testid^=production-kind-]"))
      .map((el) => el.getAttribute("data-testid"));
    expect(midIds).toEqual(EXPANDABLE_PRODUCTION_KINDS.map((k) => "production-kind-" + k));

    // Карточки без слова «Шаблоны» и без раскрывающейся панели
    expect(screen.queryByTestId("production-hub-drawer-neural")).toBeNull();
    expect(screen.getByTestId("production-kinds-expandable")).not.toHaveTextContent("Шаблоны");

    // Уровень 3: все 3 полные галереи шаблонов
    expect(screen.getByTestId("hub-gallery-neural")).toBeInTheDocument();
    expect(screen.getByTestId("hub-gallery-carousels")).toBeInTheDocument();
    expect(screen.getByTestId("hub-gallery-images")).toBeInTheDocument();
  });

  it("без подписки не показывает чат OKI, счётчик подложек и предложение подписки", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionStart
          readyItems={0}
          onPickKind={vi.fn()}
          onPickTemplate={vi.fn()}
          onPickTab={vi.fn()}
          onOpenMediaplan={vi.fn()}
          freeRemaining={5}
        />
      </LangProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Контент-завод");
    expect(screen.getByTestId("library-open-mediaplan")).toBeVisible();
    expect(screen.getByText("Что создаём?")).toBeVisible();
    expect(screen.getByTestId("production-kinds-top")).toBeVisible();
    expect(screen.queryByTestId("oki-free-start")).toBeNull();
    expect(screen.queryByTestId("free-backing-counter")).toBeNull();
    expect(screen.queryByTestId("oki-welcome")).toBeNull();
    expect(screen.queryByText(/Привет, я OKI/)).toBeNull();
    expect(screen.queryByText(/осталось 5 из 5/)).toBeNull();
    expect(screen.queryByText(/Могу помочь начать с подложек/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Расскажи подробнее" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Сделай за меня" })).toBeNull();
  });

  it("клик по карточкам Картинки, Видео с нейросетями и Карусели сразу открывает раздел, без слова «Шаблоны»", () => {
    const onPick = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={onPick} onPickTemplate={vi.fn()} legacyAccess />
      </LangProvider>,
    );
    for (const kind of ["images", "neural", "carousels"] as const) {
      const card = screen.getByTestId("production-kind-" + kind);
      expect(card.tagName).toBe("BUTTON");
      expect(card).not.toHaveTextContent("Шаблоны");
      expect(card).not.toHaveTextContent("Templates");
      fireEvent.click(card);
      expect(onPick).toHaveBeenLastCalledWith(kind);
      expect(screen.queryByTestId("production-hub-drawer-" + kind)).toBeNull();
    }
    expect(onPick).toHaveBeenCalledTimes(3);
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
    expect(picks[2]?.kind === "carousels" ? picks[2].template.preset : null).toBe(firstCarousel.preset);
  });

  it("витрина «Шаблоны: Карусели» показывает новые фото-стили генератора, без старых текстовых карточек", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} onPickTemplate={vi.fn()} legacyAccess />
      </LangProvider>,
    );

    const gallery = screen.getByTestId("hub-gallery-carousels");
    expect(CAROUSEL_STYLE_TEMPLATES.map((tpl) => tpl.preset)).toEqual(CAROUSEL_PRESETS.map((p) => p.id));
    for (const tpl of CAROUSEL_STYLE_TEMPLATES) {
      const card = screen.getByTestId("hub-gallery-carousels-" + tpl.id + "-card");
      expect(card).toHaveAttribute("data-preset", tpl.preset);
      expect(card).toHaveTextContent(tpl.title.ru);
      const img = screen.getByTestId("hub-gallery-carousels-" + tpl.id + "-preview").querySelector("img");
      expect(img).not.toBeNull();
      expect(img?.getAttribute("src")).toBe(tpl.previewSrc);
      expect(img?.getAttribute("alt")).toBe(tpl.title.ru);
    }
    expect(gallery).not.toHaveTextContent("Светлый минимализм");
    expect(gallery).not.toHaveTextContent("Нуар");
    expect(gallery).not.toHaveTextContent("Океан-градиент");
    expect(gallery).not.toHaveTextContent("Крупный плакат");
    expect(gallery).not.toHaveTextContent("Швейцарская сетка");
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
    expect(screen.getByText("Сделай карусель в стиле «" + tpl.title.ru + "»")).toBeInTheDocument();
    expect(screen.queryByTestId("carousel-topic-input")).toBeNull();
  });

  it("«Хочу такое же» передаёт точный preset нового стиля, и генератор сохраняет карусель в нём", async () => {
    vi.useFakeTimers();
    mockPlanCarousel.mockResolvedValue({
      ok: true,
      plan: {
        label: "СТИЛЬ",
        slides: [
          { title: "Обложка", subtitle: "Первый слайд" },
          { title: "Середина", subtitle: "Второй слайд" },
          { title: "Финал", subtitle: "Призыв" },
        ],
        cta: "Сохрани",
        caption: "Подпись",
      },
    });
    const { saveCarousel } = await import("@/lib/carousel.functions");
    vi.mocked(saveCarousel).mockImplementation((async (opts?: { data?: { doc?: { preset?: string } } }) => ({
      ok: true,
      id: "c-style",
      doc: opts?.data?.doc,
    })) as typeof saveCarousel);

    const tpl = CAROUSEL_STYLE_TEMPLATES.find((item) => item.preset === "dark-cinema")!;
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

    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByTestId("carousel-skip"));
    fireEvent.click(screen.getByTestId("carousel-send"));
    expect(mockPlanCarousel).toHaveBeenCalledWith({
      data: expect.objectContaining({ topic: tpl.prompt.ru, angle: tpl.angle, slidesCount: tpl.slidesCount }),
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    fireEvent.click(screen.getByTestId("carousel-generate"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3600);
    });
    expect(saveCarousel).toHaveBeenCalled();
    const saved = vi.mocked(saveCarousel).mock.calls[0]?.[0] as {
      data: { doc: { preset?: string; palette?: string; font?: string } };
    };
    expect(saved.data.doc.preset).toBe("dark-cinema");
    expect(saved.data.doc.palette).toBe(tpl.palette);
    expect(saved.data.doc.font).toBe(tpl.font);
    vi.useRealTimers();
  });

  it("шаблоны идут горизонтальным слайдером со стрелками", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} onPickTemplate={vi.fn()} legacyAccess />
      </LangProvider>,
    );
    expect(screen.queryByTestId("hub-slider-drawer-scroller")).toBeNull();
    for (const id of ["hub-slider-neural", "hub-slider-carousels", "hub-slider-images"]) {
      const scroller = screen.getByTestId(id + "-scroller");
      expect(scroller.className).toContain("overflow-x-auto");
      expect(scroller.className).not.toContain("snap-x");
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

  it("превью в Контент-заводе: 0 <video> на первом экране, скелетон до onLoad и ленивая подгрузка видео при наведении (максимум 1 активное)", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    try {
      const { container } = render(
        <LangProvider initialLang="ru" initialSource="saved">
          <ProductionHubGalleries lang="ru" onOpenStudio={vi.fn()} onUseTemplate={vi.fn()} />
        </LangProvider>,
      );

      // При открытии Контент-завода ни один <video> не монтируется - 0 байт MP4 на старте
      expect(container.querySelectorAll("video")).toHaveLength(0);

      // Порядок витрины чередуется при каждом заходе, поэтому берём карточки по позиции на экране.
      const shownIds = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-testid^="hub-gallery-neural-"][data-testid$="-card"]',
        ),
      ).map((el) =>
        el
          .getAttribute("data-testid")!
          .replace(/^hub-gallery-neural-/, "")
          .replace(/-card$/, ""),
      );
      expect(shownIds).toHaveLength(VIDEO_TEMPLATES.length);
      expect(new Set(shownIds).size).toBe(VIDEO_TEMPLATES.length);
      const byId = new Map(VIDEO_TEMPLATES.map((t) => [t.id, t]));
      const firstTpl = byId.get(shownIds[0]!)!;
      const secondTpl = byId.get(shownIds[1]!)!;
      const fifthTpl = byId.get(shownIds[4]!)!;

      // Скелетон на монохромных токенах bg-muted + animate-pulse виден до onLoad постера
      const firstSkel = screen.getByTestId(`hub-gallery-neural-${firstTpl.id}-skeleton`);
      expect(firstSkel.className).toContain("animate-pulse");
      expect(firstSkel.className).toContain("bg-muted");

      const firstImg = screen.getByTestId(`hub-gallery-neural-${firstTpl.id}-preview`).querySelector("img")!;
      const fifthImg = screen.getByTestId(`hub-gallery-neural-${fifthTpl.id}-preview`).querySelector("img")!;
      expect(firstImg.getAttribute("loading")).toBe("eager");
      expect(firstImg.getAttribute("decoding")).toBe("async");
      expect(fifthImg.getAttribute("loading")).toBe("lazy");

      fireEvent.load(firstImg);
      expect(screen.queryByTestId(`hub-gallery-neural-${firstTpl.id}-skeleton`)).toBeNull();

      // Наведение на первую карточку монтирует ровно 1 <video>
      const firstCard = screen.getByTestId(`hub-gallery-neural-${firstTpl.id}-card`);
      const secondCard = screen.getByTestId(`hub-gallery-neural-${secondTpl.id}-card`);
      fireEvent.mouseEnter(firstCard);
      expect(container.querySelectorAll("video")).toHaveLength(1);
      expect(screen.getByTestId(`hub-gallery-neural-${firstTpl.id}-video`).getAttribute("src")).toBe(firstTpl.videoUrl);

      // Наведение на вторую карточку останавливает первую - одновременно играет не больше 1 видео
      fireEvent.mouseEnter(secondCard);
      expect(container.querySelectorAll("video")).toHaveLength(1);
      expect(screen.queryByTestId(`hub-gallery-neural-${firstTpl.id}-video`)).toBeNull();
      expect(screen.getByTestId(`hub-gallery-neural-${secondTpl.id}-video`).getAttribute("src")).toBe(secondTpl.videoUrl);

      fireEvent.mouseLeave(secondCard);
      expect(container.querySelectorAll("video")).toHaveLength(0);
    } finally {
      playSpy.mockRestore();
      pauseSpy.mockRestore();
    }
  });

  it("в модальном окне шаблона карусели листаются все слайды кнопками, точками, клавишами и свайпом", () => {
    for (const tpl of CAROUSEL_STYLE_TEMPLATES) {
      expect(tpl.previewSlides).toHaveLength(tpl.slidesCount);
      expect(tpl.previewSlides[0]).toBe(tpl.previewSrc);
    }

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionHubGalleries lang="ru" onOpenStudio={vi.fn()} onUseTemplate={vi.fn()} />
      </LangProvider>,
    );

    const tpl = CAROUSEL_STYLE_TEMPLATES[0]!;
    fireEvent.click(screen.getByTestId("hub-gallery-carousels-" + tpl.id + "-preview"));

    expect(screen.getByTestId("hub-template-carousel-viewer")).toBeInTheDocument();
    expect(screen.getByTestId("hub-template-carousel-counter")).toHaveTextContent(`1 / ${tpl.slidesCount}`);
    expect(screen.getByTestId("hub-template-carousel-img")).toHaveAttribute("src", tpl.previewSlides[0]);
    expect(screen.getByTestId("hub-template-carousel-prev")).toBeDisabled();

    // Кнопка «Вперёд»
    fireEvent.click(screen.getByTestId("hub-template-carousel-next"));
    expect(screen.getByTestId("hub-template-carousel-counter")).toHaveTextContent(`2 / ${tpl.slidesCount}`);
    expect(screen.getByTestId("hub-template-carousel-img")).toHaveAttribute("src", tpl.previewSlides[1]);

    // Свайп влево (следующий слайд)
    const stage = screen.getByTestId("hub-template-carousel-stage");
    fireEvent.touchStart(stage, { touches: [{ clientX: 240, clientY: 100 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 140, clientY: 105 }] });
    expect(screen.getByTestId("hub-template-carousel-counter")).toHaveTextContent(`3 / ${tpl.slidesCount}`);
    expect(screen.getByTestId("hub-template-carousel-img")).toHaveAttribute("src", tpl.previewSlides[2]);

    // Клавиатура ArrowRight -> 4-й слайд, ArrowLeft -> 3-й слайд
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByTestId("hub-template-carousel-counter")).toHaveTextContent(`4 / ${tpl.slidesCount}`);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByTestId("hub-template-carousel-counter")).toHaveTextContent(`3 / ${tpl.slidesCount}`);

    // Клик по последней точке
    const lastIdx = tpl.slidesCount - 1;
    fireEvent.click(screen.getByTestId("hub-template-carousel-dot-" + lastIdx));
    expect(screen.getByTestId("hub-template-carousel-counter")).toHaveTextContent(`${tpl.slidesCount} / ${tpl.slidesCount}`);
    expect(screen.getByTestId("hub-template-carousel-img")).toHaveAttribute("src", tpl.previewSlides[lastIdx]);
    expect(screen.getByTestId("hub-template-carousel-next")).toBeDisabled();

    // Свайп вправо (предыдущий слайд)
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 120 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 210, clientY: 125 }] });
    expect(screen.getByTestId("hub-template-carousel-counter")).toHaveTextContent(`${tpl.slidesCount - 1} / ${tpl.slidesCount}`);
  });
});
