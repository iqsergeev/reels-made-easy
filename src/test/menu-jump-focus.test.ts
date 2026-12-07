import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { attachKeepScrollOnPointerFocus } from "@/components/cabinet/CabinetSidebar";

function makeBox() {
  const el = document.createElement("div");
  const btn = document.createElement("button");
  el.appendChild(btn);
  document.body.appendChild(el);
  return { el, btn };
}

const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));

describe("меню не прокручивается от фокуса после нажатия", () => {
  let detach: (() => void) | null = null;
  afterEach(() => {
    detach?.();
    document.body.innerHTML = "";
  });

  it("возвращает прокрутку списка, если фокус после нажатия её сдвинул", async () => {
    const { el, btn } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    el.scrollTop = 0;
    el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    btn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    el.scrollTop = 25; // так делает браузер: показывает сфокусированный пункт
    await frames();
    expect(el.scrollTop).toBe(0);
  });

  it("не трогает прокрутку без нажатия (клавиатура, колесо)", async () => {
    const { el, btn } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    btn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    el.scrollTop = 25;
    await frames();
    expect(el.scrollTop).toBe(25);
  });

  it("после Tab не возвращает прокрутку", async () => {
    const { el, btn } = makeBox();
    detach = attachKeepScrollOnPointerFocus(el);
    el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    btn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    el.scrollTop = 25;
    await frames();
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
