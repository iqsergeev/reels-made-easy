import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageCircle, Wand2 } from "lucide-react";

vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: vi.fn(),
}));

import { CabinetSidebar, SIDEBAR_KEY, groupSidebarItems } from "@/components/cabinet/CabinetSidebar";
import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { ONB_START, applyOnboardingTier, type OnbState } from "@/lib/onboarding-chat";
import { CHAT_JOBS_MAX, newChatJob, readChatJobs, writeChatJobs } from "@/lib/chat-jobs";
import { SUBSCRIBE_BAR_HIDDEN_ON } from "@/lib/subscribe-cta";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("CabinetSidebar", () => {
  const items = (onChat = vi.fn()) => [
    { id: "chat", label: "Чат", icon: MessageCircle, active: true, onSelect: onChat },
    { id: "studio", label: "Цех", icon: Wand2, active: false, onSelect: vi.fn(), badge: 2 },
  ];

  it("collapses to an icon rail and remembers it", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items()} />
      </LangProvider>,
    );
    const aside = screen.getByTestId("cabinet-sidebar");
    expect(aside.dataset["collapsed"]).toBe("false");
    fireEvent.click(screen.getByTestId("sidebar-toggle"));
    expect(aside.dataset["collapsed"]).toBe("true");
    expect(window.localStorage.getItem(SIDEBAR_KEY)).toBe("collapsed");
    // В свёрнутой полосе подпись раздела - в aria-label.
    expect(aside.querySelector('[data-nav="chat"]')?.getAttribute("aria-label")).toBe("Чат");
    fireEvent.click(screen.getByTestId("sidebar-toggle"));
    expect(window.localStorage.getItem(SIDEBAR_KEY)).toBeNull();
  });

  it("opens the mobile drawer and closes it after picking a section", () => {
    const onChat = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items(onChat)} />
      </LangProvider>,
    );
    fireEvent.click(screen.getByTestId("drawer-open"));
    const drawer = screen.getByTestId("cabinet-drawer");
    // Шторка ниже окон подтверждения (z-[100]).
    expect(drawer.className).toContain("z-[90]");
    fireEvent.click(drawer.querySelector('[data-nav="chat"]')!);
    expect(onChat).toHaveBeenCalled();
    expect(screen.queryByTestId("cabinet-drawer")).toBeNull();
  });

  it("focuses the drawer itself, not the close button, and the close button has no focus ring", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items()} />
      </LangProvider>,
    );
    fireEvent.click(screen.getByTestId("drawer-open"));
    const close = screen.getByTestId("drawer-close");
    const dialog = screen.getByRole("dialog", { name: "Разделы кабинета" });
    expect(document.activeElement).toBe(dialog);
    expect(document.activeElement).not.toBe(close);
    expect(close.className).toMatch(/outline-none/);
    expect(close.className).toMatch(/-webkit-tap-highlight-color:transparent/);
    expect(close.className).not.toMatch(/focus:ring-2/);
  });

  it("hides mobileHidden items in the phone drawer but keeps them in the desktop rail", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar
          items={[
            { id: "chat", label: "Чат", icon: MessageCircle, active: true, onSelect: vi.fn(), mobileHidden: true },
            { id: "profile", label: "Профиль", icon: Wand2, active: false, onSelect: vi.fn() },
          ]}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("cabinet-sidebar").querySelector('[data-nav="chat"]')).toBeTruthy();
    fireEvent.click(screen.getByTestId("drawer-open"));
    const drawer = screen.getByTestId("cabinet-drawer");
    expect(drawer.querySelector('[data-nav="chat"]')).toBeNull();
    expect(drawer.querySelector('[data-nav="profile"]')).toBeTruthy();
  });

  it("can render a menu without a Chat item in the rail or the drawer", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar
          items={[
            { id: "studio", label: "Цех", icon: Wand2, active: false, onSelect: vi.fn() },
            { id: "profile", label: "Профиль", icon: Wand2, active: true, onSelect: vi.fn() },
          ]}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("cabinet-sidebar").querySelector('[data-nav="chat"]')).toBeNull();
    fireEvent.click(screen.getByTestId("drawer-open"));
    expect(screen.getByTestId("cabinet-drawer").querySelector('[data-nav="chat"]')).toBeNull();
    expect(screen.getByTestId("cabinet-drawer").querySelector('[data-nav="profile"]')).toBeTruthy();
  });

  it("keeps the settings gear in the desktop rail and in the phone drawer", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar
          items={[{ id: "chat", label: "Чат", icon: MessageCircle, active: true, onSelect: vi.fn() }]}
          account={<button type="button" data-testid="settings-open">Настройки</button>}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("cabinet-sidebar").querySelector("[data-testid=settings-open]")).toBeTruthy();
    fireEvent.click(screen.getByTestId("drawer-open"));
    expect(screen.getByTestId("drawer-account").querySelector("[data-testid=settings-open]")).toBeTruthy();
  });

  it("renders non-clickable group headings and a mark on Chat", () => {
    const onChat = vi.fn();
    const onStudio = vi.fn();
    const onSocials = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar
          items={[
            { id: "chat", label: "Чат", icon: MessageCircle, active: true, onSelect: onChat, mark: "главное" },
            { id: "studio", label: "Цех", icon: Wand2, active: false, onSelect: onStudio, group: "Производство" },
            { id: "socials", label: "Соцсети", icon: Wand2, active: false, onSelect: onSocials, group: "Настройки" },
          ]}
        />
      </LangProvider>,
    );
    const aside = screen.getByTestId("cabinet-sidebar");
    const headings = [...aside.querySelectorAll("[data-nav-heading]")].map((el) => el.textContent);
    expect(headings).toEqual(["Производство", "Настройки"]);
    expect(aside.querySelector("[data-nav-heading]")?.tagName).not.toBe("BUTTON");
    expect(aside.querySelector('[data-nav-mark="chat"]')?.textContent).toBe("главное");
    fireEvent.click(aside.querySelector("[data-nav-heading]")!);
    expect(onChat).not.toHaveBeenCalled();
    expect(onStudio).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("drawer-open"));
    const drawer = screen.getByTestId("cabinet-drawer");
    expect([...drawer.querySelectorAll("[data-nav-heading]")].map((el) => el.textContent)).toEqual([
      "Производство",
      "Настройки",
    ]);
    expect(drawer.querySelector('[data-nav-mark="chat"]')?.textContent).toBe("главное");
    const order = [...drawer.querySelectorAll("[data-nav]")].map((el) => el.getAttribute("data-nav"));
    expect(order).toEqual(["chat", "studio", "socials"]);
  });

  it("hides group headings in the collapsed rail and keeps a divider", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar
          items={[
            { id: "chat", label: "Чат", icon: MessageCircle, active: true, onSelect: vi.fn(), mark: "главное" },
            { id: "studio", label: "Цех", icon: Wand2, active: false, onSelect: vi.fn(), group: "Производство" },
            { id: "socials", label: "Соцсети", icon: Wand2, active: false, onSelect: vi.fn(), group: "Настройки" },
          ]}
        />
      </LangProvider>,
    );
    fireEvent.click(screen.getByTestId("sidebar-toggle"));
    const aside = screen.getByTestId("cabinet-sidebar");
    expect(aside.querySelectorAll("[data-nav-heading]")).toHaveLength(0);
    expect(aside.querySelectorAll("[data-nav-divider]").length).toBeGreaterThan(0);
    expect(aside.querySelector("[data-nav-mark]")).toBeNull();
    expect(aside.querySelector('[data-nav="chat"]')?.getAttribute("aria-label")).toBe("Чат");
  });
});

