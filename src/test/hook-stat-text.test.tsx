import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HookStatText } from "@/components/cabinet/HookStatText";

describe("HookStatText", () => {
  it("shows a large digit and a regular unit, including words converted to digits", () => {
    render(<HookStatText text="Эта ошибка старит на семь лет" />);
    const stat = screen.getByTestId("hook-stat");
    expect(stat).toHaveAttribute("data-number", "7");
    expect(stat).toHaveAttribute("data-unit", "лет");
    expect(stat.querySelector("strong")?.textContent).toBe("7");
    expect(stat.textContent).toBe("7 лет");
    expect(screen.getByTestId("hook-stat-text").textContent).toBe("Эта ошибка старит на 7 лет");
  });
});
