// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({ useLang: () => ({ lang: "ru" }) }));
vi.mock("@/lib/app-release", async (orig) => {
  const real = await orig<typeof import("@/lib/app-release")>();
  return { ...real, INSTALLED_RELEASE: { version: "1.591", buildId: "old-1" } };
});
import { AppUpdateNotice, AppUpdateProvider } from "@/components/AppUpdateNotice";

const respond = (buildId: string) => vi.fn(async (u: string) => ({
  ok: true, url: u, redirected: false, headers: new Headers({ "content-type": "application/json" }),
  json: async () => ({ schema: 2, version: "1.591", buildId }),
}));
const ui = () => render(<AppUpdateProvider><AppUpdateNotice /></AppUpdateProvider>);
const flush = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(2_000); }); };

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("AppUpdateNotice", () => {
  it("stays hidden while the server runs the same build", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", respond("old-1"));
    ui(); await flush();
    expect(screen.queryByTestId("app-update-notice")).toBeNull();
  });

  it("shows the monochrome banner for a new build and reloads on «Обновить»", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", respond("new-2"));
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, origin: window.location.origin, reload });
    ui(); await flush();
    expect(screen.getByTestId("app-update-notice").textContent).toContain("Вышла новая версия xReels");
    await act(async () => { fireEvent.click(screen.getByTestId("app-update-apply")); await vi.advanceTimersByTimeAsync(10); });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("offers a single action: «Обновить», no close cross", async () => {
    vi.useFakeTimers();
    const fetch = respond("new-2");
    vi.stubGlobal("fetch", fetch);
    const view = ui(); await flush();
    const banner = screen.getByTestId("app-update-notice");
    const buttons = banner.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent).toBe("Обновить");
    expect(screen.queryByLabelText("Позже")).toBeNull();
    expect(banner.querySelector("svg")).toBeNull();
    expect(view.container.querySelectorAll("button")).toHaveLength(1);
    const calls = fetch.mock.calls.length;
    await act(async () => { window.dispatchEvent(new Event("focus")); await vi.advanceTimersByTimeAsync(10); });
    expect(fetch.mock.calls.length).toBeGreaterThan(calls);
  });
});
