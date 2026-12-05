import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<typeof import("@tanstack/react-router")>(
    "@tanstack/react-router",
  );
  return { ...actual, useNavigate: () => navigate };
});

import { PresentationDeck } from "@/components/presentation/PresentationDeck";
import { formatThousands, PRESENTATION_SLIDES } from "@/lib/presentation-content";
import { Route } from "@/routes/presentation";

const scrollIntoView = vi.fn();

beforeEach(() => {
  scrollIntoView.mockReset();
  navigate.mockReset();
  Element.prototype.scrollIntoView = scrollIntoView;
  window.history.replaceState(null, "", "/presentation");
});

describe("страница /presentation", () => {
  it("содержит 14 слайдов в заданном порядке", () => {
    expect(PRESENTATION_SLIDES.map((s) => s.id)).toEqual([
      "title",
      "context",
      "problem",
      "backing",
      "avatar",
      "cuts",
      "trends",
      "neural",
      "codewords",
      "weekly",
      "jarvis",
      "stats",
      "publish",
      "goal",
    ]);
    expect(PRESENTATION_SLIDES.filter((s) => s.kind === "product").map((s) => s.label)).toEqual([
      "Продукт 1",
      "Продукт 2",
      "Продукт 3",
      "Продукт 4",
      "Продукт 5",
    ]);
    expect(PRESENTATION_SLIDES.filter((s) => s.kind === "addon").map((s) => s.id)).toEqual([
      "codewords",
      "weekly",
      "jarvis",
      "stats",
      "publish",
    ]);
  });

  it("текст без длинных тире и без названий вендоров", () => {
    const all = JSON.stringify(PRESENTATION_SLIDES);
    expect(all).not.toMatch(/[—–]/);
    expect(all).not.toMatch(/zernio|openai|google|gpt|sora|veo|kling|runway|heygen/i);
    expect(all).not.toMatch(/ниш/i);
  });

  it("закрыта от индексации", () => {
    const head = (Route.options.head as () => { meta: Array<Record<string, string>> })();
    expect(head.meta.find((m) => m["name"] === "robots")?.["content"]).toMatch(/noindex/);
    expect(head.meta.find((m) => m["title"])?.["title"]).toBeTruthy();
  });

  it("рисует все слайды, бейджи продуктов и метку функционала", () => {
    render(<PresentationDeck />);
    expect(document.querySelectorAll("section.xp-slide")).toHaveLength(PRESENTATION_SLIDES.length);
    expect(screen.getAllByRole("button", { name: /^Слайд \d+:/ })).toHaveLength(
      PRESENTATION_SLIDES.length,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("xReels");
    expect(screen.getByRole("heading", { name: "100 000 платящих клиентов" })).toBeInTheDocument();
    expect(screen.getByText("Продукт 1")).toBeInTheDocument();
    expect(screen.getByText("Продукт 5")).toBeInTheDocument();
    expect(screen.getAllByText("Функционал")).toHaveLength(10);
    expect(document.querySelectorAll(".xp-dot--addon")).toHaveLength(5);
    expect(document.querySelectorAll(".xp-dot--gap")).toHaveLength(3);
    expect(document.getElementById("slide-8")?.getAttribute("data-slide")).toBe("neural");
    expect(document.getElementById("slide-9")?.getAttribute("data-slide")).toBe("codewords");
    expect(document.getElementById("slide-11")?.getAttribute("data-slide")).toBe("jarvis");
    expect(screen.getAllByTestId("slide-soon")).toHaveLength(1);
    expect(document.getElementById("slide-11")).toHaveTextContent(/скоро/i);
    expect(document.getElementById("slide-12")?.getAttribute("data-slide")).toBe("stats");
    expect(document.getElementById("slide-13")?.getAttribute("data-slide")).toBe("publish");
    expect(document.getElementById("slide-14")?.getAttribute("data-slide")).toBe("goal");
  });

  it("точка и стрелки прокручивают к нужному слайду", () => {
    render(<PresentationDeck />);
    fireEvent.click(screen.getByRole("button", { name: /^Слайд 4:/ }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById("slide-4"));

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(scrollIntoView.mock.contexts[1]).toBe(document.getElementById("slide-2"));
    fireEvent.keyDown(window, { key: " " });
    expect(scrollIntoView.mock.contexts[2]).toBe(document.getElementById("slide-2"));
    fireEvent.keyDown(window, { key: "End" });
    expect(scrollIntoView.mock.contexts[3]).toBe(document.getElementById("slide-14"));

    fireEvent.click(screen.getByRole("button", { name: /^Слайд 9: Функционал/ }));
    expect(scrollIntoView.mock.contexts[4]).toBe(document.getElementById("slide-9"));
  });

  it("форматирует число с неразрывным пробелом", () => {
    expect(formatThousands(100000)).toBe("100\u00a0000");
  });

  it("плашка «подписка от $20» на слайде цели ведёт на вход", () => {
    render(<PresentationDeck />);
    const pill = screen.getByRole("link", { name: "Подписка от $20 - перейти ко входу" });
    expect(pill).toHaveAttribute("href", "/login");
    fireEvent.pointerDown(pill, { clientX: 120, clientY: 200 });
    fireEvent.click(pill, { clientX: 122, clientY: 201, button: 0 });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({ to: "/login" });
  });

});
