import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CabinetSidebar, SIDEBAR_KEY } from "@/components/cabinet/CabinetSidebar";

afterEach(() => {
  cleanup();
  localStorage.removeItem(SIDEBAR_KEY);
});

function fixedButton(root: HTMLElement) {
  const button = within(root).getByRole("button", { name: "Новый чат" });
  expect(button.nextElementSibling).toBe(root.querySelector("[data-nav-scroll]"));
  expect(button).toHaveClass("shrink-0");
  expect(button.querySelector("svg")).not.toBeNull();
  return button;
}

describe("«Новый чат» над списком, а не внутри прокрутки", () => {
  it("доступен отдельной строкой и значком в свёрнутом меню без дублей", () => {
    const start = vi.fn();
    render(<CabinetSidebar items={[]} onNewChat={start} />);
    const root = screen.getByTestId("cabinet-sidebar");
    const button = fixedButton(root);
    fireEvent.click(button);
    expect(start).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("sidebar-toggle"));
    expect(fixedButton(root)).toHaveAttribute("title", "Новый чат");
    fireEvent.click(button);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it("на телефоне закрывает шторку и возвращает фокус на кнопку меню", () => {
    const start = vi.fn();
    render(<CabinetSidebar items={[]} onNewChat={start} />);
    const opener = screen.getByTestId("drawer-open");
    fireEvent.click(opener);
    fireEvent.click(fixedButton(screen.getByTestId("cabinet-drawer")));
    expect(start).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("cabinet-drawer")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("без обработчика, например во время знакомства, не показывает кнопку", () => {
    render(<CabinetSidebar items={[]} />);
    fireEvent.click(screen.getByTestId("drawer-open"));
    expect(screen.queryByTestId("sidebar-new-chat")).toBeNull();
  });
});
