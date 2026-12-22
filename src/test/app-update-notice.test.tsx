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

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); sessionStorage.clear(); });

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

  it("hides on «Позже» and rechecks when the tab gets focus", async () => {
    vi.useFakeTimers();
    const fetch = respond("new-2");
    vi.stubGlobal("fetch", fetch);
    ui(); await flush();
    fireEvent.click(screen.getByLabelText("Позже"));
    expect(screen.queryByTestId("app-update-notice")).toBeNull();
    const calls = fetch.mock.calls.length;
    await act(async () => { window.dispatchEvent(new Event("focus")); await vi.advanceTimersByTimeAsync(10); });
    expect(fetch.mock.calls.length).toBeGreaterThan(calls);
  });
});
