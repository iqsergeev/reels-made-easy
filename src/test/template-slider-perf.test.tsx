import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { ProductionHubGalleries } from "@/components/cabinet/ProductionTemplateHub";
import { TrendingVideoTemplatesSection } from "@/components/cabinet/TrendingVideoTemplatesSection";
import { TrendingImageTemplatesSection } from "@/components/cabinet/TrendingImageTemplatesSection";
import { CommunityTemplatesSection } from "@/components/cabinet/CommunityTemplatesSection";
import type { CommunityVideoTemplate } from "@/lib/community-templates";

const community: CommunityVideoTemplate[] = [1, 2, 3].map((n) => ({
  id: "c-" + n,
  title: "Шаблон сообщества " + n,
  prompt: "prompt " + n,
  videoUrl: "/templates/video/19-earth-zoom-out.mp4",
  posterUrl: "/templates/video/19-earth-zoom-out.webp",
  remixCount: n,
  aspect: "9:16",
  model: null,
  authorName: null,
  createdAt: "2026-12-20T00:00:00Z",
})) as unknown as CommunityVideoTemplate[];

vi.mock("@/lib/community-templates.functions", () => ({
  listCommunityTemplates: vi.fn(async () => ({ ok: true, templates: community, pending: [], isAdmin: false })),
  moderateCommunityTemplate: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function cardBlurs(container: HTMLElement): number {
  // Размытие допустимо только на полноэкранной подложке открытой модалки, не на карточках слайдера.
  return Array.from(container.querySelectorAll("[class*='backdrop-blur']")).filter(
    (el) => !el.className.includes("fixed"),
  ).length;
}

describe("производительность слайдера и витрин шаблонов", () => {
  it("витрины «Нового чата»: без <video> до наведения и без backdrop-blur на карточках", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionHubGalleries lang="ru" onOpenStudio={vi.fn()} onUseTemplate={vi.fn()} />
      </LangProvider>,
    );
    expect(container.querySelectorAll("video")).toHaveLength(0);
    expect(cardBlurs(container)).toBe(0);
    const imgs = Array.from(container.querySelectorAll("img"));
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) expect(img.getAttribute("decoding")).toBe("async");
  });

  it("трендовые видеошаблоны: постеры без <video>, видео только под курсором, без backdrop-blur на карточках", () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendingVideoTemplatesSection lang="ru" onSelectTemplate={vi.fn()} />
      </LangProvider>,
    );
    expect(container.querySelectorAll("video")).toHaveLength(0);
    expect(cardBlurs(container)).toBe(0);
    const card = container.querySelector("[data-testid^='trending-video-card-']") as HTMLElement;
    fireEvent.mouseEnter(card);
    expect(container.querySelectorAll("video")).toHaveLength(1);
    fireEvent.mouseLeave(card);
    expect(container.querySelectorAll("video")).toHaveLength(0);
  });

  it("трендовые фотошаблоны: без backdrop-blur на карточках", () => {
    const { container } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendingImageTemplatesSection lang="ru" onSelectTemplate={vi.fn()} />
      </LangProvider>,
    );
    expect(cardBlurs(container)).toBe(0);
  });

  it("шаблоны сообщества: <video> не монтируется заранее, появляется при наведении и снимается при уходе", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CommunityTemplatesSection lang="ru" onRemixTemplate={vi.fn()} />
      </LangProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("community-template-card-c-1")).toBeTruthy());
    expect(container.querySelectorAll("video")).toHaveLength(0);
    expect(cardBlurs(container)).toBe(0);
    const card = screen.getByTestId("community-template-card-c-1");
    fireEvent.mouseEnter(card);
    expect(container.querySelectorAll("video")).toHaveLength(1);
    fireEvent.mouseLeave(card);
    expect(container.querySelectorAll("video")).toHaveLength(0);
  });
});
