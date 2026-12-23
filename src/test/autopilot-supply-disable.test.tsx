import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { evaluateAutopilotSupply } from "@/lib/autopilot-supply";
import { AutopilotSupplyBanner } from "@/components/cabinet/AutopilotSupplyBanner";
import { LangProvider } from "@/lib/i18n";
import { notifyBackingsChanged, onBackingsChanged } from "@/lib/backings-events";
import { overlayBackingPath, overlaysMissingFromBackings } from "@/lib/overlay-autopilot-sync.server";

afterEach(cleanup);

const wrap = (ui: React.ReactNode) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      {ui}
    </LangProvider>,
  );

describe("Плашка подложек: «Выключить автопилот»", () => {
  it("показывает две кнопки и выключает автопилот с загрузкой", async () => {
    const supply = evaluateAutopilotSupply({ enabled: true, backingsCount: 2 });
    let resolve: () => void = () => undefined;
    const onDisable = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    wrap(<AutopilotSupplyBanner supply={supply} onAddBackings={() => undefined} onDisableAutopilot={onDisable} />);
    expect(screen.getByTestId("autopilot-supply-add-backings").textContent).toContain("Добавить подложки");
    const btn = screen.getByTestId("autopilot-supply-disable");
    expect(btn.textContent).toContain("Выключить автопилот");
    fireEvent.click(btn);
    expect(onDisable).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("autopilot-supply-disable").getAttribute("aria-busy")).toBe("true");
    await act(async () => resolve());
    expect(screen.getByTestId("autopilot-supply-disable").getAttribute("aria-busy")).toBe("false");
  });

  it("плашка уходит, когда подложек 3 и больше или автопилот выключен", () => {
    expect(evaluateAutopilotSupply({ enabled: true, backingsCount: 2 }).warning).toBe(true);
    expect(evaluateAutopilotSupply({ enabled: true, backingsCount: 5 }).warning).toBe(false);
    expect(evaluateAutopilotSupply({ enabled: false, backingsCount: 2 }).warning).toBe(false);
  });
});

describe("Подложки из раздела «Подложки» идут в запас автопилота", () => {
  const uid = "b4dece3e-7432-424a-bef9-55b0954cdf9e";
  it("копирует только ещё не скопированные видео", () => {
    const rows = [
      { id: "a", file_path: uid + "/a.mov", file_name: "a.mov", file_size: 10, content_type: "video/quicktime" },
      { id: "b", file_path: uid + "/b.mov", file_name: "b.mov", file_size: 10, content_type: "video/mp4" },
      { id: "c", file_path: uid + "/c.jpg", file_name: "c.jpg", file_size: 10, content_type: "image/jpeg" },
    ];
    const have = new Set([overlayBackingPath(uid, "a", "a.mov")]);
    expect(overlaysMissingFromBackings(uid, rows, have).map((r) => r.id)).toEqual(["b"]);
    expect(overlayBackingPath(uid, "b", "b.mov").startsWith(uid + "/overlays/")).toBe(true);
  });

  it("событие загрузки доходит до кабинета", () => {
    const seen: number[] = [];
    const off = onBackingsChanged((n) => seen.push(n));
    notifyBackingsChanged(2);
    off();
    notifyBackingsChanged(1);
    expect(seen).toEqual([2]);
  });
});
