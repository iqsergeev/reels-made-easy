import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MessageCircle, Wand2 } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { CabinetSidebar } from "@/components/cabinet/CabinetSidebar";
import { cabinetLocked, expressComplete, expressDone } from "@/lib/unpack";

afterEach(cleanup);

describe("кабинет закрыт до конца быстрой базы знаний о тебе", () => {
  const fresh = { tier: "free", step: "focus" };
  const atBackings = { tier: "free", step: "backings", direction: { confirmed: true }, results: { hooks: [{ text: "x" }] } };
  const hooksShown = { tier: "free", step: "results", backingsAt: "2026-11-29T00:00:00Z" };

  it("полная база знаний о тебе или первый ролик открывают кабинет", () => {
    expect(expressComplete({ fullDone: true })).toBe(true);
    expect(expressComplete({ batches: 1, chatState: fresh })).toBe(true);
  });

  it("новый экспресс: направление, подложки и хуки - ещё закрыто, нужен первый ролик", () => {
    expect(expressComplete({ chatState: fresh })).toBe(false);
    expect(expressComplete({ chatState: atBackings })).toBe(false);
    expect(expressComplete({ chatCompletedAt: "2026-11-29T00:00:01Z", chatState: hooksShown })).toBe(false);
    expect(expressComplete({ chatCompletedAt: "2026-11-29T00:00:01Z", chatState: hooksShown, batches: 1 })).toBe(true);
  });

  it("старые завершённые памяти (без шага подложек) и полный чат не закрываются", () => {
    expect(expressComplete({ chatCompletedAt: "2026-11-01T00:00:00Z", chatState: { tier: "free", step: "results" } })).toBe(true);
    expect(expressComplete({ chatCompletedAt: "2026-11-01T00:00:00Z", chatState: { tier: "paid", step: "results" } })).toBe(true);
  });

  it("на шаге подложек сборки ещё закрыты, после хуков - первый ролик можно собрать", () => {
    expect(expressDone({ chatState: atBackings })).toBe(false);
    expect(expressDone({ chatCompletedAt: "x", chatState: hooksShown })).toBe(true);
  });

  it("замок - только если точно знаем: нет миграции или старый ответ без поля - открыто", () => {
    expect(cabinetLocked({ available: true, complete: false })).toBe(true);
    expect(cabinetLocked({ available: true, complete: true })).toBe(false);
    expect(cabinetLocked({ available: false, complete: false })).toBe(false);
    expect(cabinetLocked({ available: true })).toBe(false);
    expect(cabinetLocked(null)).toBe(false);
  });

  it("в меню закрытые пункты с замком, клик ведёт куда скажет кабинет (в чат)", () => {
    const toChat = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar
          items={[
            { id: "chat", label: "Чат", icon: MessageCircle, active: true, onSelect: vi.fn() },
            {
              id: "studio",
              label: "Цех",
              icon: Wand2,
              active: false,
              onSelect: toChat,
              badge: 2,
              locked: true,
              lockedHint: "Откроется после базы знаний о тебе",
            },
          ]}
        />
      </LangProvider>,
    );
    expect(screen.getAllByTestId("nav-lock-studio").length).toBeGreaterThan(0);
    expect(screen.queryAllByTestId("nav-lock-chat")).toHaveLength(0);
    const btn = document.querySelector('[data-nav="studio"]') as HTMLElement;
    expect(btn.getAttribute("data-locked")).toBe("true");
    expect(btn.textContent).not.toContain("2");
    fireEvent.click(btn);
    expect(toChat).toHaveBeenCalled();
  });
});

describe("«Пригласить друга» до памяти", () => {
  it("замок и подсказка, нажатие уходит в обработчик кабинета (чат)", async () => {
    const { InviteFriendButton } = await import("@/components/cabinet/ReferralScreen");
    const toChat = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <InviteFriendButton locked onClick={toChat} />
      </LangProvider>,
    );
    const btn = screen.getByTestId("invite-friend");
    expect(btn.getAttribute("data-locked")).toBe("true");
    expect(btn.getAttribute("aria-label")).toBe("Пригласить друга. Откроется после базы знаний о тебе");
    expect(screen.getByTestId("invite-friend-lock")).toBeTruthy();
    fireEvent.click(btn);
    expect(toChat).toHaveBeenCalled();
  });
});