describe("groupSidebarItems", () => {
  it("keeps ungrouped items first and clusters the rest by group label", () => {
    const items = [
      { id: "chat", label: "Чат", icon: MessageCircle, active: true, onSelect: () => undefined },
      { id: "studio", label: "Цех", icon: Wand2, active: false, onSelect: () => undefined, group: "Производство" },
      { id: "stats", label: "Статистика", icon: Wand2, active: false, onSelect: () => undefined, group: "Производство" },
      { id: "profile", label: "Профиль", icon: Wand2, active: false, onSelect: () => undefined, group: "Настройки" },
    ];
    const groups = groupSidebarItems(items);
    expect(groups.map((g) => [g.label, g.items.map((it) => it.id)])).toEqual([
      [undefined, ["chat"]],
      ["Производство", ["studio", "stats"]],
      ["Настройки", ["profile"]],
    ]);
  });
});

describe("chat jobs storage", () => {
  it("keeps only queued reels, newest last, capped", () => {
    const kv = memory();
    const pick = newChatJob({ text: "Хук", caption: "" });
    const queued = Array.from({ length: CHAT_JOBS_MAX + 3 }, (_, i) => ({
      ...newChatJob({ text: `Хук ${i}`, caption: "Подпись" }, i),
      stage: "queued" as const,
      batchId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    }));
    writeChatJobs(kv, "u1", [pick, ...queued]);
    const back = readChatJobs(kv, "u1");
    expect(back).toHaveLength(CHAT_JOBS_MAX);
    expect(back.every((j) => j.batchId && j.stage === "queued")).toBe(true);
    expect(back.at(-1)?.hook).toBe(`Хук ${CHAT_JOBS_MAX + 2}`);
    expect(readChatJobs(kv, "other")).toEqual([]);
  });
});

describe("chat-first results", () => {
  it("offers «Создать видео» under each hook and does not put a subscribe button in the results", () => {
    let s = applyOnboardingTier({ ...ONB_START }, false);
    s = {
      ...s,
      step: "results",
      direction: { niche: "realty", subtype: "realtor", source: "ai", confirmed: true },
      results: {
        headlines: [{ text: "Заголовок", caption: "Подпись" }],
        hooks: [{ text: "Хук", caption: "" }],
        scripts: [],
        checks: [],
        generatedAt: "2026-11-25T00:00:00Z",
      },
    } as unknown as OnbState;
    const onCreate = vi.fn();
    const onPlan = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OnboardingChat variant="tab" initialState={s} onDone={vi.fn()} onCreateVideo={onCreate} onOpenPlan={onPlan} />
      </LangProvider>,
    );
    const buttons = screen.getAllByRole("button", { name: ru.chatFlow.createVideo });
    expect(buttons).toHaveLength(2);
    expect(screen.queryByRole("button", { name: ru.onboardingChat.results.copy })).toBeNull();
    fireEvent.click(buttons[0]!);
    expect(onCreate).toHaveBeenCalledWith({ text: "Заголовок", caption: "Подпись" });
    expect(screen.queryByRole("button", { name: "Оформить подписку" })).toBeNull();
    // Бесплатно: поле на итогах есть и без подсказки, а платного «Уточнить» нет.
    expect(document.querySelector("[data-testid=onb-composer] textarea")?.getAttribute("placeholder")).toBe("Напиши тут");
    expect(screen.queryByRole("button", { name: ru.onboardingChat.profileRefine })).toBeNull();
    // Своего меню «Боты и автоматизация» во вкладке нет - разделы в общей панели.
    expect(screen.queryByRole("button", { name: ru.onboardingShell.menu })).toBeNull();
  });

  it("never covers the chat composer with the subscribe bar", () => {
    expect(SUBSCRIBE_BAR_HIDDEN_ON).toContain("chat");
  });
});
