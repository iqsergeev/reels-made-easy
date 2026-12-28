import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeChatMenuPlacement } from "@/components/cabinet/ChatModelPicker";

const view = { top: 0, bottom: 720, left: 0, right: 1280 };

describe("chat model picker: меню не выходит за экран и прокручивается", () => {
  it("на стартовом экране кнопка посередине - открываем вверх, где больше места", () => {
    const p = computeChatMenuPlacement({ top: 380, bottom: 416, left: 300, right: 420 }, view, 360);
    expect(p.side).toBe("top");
    expect(p.maxHeight).toBe(380 - 8 - 16);
  });

  it("кнопка у верхнего края - открываем вниз и ограничиваем высоту местом до низа экрана", () => {
    const p = computeChatMenuPlacement({ top: 60, bottom: 96, left: 300, right: 420 }, view, 360);
    expect(p.side).toBe("bottom");
    expect(p.maxHeight).toBe(720 - 96 - 8 - 16);
    expect(96 + 8 + p.maxHeight).toBeLessThanOrEqual(view.bottom - 16);
  });

  it("активный чат: кнопка внизу - открываем вверх, низ меню не ниже кнопки", () => {
    const p = computeChatMenuPlacement({ top: 640, bottom: 676, left: 40, right: 90 }, view, 360);
    expect(p.side).toBe("top");
    expect(640 - 8 - p.maxHeight).toBeGreaterThanOrEqual(16);
  });

  it("короткий экран: высота не больше доступного места", () => {
    const short = { top: 0, bottom: 400, left: 0, right: 360 };
    const p = computeChatMenuPlacement({ top: 300, bottom: 336, left: 20, right: 60 }, short, 336);
    expect(p.side).toBe("top");
    expect(p.maxHeight).toBe(300 - 8 - 16);
  });

  it("у правого края выравниваем по правому краю кнопки", () => {
    const p = computeChatMenuPlacement({ top: 640, bottom: 676, left: 1100, right: 1240 }, view, 360);
    expect(p.align).toBe("end");
    const q = computeChatMenuPlacement({ top: 640, bottom: 676, left: 40, right: 180 }, view, 360);
    expect(q.align).toBe("start");
  });

  it("учитывает сдвиг видимого окна (клавиатура на мобилке)", () => {
    const shifted = { top: 100, bottom: 500, left: 0, right: 390 };
    const p = computeChatMenuPlacement({ top: 150, bottom: 186, left: 20, right: 60 }, shifted, 360);
    expect(p.side).toBe("bottom");
    expect(p.maxHeight).toBe(500 - 186 - 8 - 16);
  });

  it("поповер в портале, с вертикальной прокруткой и пересчётом при resize/scroll", () => {
    const src = readFileSync(join(__dirname, "..", "components", "cabinet", "ChatModelPicker.tsx"), "utf8");
    expect(src).toContain("overflow-y-auto");
    expect(src).toContain("overscroll-contain");
    expect(src).toContain('overflowY: "auto"');
    expect(src).toContain('overscrollBehavior: "contain"');
    expect(src).toContain('WebkitOverflowScrolling: "touch"');
    expect(src).toContain("maxHeight: placement.maxHeight");
    expect(src).toContain("avoidCollisions={false}");
    expect(src).toContain('window.addEventListener("resize", updatePlacement)');
    expect(src).toContain('window.addEventListener("scroll", updatePlacement, true)');
    const popover = readFileSync(join(__dirname, "..", "components", "ui", "popover.tsx"), "utf8");
    expect(popover).toContain("<PopoverPrimitive.Portal>");
  });
});
