import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { useState } from "react";
import { Wand2, Library } from "lucide-react";
import { KeepMounted } from "@/components/cabinet/KeepMounted";
import { CabinetSidebar, type SidebarItem } from "@/components/cabinet/CabinetSidebar";
import { useHeldFlag } from "@/lib/use-held-flag";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Counter() {
  const [n, setN] = useState(0);
  return (
    <button type="button" data-testid="counter" onClick={() => setN((v) => v + 1)}>
      {n}
    </button>
  );
}

describe("KeepMounted: «Цех» не теряет состояние при переходах", () => {
  it("не монтирует экран, пока его ни разу не открывали", () => {
    render(
      <KeepMounted on={false} testId="keep">
        <Counter />
      </KeepMounted>,
    );
    expect(screen.queryByTestId("keep")).toBeNull();
  });

  it("после первого показа прячет экран, но не размонтирует: состояние на месте после возврата", () => {
    const view = (on: boolean) => (
      <KeepMounted on={on} testId="keep">
        <Counter />
      </KeepMounted>
    );
    const { rerender } = render(view(true));
    fireEvent.click(screen.getByTestId("counter"));
    fireEvent.click(screen.getByTestId("counter"));
    expect(screen.getByTestId("counter").textContent).toBe("2");
    rerender(view(false));
    const wrap = screen.getByTestId("keep");
    expect(wrap.hasAttribute("hidden")).toBe(true);
    rerender(view(true));
    expect(screen.getByTestId("keep").hasAttribute("hidden")).toBe(false);
    expect(screen.getByTestId("counter").textContent).toBe("2");
  });

  it("allowed=false (кабинет закрыт или выход) снимает экран", () => {
    const view = (on: boolean, allowed: boolean) => (
      <KeepMounted on={on} allowed={allowed} testId="keep">
        <Counter />
      </KeepMounted>
    );
    const { rerender } = render(view(true, true));
    rerender(view(false, true));
    expect(screen.getByTestId("keep")).toBeTruthy();
    rerender(view(false, false));
    expect(screen.queryByTestId("keep")).toBeNull();
  });
});

describe("useHeldFlag: спиннер не мигает между соседними загрузками", () => {
  it("включается сразу, гаснет только после паузы", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useHeldFlag(v, 600), { initialProps: { v: true } });
    expect(result.current).toBe(true);
    rerender({ v: false });
    expect(result.current).toBe(true);
    act(() => void vi.advanceTimersByTime(300));
    // следующая загрузка стартовала до паузы - флаг не гас
    rerender({ v: true });
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current).toBe(true);
    rerender({ v: false });
    act(() => void vi.advanceTimersByTime(700));
    expect(result.current).toBe(false);
  });
});

describe("спиннер у пункта «Цех»", () => {
  const items = (busy: boolean, badge?: number): SidebarItem[] => [
    { id: "studio", label: "Цех", icon: Wand2, active: false, onSelect: vi.fn(), busy, badge, group: "Производство" },
    { id: "library", label: "Библиотека", icon: Library, active: false, onSelect: vi.fn(), group: "Производство" },
  ];
  const mount = (busy: boolean, badge?: number) =>
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items(busy, badge)} />
      </LangProvider>,
    );

  it("виден у «Цеха» (и только у него), пока идёт загрузка, и пропадает по завершении", () => {
    const { rerender } = mount(true);
    const spin = screen.getAllByTestId("nav-busy-studio");
    expect(spin.length).toBeGreaterThan(0);
    expect(spin[0]!.getAttribute("aria-label")).toBe("Ролики загружаются или собираются");
    expect(screen.queryByTestId("nav-busy-library")).toBeNull();
    // не в потоке строки: сдвигать подпись и счётчик он не может
    expect(spin[0]!.getAttribute("class")).toContain("absolute");
    expect(screen.getByTestId("drawer-busy")).toBeTruthy();
    rerender(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items(false)} />
      </LangProvider>,
    );
    expect(screen.queryByTestId("nav-busy-studio")).toBeNull();
    expect(screen.queryByTestId("drawer-busy")).toBeNull();
  });

  it("со счётчиком партий спиннер встаёт левее счётчика", () => {
    mount(true, 2);
    expect(screen.getAllByTestId("nav-busy-studio")[0]!.getAttribute("class")).toContain("right-9");
  });
});
