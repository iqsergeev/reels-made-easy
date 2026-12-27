import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { Film } from "lucide-react";
import { GeneratedPreview } from "@/components/cabinet/MediaplanGenerated";
import type { GeneratedItem } from "@/lib/content.functions";

const base = { id: "1", model: "m", prompt: "- Кинематографичный", params: {}, status: "ready", live: true, aspect: "9:16", hidden: false, createdAt: "" } as const;

describe("GeneratedPreview в Медиаплане", () => {
  it("видео показывает JPEG-постер, а не пустой <video>", () => {
    const item = { ...base, kind: "video", url: "https://x/v.mp4", posterUrl: "/api/content/poster?id=1" } as GeneratedItem;
    const { container } = render(<GeneratedPreview item={item} Icon={Film} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/api/content/poster?id=1");
    expect(container.querySelector("video")).toBeNull();
  });
  it("при ошибке постера - <video> с #t=0.1 и playsInline", () => {
    const item = { ...base, kind: "video", url: "https://x/v.mp4", posterUrl: "/p.jpg" } as GeneratedItem;
    const { container } = render(<GeneratedPreview item={item} Icon={Film} />);
    fireEvent.error(container.querySelector("img")!);
    const v = container.querySelector("video")!;
    expect(v.getAttribute("src")).toBe("https://x/v.mp4#t=0.1");
    expect(v.hasAttribute("playsinline")).toBe(true);
  });
  it("картинка рендерится через <img>", () => {
    const item = { ...base, kind: "image", url: "https://x/i.png", posterUrl: null } as GeneratedItem;
    const { container } = render(<GeneratedPreview item={item} Icon={Film} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://x/i.png");
  });
  it("картинка с posterUrl сначала показывает лёгкое превью и при ошибке падает на оригинал", () => {
    const item = { ...base, kind: "image", url: "https://x/i-4k.jpg", posterUrl: "/api/content/poster?kind=gen&id=1" } as GeneratedItem;
    const { container } = render(<GeneratedPreview item={item} Icon={Film} />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/api/content/poster?kind=gen&id=1");
    fireEvent.error(img);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://x/i-4k.jpg");
  });
});

