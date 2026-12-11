import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commitZernioOrigin,
  isSettingsReturnEntry,
  rememberZernioOrigin,
  zernioBackAction,
  zernioBackMark,
} from "./zernio-back";

function goTo(url: string) {
  window.history.pushState({}, "", url);
}

describe("zernio back", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/cabinet?section=chat");
  });

  it("из чата: метка есть, «назад» идёт через историю", () => {
    rememberZernioOrigin();
    goTo("/cabinet?section=zernio");
    commitZernioOrigin();
    const mark = zernioBackMark();
    expect(mark?.from).toBe("/cabinet?section=chat");
    expect(zernioBackAction(mark, 3)).toBe("history");
  });

  it("прямая ссылка: метки нет, «назад» открывает «Модули»", () => {
    window.history.replaceState({}, "", "/cabinet?section=zernio");
    expect(zernioBackMark()).toBeNull();
    expect(zernioBackAction(null, 3)).toBe("settings");
  });

  it("из «Моего аккаунта»: служебная запись перед zernio", () => {
    window.history.replaceState({}, "", "/cabinet?section=studio");
    rememberZernioOrigin(window.history, true);
    expect(isSettingsReturnEntry()).toBe(true);
    goTo("/cabinet?section=zernio");
    commitZernioOrigin();
    expect(zernioBackMark()?.settings).toBe(true);
    window.history.back();
  });

  it("метка переживает возврат из входа в соцсеть через sessionStorage", () => {
    rememberZernioOrigin();
    goTo("/cabinet?section=zernio");
    commitZernioOrigin();
    window.history.replaceState({}, "", "/cabinet?section=zernio");
    const spy = vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type: "reload" }] as never);
    expect(zernioBackMark()?.from).toBe("/cabinet?section=chat");
    spy.mockReturnValue([{ type: "navigate" }] as never);
    // Прямой переход по адресу: старая копия не считается.
    expect(zernioBackMark()).toBeNull();
    spy.mockRestore();
  });
});
