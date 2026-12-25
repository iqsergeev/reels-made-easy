import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/auth", () => ({
  currentEmail: vi.fn(async () => "user@example.com"),
  signOut: vi.fn(),
}));
vi.mock("@/lib/generation-history.functions", () => ({ getMyGenerationHistory: vi.fn() }));

import { ProfileMenu } from "@/components/cabinet/ProfileMenu";
import { GenerationHistoryView } from "@/components/cabinet/GenerationHistoryScreen";
import { CreditsBalanceView } from "@/components/cabinet/CreditsBalance";
import { LangProvider } from "@/lib/i18n";
import type { HistoryItem } from "@/lib/generation-history";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const items: HistoryItem[] = Array.from({ length: 25 }, (_, i) => ({
  id: "l" + i,
  at: new Date(Date.UTC(2026, 11, 25, 10, i)).toISOString(),
  op: "video",
  model: "happywan",
  count: 1,
  status: i === 0 ? "failed" : "done",
  credits: i === 0 ? null : -240,
}));

describe("История генераций", () => {
  it("пункт меню профиля стоит сразу под «Оплатой»", async () => {
    const onHistory = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProfileMenu
          onAccount={vi.fn()}
          onBilling={vi.fn()}
          onHistory={onHistory}
          onPartner={vi.fn()}
        />
      </LangProvider>,
    );
    const trigger = screen.getByTestId("profile-menu-trigger");
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    await screen.findByTestId("profile-menu");
    const labels = screen
      .getAllByRole("menuitem")
      .filter((i) => i.getAttribute("data-testid") !== "profile-menu-header")
      .map((i) => i.textContent);
    expect(labels.slice(0, 4)).toEqual([
      "Мой аккаунт",
      "Оплата и подписка",
      "История генераций",
      "Партнерская программа",
    ]);
    fireEvent.click(screen.getByTestId("profile-menu-history"));
    expect(onHistory).toHaveBeenCalledTimes(1);
  });

  it("в окне баланса кредитов есть ссылка на историю", () => {
    const onOpenHistory = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CreditsBalanceView
          credits={{ balance: 100, allowance: 200, periodEnd: "2027-01-01T00:00:00Z" }}
          open
          onOpenChange={onOpenChange}
          onOpenSubscription={vi.fn()}
          onOpenHistory={onOpenHistory}
        />
      </LangProvider>,
    );
    fireEvent.click(screen.getByTestId("credits-history-link"));
    expect(onOpenHistory).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("показывает сводку, неудавшиеся как «Не удалось (не списано)» и листает страницы", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <GenerationHistoryView
          items={items}
          month={{
            operations: 25,
            failed: 1,
            spent: 5760,
            byOp: [{ op: "video", spent: 5760, count: 24 }],
          }}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("generation-history-operations").textContent).toContain("25");
    const rows = screen.getAllByTestId("generation-history-row");
    const first = rows[0]!;
    expect(rows).toHaveLength(20);
    expect(within(first).getByText("Не удалось (не списано)")).toBeTruthy();
    expect(first.textContent).toContain("Видео - Happy One");
    expect(first.querySelectorAll("td")[3]!.textContent).toBe("-");
    fireEvent.click(screen.getByTestId("generation-history-next"));
    expect(screen.getAllByTestId("generation-history-row")).toHaveLength(5);
    expect(screen.getByTestId("generation-history-page").textContent).toBe("Страница 2 из 2");
  });
});
