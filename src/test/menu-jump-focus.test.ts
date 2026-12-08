import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachKeepScrollOnPointerFocus } from "@/components/cabinet/CabinetSidebar";

function makeBox() {
  const el = document.createElement("div");
  const btn = document.createElement("button");
  el.appendChild(btn);
  document.body.appendChild(el);
  return { el, btn };
}

const frames = (n = 3) =>
  new Promise<void>((r) => {
    const step = (k: number) => (k <= 0 ? r() : requestAnimationFrame(() => step(k - 1)));
    step(n);
  });

describe("меню не прокручивается от перехода в другой раздел", () => {
  let detach: (() => void) | null = null;
  afterEach(() => {
    detach?.();
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("возвращает прокрутку списка, если фокус после нажатия её сдвинул", async () => {
    const { el, btn } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    el.scrollTop = 0;
    el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    btn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    el.scrollTop = 25; // так делает браузер: показывает сфокусированный пункт
    el.dispatchEvent(new Event("scroll"));
    expect(el.scrollTop).toBe(0);
  });

  it("возвращает прокрутку, если её позже вернул роутер (восстановление прокрутки)", async () => {
    const { el } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    el.scrollTop = 185;
    el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    // роутер после смены ?section= ставит списку меню старую прокрутку этого адреса
    await new Promise((r) => setTimeout(r, 60));
    el.scrollTop = 17;
    el.dispatchEvent(new Event("scroll"));
    expect(el.scrollTop).toBe(185);
    await frames(4);
    expect(el.scrollTop).toBe(185);
  });

  it("после окончания удержания прокрутку не трогает", async () => {
    const { el } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    el.scrollTop = 0;
    el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 700));
    el.scrollTop = 40;
    el.dispatchEvent(new Event("scroll"));
    expect(el.scrollTop).toBe(40);
  });

  it("не трогает прокрутку без нажатия (клавиатура, колесо)", async () => {
    const { el } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    el.scrollTop = 25;
    el.dispatchEvent(new Event("scroll"));
    expect(el.scrollTop).toBe(25);
  });

  it("колесо мыши после нажатия снимает удержание", async () => {
    const { el } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    el.scrollTop = 0;
    el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    el.dispatchEvent(new Event("wheel"));
    el.scrollTop = 25;
    el.dispatchEvent(new Event("scroll"));
    expect(el.scrollTop).toBe(25);
  });

  it("после Tab не возвращает прокрутку", async () => {
    const { el } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    el.scrollTop = 25;
    el.dispatchEvent(new Event("scroll"));
    expect(el.scrollTop).toBe(25);
  });
});

describe("логотип в телефонной шторке на месте логотипа шапки", () => {
  const src = readFileSync("src/components/cabinet/CabinetSidebar.tsx", "utf8");
  it("верх шторки - строка h-14 с границей, без лишнего верхнего отступа 0.75rem", () => {
    expect(src).toContain("-mx-3 mb-4 flex h-14 shrink-0 items-center justify-between border-b border-border pl-[56px] pr-2");
    expect(src).toContain("pt-[env(safe-area-inset-top)] shadow-2xl");
    expect(src).not.toContain("pt-[calc(0.75rem+env(safe-area-inset-top))]");
  });
});
