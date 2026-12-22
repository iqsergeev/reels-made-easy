import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { PlanErrorNote, PlanLimitCard } from "@/components/cabinet/PlanLimitCard";
import { DEMO_HOOK_LIMIT_MESSAGE, DEMO_LIMIT_MESSAGE, DEMO_YAPPING_LIMIT_MESSAGE, FREE_EXPRESS_LIMIT_MESSAGE } from "@/lib/demo-limit";
import { OPEN_PLAN_EVENT, isPlanLimitError, planLimitReason } from "@/lib/plan-limit";
import { UNPACK_PAID_EN, UNPACK_PAID_RU } from "@/lib/unpack";
import { nextTypingState } from "@/lib/typing-placeholder";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(() => cleanup());

const wrap = (ui: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{ui}</LangProvider>);

describe("отказ по подписке", () => {
  it("узнаёт серверные тексты и не путает с обычной ошибкой", () => {
    expect(planLimitReason(DEMO_LIMIT_MESSAGE)).toBe("demo");
    expect(planLimitReason(UNPACK_PAID_RU)).toBe("plan");
    expect(planLimitReason(UNPACK_PAID_EN)).toBe("plan");
    expect(planLimitReason("Охватные ролики доступны в подписке. Оформи подписку, чтобы собрать свой.")).toBe("plan");
    expect(planLimitReason("subscription_required")).toBe("plan");
    expect(planLimitReason(DEMO_HOOK_LIMIT_MESSAGE)).toBe("hook");
    expect(planLimitReason(FREE_EXPRESS_LIMIT_MESSAGE)).toBe("express");
    expect(planLimitReason(DEMO_YAPPING_LIMIT_MESSAGE)).toBe("yapping");
    expect(isPlanLimitError("Не удалось проверить подписку. Попробуй ещё раз.")).toBe(false);
    expect(isPlanLimitError("")).toBe(false);
  });

  it("карточка: слайдер подписок «Базовый» (1 690 ₽) и «Полный доступ» (4 990 ₽), все преимущества и кнопка к оплате", () => {
    const onOpenPlan = vi.fn();
    wrap(<PlanLimitCard reason="demo" onOpenPlan={onOpenPlan} />);
    expect(screen.getByTestId("plan-limit-lead").textContent).toContain("Бесплатные подложки закончились");
    expect(screen.getByTestId("plan-limit-card")).toHaveAttribute("data-active-plan", "basic");
    expect(screen.getByTestId("plan-limit-items-basic").querySelectorAll("li")).toHaveLength(5);
    expect(screen.getByTestId("plan-limit-items-full").querySelectorAll("li")).toHaveLength(6);
    expect(screen.getByTestId("plan-limit-slide-basic").textContent).toContain("1\u00a0690\u00a0₽");
    expect(screen.getByTestId("plan-limit-slide-basic").textContent).toContain("Яппинг с телесуфлёром");
    expect(screen.getByTestId("plan-limit-slide-full").textContent).toContain("4\u00a0990\u00a0₽");
    expect(screen.getByTestId("plan-limit-slide-full").textContent).toContain("Всё из подписки «Базовый»");
    expect(screen.getByTestId("plan-limit-slide-full").textContent).toContain("2\u00a0500 кредитов каждый месяц");
    expect(screen.getByTestId("plan-limit-slide-full").textContent).toMatch(/9\s980\s₽/);

    // Переключение кликом по вкладке на «Полный доступ»
    fireEvent.click(screen.getByTestId("plan-limit-tab-full"));
    expect(screen.getByTestId("plan-limit-card")).toHaveAttribute("data-active-plan", "full");
    expect(screen.getByTestId("plan-limit-pay").textContent).toContain("Полный доступ");

    // Переключение обратно свайпом вправо
    const slider = screen.getByTestId("plan-limit-slider");
    fireEvent.touchStart(slider, { touches: [{ clientX: 80, clientY: 120 }] });
    fireEvent.touchEnd(slider, { changedTouches: [{ clientX: 180, clientY: 125 }] });
    expect(screen.getByTestId("plan-limit-card")).toHaveAttribute("data-active-plan", "basic");

    // Переключение на «Полный доступ» свайпом влево
    fireEvent.touchStart(slider, { touches: [{ clientX: 220, clientY: 120 }] });
    fireEvent.touchEnd(slider, { changedTouches: [{ clientX: 110, clientY: 122 }] });
    expect(screen.getByTestId("plan-limit-card")).toHaveAttribute("data-active-plan", "full");

    fireEvent.click(screen.getByTestId("plan-limit-pay"));
    expect(onOpenPlan).toHaveBeenCalled();

    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/—/);
    expect(text).not.toMatch(/тариф|цех/i);
  });

  it("без колбэка кнопка шлёт событие для кабинета", () => {
    const seen = vi.fn();
    window.addEventListener(OPEN_PLAN_EVENT, seen);
    wrap(<PlanLimitCard />);
    fireEvent.click(screen.getByTestId("plan-limit-pay"));
    window.removeEventListener(OPEN_PLAN_EVENT, seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("PlanErrorNote: подписка - карточка, прочее - красная строка", () => {
    const { rerender } = wrap(<PlanErrorNote error={DEMO_LIMIT_MESSAGE} />);
    expect(screen.getByTestId("plan-limit")).toBeTruthy();
    rerender(
      <LangProvider initialLang="ru" initialSource="saved">
        <PlanErrorNote error="Что-то сломалось" />
      </LangProvider>,
    );
    expect(screen.queryByTestId("plan-limit")).toBeNull();
    expect(screen.getByRole("alert").textContent).toBe("Что-то сломалось");
  });
});

describe("печать примеров", () => {
  it("печатает, держит, стирает по буквам и идёт к следующей фразе по кругу", () => {
    const phrases = ["ab", "cd"];
    let s = { idx: 0, len: 0, phase: "type" as "type" | "hold" | "erase" | "gap" };
    const trace: string[] = [];
    for (let i = 0; i < 12; i++) {
      s = nextTypingState(s, phrases);
      trace.push(`${s.idx}:${s.phase}:${s.len}`);
    }
    expect(trace.slice(0, 6)).toEqual(["0:type:1", "0:hold:2", "0:erase:2", "0:erase:1", "0:gap:0", "1:type:0"]);
    expect(trace[10]).toBe("1:gap:0");
    expect(trace[11]).toBe("0:type:0");
  });

  it("в словаре ровно пять примеров", () => {
    expect(ru.assistantChat.start.examples).toHaveLength(5);
    expect(ru.assistantChat.start.examples.join(" ")).not.toMatch(/—/);
  });
});

void act;
