import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeChatMenuPlacement,
  computeChatMenuWidth,
  MENU_EDGE_PAD,
} from "@/components/cabinet/ChatModelPicker";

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

  it("у правого края сдвигаем меню влево, чтобы оно не вышло за правый край", () => {
    const w = computeChatMenuWidth(view);
    const rect = { top: 640, bottom: 676, left: 1100, right: 1240 };
    const p = computeChatMenuPlacement(rect, view, w);
    expect(p.align).toBe("start");
    expect(p.alignOffset).toBeLessThan(0);
    expect(rect.left + p.alignOffset + w).toBeLessThanOrEqual(view.right - MENU_EDGE_PAD);
    const left = { top: 640, bottom: 676, left: 40, right: 180 };
    const q = computeChatMenuPlacement(left, view, w);
    expect(q.align).toBe("start");
    expect(q.alignOffset).toBe(0);
  });

  describe.each([375, 390])("мобильный экран %ipx, кнопка на left: 68px", (vw) => {
    const mobile = { top: 0, bottom: 720, left: 0, right: vw };

    function box(
      triggerLeft: number,
      v: { top: number; bottom: number; left: number; right: number },
    ) {
      const width = computeChatMenuWidth(v);
      const rect = { top: 300, bottom: 336, left: triggerLeft, right: triggerLeft + 44 };
      const p = computeChatMenuPlacement(rect, v, width);
      const left = rect.left + p.alignOffset;
      return { left, right: left + width, width, p };
    }

    it("меню целиком внутри [12, vw - 12]", () => {
      const b = box(68, mobile);
      expect(b.width).toBeLessThanOrEqual(vw - 24);
      expect(b.left).toBeGreaterThanOrEqual(12);
      expect(b.right).toBeLessThanOrEqual(vw - 12);
      // Без сдвига меню шириной ~340px от left 68px вылезло бы за правый край.
      expect(68 + 340).toBeGreaterThan(vw);
      expect(b.p.alignOffset).toBeLessThan(0);
    });

    it("кнопка у самого левого края - меню не уходит левее 12px", () => {
      const b = box(4, mobile);
      expect(b.left).toBeGreaterThanOrEqual(12);
      expect(b.right).toBeLessThanOrEqual(vw - 12);
    });

    it("кнопка у правого края - меню не выходит за правый край", () => {
      const b = box(vw - 50, mobile);
      expect(b.left).toBeGreaterThanOrEqual(12);
      expect(b.right).toBeLessThanOrEqual(vw - 12);
    });

    it("вертикальный выбор стороны сохраняется", () => {
      const width = computeChatMenuWidth(mobile);
      expect(
        computeChatMenuPlacement({ top: 300, bottom: 336, left: 68, right: 112 }, mobile, width)
          .side,
      ).toBe("bottom");
      expect(
        computeChatMenuPlacement({ top: 60, bottom: 96, left: 68, right: 112 }, mobile, width).side,
      ).toBe("bottom");
    });
  });

  it("на десктопе, если меню помещается от левого края кнопки, сдвига нет", () => {
    const w = computeChatMenuWidth(view);
    expect(w).toBe(352);
    const p = computeChatMenuPlacement({ top: 380, bottom: 416, left: 300, right: 420 }, view, w);
    expect(p.alignOffset).toBe(0);
  });

  it("учитывает горизонтальный сдвиг видимого окна (visualViewport.offsetLeft)", () => {
    const shifted = { top: 0, bottom: 700, left: 40, right: 430 };
    const width = computeChatMenuWidth(shifted);
    const rect = { top: 300, bottom: 336, left: 108, right: 152 };
    const p = computeChatMenuPlacement(rect, shifted, width);
    const left = rect.left + p.alignOffset;
    expect(left).toBeGreaterThanOrEqual(shifted.left + 12);
    expect(left + width).toBeLessThanOrEqual(shifted.right - 12);
  });

  it("учитывает сдвиг видимого окна (клавиатура на мобилке)", () => {
    const shifted = { top: 100, bottom: 500, left: 0, right: 390 };
    const p = computeChatMenuPlacement(
      { top: 150, bottom: 186, left: 20, right: 60 },
      shifted,
      360,
    );
    expect(p.side).toBe("bottom");
    expect(p.maxHeight).toBe(500 - 186 - 8 - 16);
  });

  it("поповер в портале, с вертикальной прокруткой и пересчётом при resize/scroll", () => {
    const src = readFileSync(
      join(__dirname, "..", "components", "cabinet", "ChatModelPicker.tsx"),
      "utf8",
    );
    expect(src).toContain("overflow-y-auto");
    expect(src).toContain("overscroll-contain");
    expect(src).toContain('overflowY: "auto"');
    expect(src).toContain('overscrollBehavior: "contain"');
    expect(src).toContain('WebkitOverflowScrolling: "touch"');
    expect(src).toContain("maxHeight: placement.maxHeight");
    expect(src).toContain("avoidCollisions={false}");
    expect(src).toContain("alignOffset={placement.alignOffset}");
    expect(src).toContain("w-[min(22rem,calc(100vw-24px))]");
    expect(src).toContain('window.addEventListener("resize", updatePlacement)');
    expect(src).toContain('window.addEventListener("scroll", updatePlacement, true)');
    const popover = readFileSync(join(__dirname, "..", "components", "ui", "popover.tsx"), "utf8");
    expect(popover).toContain("<PopoverPrimitive.Portal>");
  });
});
