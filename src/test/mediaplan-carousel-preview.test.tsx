import { describe, it, expect, afterEach, vi } from "vitest";
import { render, fireEvent, cleanup, screen } from "@testing-library/react";
import { Film } from "lucide-react";
import { GeneratedPreview } from "@/components/cabinet/MediaplanGenerated";
import { CAROUSEL_MAX_PUBLISH_SLIDES } from "@/lib/carousel-publish";
import { SLIDES_MAX, type CarouselDoc } from "@/lib/carousel";
import type { GeneratedItem } from "@/lib/content.functions";

vi.mock("@/lib/content.functions", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
}));

const doc: CarouselDoc = {
  v: 1,
  format: "designer",
  palette: "night",
  font: "inter",
  topic: "Кадр",
  angle: "checklist",
  label: "СЕРИЯ",
  caption: "",
  slides: [1, 2, 3].map((n) => ({
    title: `Слайд ${n}`,
    subtitle: "",
    cta: "",
    username: "@a",
    alignV: "center",
    alignH: "left",
    showNumber: true,
  })),
  bgIds: [],
};

const carousel = {
  id: "c1",
  model: "carousel-designer",
  prompt: "Как из одного кадра сделать три рилса?",
  kind: "carousel",
  params: { carousel: JSON.stringify(doc), mediaplan_at: "2026-12-28T06:00:00.000Z" },
  status: "ready",
  url: null,
  live: true,
  aspect: "4:5",
  hidden: false,
  createdAt: "",
} as unknown as GeneratedItem;

afterEach(() => cleanup());

describe("Превью карусели в Медиаплане", () => {
  it("рисует настоящий слайд на canvas вместо иконки-заглушки и показывает счётчик 1 / N", async () => {
    const { container } = render(<GeneratedPreview item={carousel} Icon={Film} locale="ru" />);
    const preview = container.querySelector('[data-testid="mediaplan-carousel-preview"]');
    expect(preview).not.toBeNull();
    expect(await screen.findByTestId("carousel-slide-canvas")).toBeTruthy();
    expect(container.querySelector('[data-testid="mediaplan-carousel-badge"]')?.textContent).toBe(
      "1 / 3",
    );
  });

  it("листает слайды стрелками в миниатюре", async () => {
    const { container } = render(<GeneratedPreview item={carousel} Icon={Film} locale="ru" />);
    await screen.findByTestId("carousel-slide-canvas");
    fireEvent.click(container.querySelector('[data-testid="mediaplan-carousel-next"]')!);
    expect(
      container
        .querySelector('[data-testid="mediaplan-carousel-preview"]')
        ?.getAttribute("data-slide"),
    ).toBe("2");
    fireEvent.click(container.querySelector('[data-testid="mediaplan-carousel-prev"]')!);
    fireEvent.click(container.querySelector('[data-testid="mediaplan-carousel-prev"]')!);
    expect(container.querySelector('[data-testid="mediaplan-carousel-badge"]')?.textContent).toBe(
      "3 / 3",
    );
  });

  it("по нажатию открывает просмотр всех слайдов", async () => {
    const { container } = render(<GeneratedPreview item={carousel} Icon={Film} locale="ru" />);
    await screen.findByTestId("carousel-slide-canvas");
    fireEvent.click(container.querySelector('[data-testid="mediaplan-carousel-preview"]')!);
    const viewer = await screen.findByTestId("mediaplan-carousel-viewer");
    expect(viewer).toBeTruthy();
    fireEvent.click(screen.getByTestId("mediaplan-carousel-viewer-next"));
    expect(screen.getByTestId("mediaplan-carousel-viewer-counter").textContent).toBe("2 / 3");
  });

  it("публикация отправляет все слайды карусели до максимума 12", () => {
    expect(CAROUSEL_MAX_PUBLISH_SLIDES).toBe(SLIDES_MAX);
  });
});
