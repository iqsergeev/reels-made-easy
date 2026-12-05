import { cleanup, render, screen } from "@testing-library/react";
import { BarChart3, CalendarDays, Compass, Library, MessageCircle, MessageSquareText, Share2, Wand2 } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CabinetSidebar, groupSidebarItems, type SidebarItem } from "@/components/cabinet/CabinetSidebar";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

const production = "Производство";
const settings = "Настройки";

function items(): SidebarItem[] {
  const list: SidebarItem[] = [
    { id: "chat", label: "Чат", icon: MessageCircle, active: false, onSelect: vi.fn(), mark: "бета" },
    { id: "studio", label: "Цех", icon: Wand2, active: false, onSelect: vi.fn(), group: production },
  ];
  list.push(
    { id: "library", label: "Библиотека", icon: Library, active: false, onSelect: vi.fn(), group: production },
    { id: "calendar", label: "Медиаплан", icon: CalendarDays, active: false, onSelect: vi.fn(), group: production },
    { id: "stats", label: "Статистика", icon: BarChart3, active: false, onSelect: vi.fn(), group: production },
    { id: "direction", label: "Направление", icon: Compass, active: false, onSelect: vi.fn(), group: settings },
    { id: "keywords", label: "Кодовые слова", icon: MessageSquareText, active: false, onSelect: vi.fn(), group: settings },
    { id: "socials", label: "Социальные сети", icon: Share2, active: false, onSelect: vi.fn(), group: settings },
  );
  return list;
}

function navOrder(root: HTMLElement) {
  return [...root.querySelectorAll("[data-nav-heading], [data-nav]")].map((el) =>
    el.hasAttribute("data-nav-heading")
      ? `heading:${(el.textContent || "").trim()}`
      : (el.getAttribute("data-nav") ?? ""),
  );
}

describe("порядок меню кабинета", () => {
  it("у обычного пользователя «Чат» сверху, «Цех» первый в «Производстве», без «Работы агента»", () => {
    const groups = groupSidebarItems(items());
    expect(groups.map((g) => [g.label ?? null, g.items.map((i) => i.id)])).toEqual([
      [null, ["chat"]],
      [production, ["studio", "library", "calendar", "stats"]],
      [settings, ["direction", "keywords", "socials"]],
    ]);
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items()} />
      </LangProvider>,
    );
    expect(navOrder(screen.getByTestId("cabinet-sidebar"))).toEqual([
      "chat",
      "heading:Производство",
      "studio",
      "library",
      "calendar",
      "stats",
      "heading:Настройки",
      "direction",
      "keywords",
      "socials",
    ]);
  });

  it("у админа то же меню кабинета, без «Работы агентов»", () => {
    const groups = groupSidebarItems(items());
    expect(groups.map((g) => [g.label ?? null, g.items.map((i) => i.id)])).toEqual([
      [null, ["chat"]],
      [production, ["studio", "library", "calendar", "stats"]],
      [settings, ["direction", "keywords", "socials"]],
    ]);
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items()} />
      </LangProvider>,
    );
    expect(navOrder(screen.getByTestId("cabinet-sidebar"))).toEqual([
      "chat",
      "heading:Производство",
      "studio",
      "library",
      "calendar",
      "stats",
      "heading:Настройки",
      "direction",
      "keywords",
      "socials",
    ]);
    expect(screen.queryByRole("button", { name: "Работа агентов" })).toBeNull();
  });

  it("у «Чата» в меню есть пометка «бета»", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items()} />
      </LangProvider>,
    );
    const mark = screen.getByTestId("cabinet-sidebar").querySelector("[data-nav-mark=chat]");
    expect(mark).toBeTruthy();
    expect(mark).toHaveTextContent("бета");
    expect(screen.getByRole("button", { name: "Чат, бета" })).toBeInTheDocument();
  });
});
