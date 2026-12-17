import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return { ...actual, useNavigate: () => navigate };
});

import { PresentationDeck } from "@/components/presentation/PresentationDeck";
import { formatThousands, PRESENTATION_SLIDES } from "@/lib/presentation-content";
import { CONSULT_QUESTION_COUNT, CONSULT_TOPICS } from "@/lib/presentation-consult";
import { Route } from "@/routes/presentation";

const scrollIntoView = vi.fn();

beforeEach(() => {
  scrollIntoView.mockReset();
  navigate.mockReset();
  Element.prototype.scrollIntoView = scrollIntoView;
  window.history.replaceState(null, "", "/presentation");
});

describe("страница /presentation", () => {
  it("содержит 22 слайда в заданном порядке", () => {
    expect(PRESENTATION_SLIDES.map((s) => s.id)).toEqual([
      "context",
      "problem",
      "uniqueness",
      "backing",
      "avatar",
      "cuts",
      "trends",
      "neural",
      "carousels",
      "codewords",
      "weekly",
      "oki",
      "stats",
      "publish",
      "roadmap",
      "monetization",
      "modules",
      "market",
      "competitors",
      "channels",
      "goal",
      "consult",
    ]);
    expect(PRESENTATION_SLIDES.filter((s) => s.kind === "product").map((s) => s.label)).toEqual([
      "Продукт 1",
      "Продукт 2",
      "Продукт 3",
      "Продукт 4",
      "Продукт 5",
      "Продукт 6",
    ]);
    expect(PRESENTATION_SLIDES.filter((s) => s.kind === "addon").map((s) => s.id)).toEqual([
      "codewords",
      "weekly",
      "stats",
      "publish",
    ]);
  });

  it("текст без длинных тире и без названий вендоров", () => {
    const modules = PRESENTATION_SLIDES.find((s) => s.id === "modules")!;
    expect(modules.soon).toBe(true);
    expect(modules.points.join(" ")).toMatch(/Zernio/);
    expect(modules.points.join(" ")).toMatch(/ChatGPT/);
    expect(modules.points.join(" ")).toMatch(/Claude/);
    expect(modules.points.join(" ")).toMatch(/ElevenLabs/);
    expect(modules.points.join(" ")).toMatch(/HeyGen/);
    expect(modules.lead).toMatch(/Базовый/);
    const rest = JSON.stringify(PRESENTATION_SLIDES.filter((s) => s.id !== "modules"));
    expect(rest).not.toMatch(/[—–]/);
    expect(rest).not.toMatch(/zernio|openai|google|gpt|sora|veo|kling|runway|heygen/i);
    expect(rest).not.toMatch(/ниш/i);
    expect(JSON.stringify(PRESENTATION_SLIDES)).not.toMatch(/[—–]/);
    expect(JSON.stringify(PRESENTATION_SLIDES)).not.toMatch(/ниш/i);
    const consult = JSON.stringify(CONSULT_TOPICS);
    expect(consult).not.toMatch(/[—–]/);
    expect(consult).not.toMatch(/zernio|openai|google|gpt|sora|veo|kling|runway|heygen/i);
    expect(consult).not.toMatch(/ниш/i);
    expect(CONSULT_QUESTION_COUNT).toBeGreaterThanOrEqual(14);
    expect(CONSULT_TOPICS.map((x) => x.id)).toEqual([
      "structure",
      "valuation",
      "funding",
      "scale",
      "team",
    ]);
  });

  it("на обзоре все шесть продуктов, статус честный, планы не выданы за готовое", () => {
    const productIds = PRESENTATION_SLIDES.filter((s) => s.kind === "product").map((s) => s.id);
    expect(productIds).toEqual(["backing", "avatar", "cuts", "trends", "neural", "carousels"]);
    expect(PRESENTATION_SLIDES.find((s) => s.id === "trends")!.title).toBe("Тренды");
    expect(PRESENTATION_SLIDES.find((s) => s.id === "carousels")!.soon).toBe(true);
    expect(PRESENTATION_SLIDES.find((s) => s.id === "carousels")!.title).toBe("Карусели");
    const context = PRESENTATION_SLIDES.find((s) => s.id === "context")!;
    expect(context.title).toMatch(/разрабатывается и тестируется/);
    expect(JSON.stringify(context)).not.toMatch(/развива/i);
    const roadmap = PRESENTATION_SLIDES.find((s) => s.id === "roadmap")!;
    expect(roadmap.lead).toMatch(/в планах/i);
    expect(roadmap.points.join(" ")).toMatch(/Уникализация при заливе/);
    expect(roadmap.points.join(" ")).toMatch(/определения ИИ/);
    expect(roadmap.points.join(" ")).toMatch(/живым человеком/);
    expect(roadmap.points.join(" ")).toMatch(/Threads/);
  });

  it("закрыта от индексации", () => {
    const head = (Route.options.head as () => { meta: Array<Record<string, string>> })();
    expect(head.meta.find((m) => m["name"] === "robots")?.["content"]).toMatch(/noindex/);
    expect(head.meta.find((m) => m["title"])?.["title"]).toBeTruthy();
  });

  it("рисует все слайды, бейджи продуктов и метки секций", () => {
    render(<PresentationDeck />);
    expect(document.querySelectorAll("section.xp-slide")).toHaveLength(PRESENTATION_SLIDES.length);
    expect(screen.getAllByRole("button", { name: /^Слайд \d+:/ })).toHaveLength(
      PRESENTATION_SLIDES.length,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Проект разрабатывается и тестируется, направление - соцсети",
    );
    expect(screen.getByRole("heading", { name: "100 000 платящих клиентов" })).toBeInTheDocument();
    expect(screen.getByText("Продукт 1")).toBeInTheDocument();
    expect(screen.getByText("Продукт 6")).toBeInTheDocument();
    expect(screen.getAllByText("Функционал")).toHaveLength(8);
    expect(screen.getAllByText("Дорожная карта").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("В планах").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Рынок").length).toBeGreaterThanOrEqual(2);
    expect(document.querySelectorAll(".xp-dot--addon")).toHaveLength(4);
    expect(document.querySelectorAll(".xp-dot--plan")).toHaveLength(1);
    expect(document.querySelectorAll(".xp-dot--market")).toHaveLength(2);
    expect(document.querySelectorAll(".xp-dot--business")).toHaveLength(2);
    expect(document.getElementById("slide-3")?.getAttribute("data-slide")).toBe("uniqueness");
    expect(document.getElementById("slide-8")?.getAttribute("data-slide")).toBe("neural");
    expect(document.getElementById("slide-9")?.getAttribute("data-slide")).toBe("carousels");
    expect(document.getElementById("slide-10")?.getAttribute("data-slide")).toBe("codewords");
    expect(document.getElementById("slide-12")?.getAttribute("data-slide")).toBe("oki");
    expect(document.getElementById("slide-15")?.getAttribute("data-slide")).toBe("roadmap");
    expect(document.getElementById("slide-17")?.getAttribute("data-slide")).toBe("modules");
    expect(document.getElementById("slide-18")?.getAttribute("data-slide")).toBe("market");
    expect(document.getElementById("slide-21")?.getAttribute("data-slide")).toBe("goal");
    expect(document.getElementById("slide-22")?.getAttribute("data-slide")).toBe("consult");
    expect(document.querySelectorAll(".xp-dot--concept")).toHaveLength(3);
    expect(screen.getAllByTestId("slide-soon")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "Тренды" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Карусели/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Концепция уникальности" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Модули/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Уникальность относительно OKI" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Вопросы к консультации" })).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/jarvis|джарвис/i);
    expect(screen.getAllByRole("tab")).toHaveLength(CONSULT_TOPICS.length);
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
    expect(scrollIntoView.mock.contexts[3]).toBe(document.getElementById("slide-22"));

    fireEvent.click(screen.getByRole("button", { name: /^Слайд 10: Функционал/ }));
    expect(scrollIntoView.mock.contexts[4]).toBe(document.getElementById("slide-10"));
  });

  it("форматирует число с неразрывным пробелом", () => {
    expect(formatThousands(100000)).toBe("100\u00a0000");
  });

  it("вкладки переключают блоки вопросов консультации", () => {
    render(<PresentationDeck />);
    expect(screen.getByTestId("consult-list")).toHaveTextContent(/юрисдикцию/);
    fireEvent.click(screen.getByRole("tab", { name: "Привлечение инвестиций" }));
    expect(screen.getByTestId("consult-list")).toHaveTextContent(/SAFE/);
    expect(screen.getByTestId("consult-list")).not.toHaveTextContent(/юрисдикцию/);
    fireEvent.click(screen.getByRole("tab", { name: "Экспертиза команды" }));
    expect(screen.getByTestId("consult-list")).toHaveTextContent(/нетворк инвесторов/);
  });


  it("новые слайды про уникальность, модули и OKI стоят в логичных местах", () => {
    const uniqueness = PRESENTATION_SLIDES.find((s) => s.id === "uniqueness")!;
    expect(uniqueness.title).toBe("Концепция уникальности");
    expect(uniqueness.points.join(" ")).toMatch(/Разбор аккаунта/);
    expect(uniqueness.points.join(" ")).toMatch(/Производство/);
    expect(uniqueness.points.join(" ")).toMatch(/Автопилот/);
    expect(uniqueness.points.join(" ")).toMatch(/OKI/);
    expect(uniqueness.soon).toBeFalsy();
    const oki = PRESENTATION_SLIDES.find((s) => s.id === "oki")!;
    expect(oki.title).toBe("Уникальность относительно OKI");
    expect(oki.points.join(" ")).toMatch(/платформа производства/);
    expect(oki.points.join(" ")).toMatch(/слой общения/);
    expect(oki.points.join(" ")).toMatch(/не заменяет/);
    expect(oki.points.join(" ")).toMatch(/от идеи до публикации/);
    expect(oki.soon).toBeFalsy();
    const ids = PRESENTATION_SLIDES.map((s) => s.id);
    expect(ids).not.toContain("jarvis");
    expect(JSON.stringify(PRESENTATION_SLIDES)).not.toMatch(/jarvis|джарвис/i);
    expect(ids.indexOf("uniqueness")).toBe(ids.indexOf("problem") + 1);
    expect(ids.indexOf("oki")).toBe(ids.indexOf("weekly") + 1);
    expect(ids.indexOf("modules")).toBe(ids.indexOf("monetization") + 1);
    expect(ids.at(-1)).toBe("consult");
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
