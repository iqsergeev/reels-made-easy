import { describe, expect, it, vi } from "vitest";
import { CHUNK_RELOAD_KEY, isChunkLoadError, reloadOnceOnChunkError } from "@/lib/chunk-reload";

function env(now: number, store: Record<string, string> = {}) {
  const reload = vi.fn();
  return {
    reload,
    store,
    env: { storage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) }, now, reload },
  };
}

describe("перезагрузка при пропавшем чанке после выкатки (1.486)", () => {
  it("узнаёт ошибки загрузки чанков в Chromium, Safari и Firefox", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://xreels.fun/assets/AccountAnalysis-abc.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new TypeError("error loading dynamically imported module: https://xreels.fun/assets/x.js"))).toBe(true);
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/x.css"))).toBe(true);
    expect(isChunkLoadError(new TypeError("'text/html' is not a valid JavaScript MIME type."))).toBe(true);
  });
  it("обычные ошибки кода не трогает", () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
  it("перезагружает один раз и ставит метку", () => {
    const a = env(1_000_000);
    expect(reloadOnceOnChunkError(new TypeError("Importing a module script failed."), a.env)).toBe(true);
    expect(a.reload).toHaveBeenCalledTimes(1);
    expect(a.store[CHUNK_RELOAD_KEY]).toBe("1000000");
  });
  it("защита от цикла: второй раз в течение минуты не перезагружает", () => {
    const a = env(1_030_000, { [CHUNK_RELOAD_KEY]: "1000000" });
    expect(reloadOnceOnChunkError(new TypeError("Importing a module script failed."), a.env)).toBe(false);
    expect(a.reload).not.toHaveBeenCalled();
  });
  it("после минуты снова можно (следующая выкатка)", () => {
    const a = env(1_100_000, { [CHUNK_RELOAD_KEY]: "1000000" });
    expect(reloadOnceOnChunkError(new TypeError("Importing a module script failed."), a.env)).toBe(true);
  });
  it("без sessionStorage и для обычных ошибок не перезагружает", () => {
    const reload = vi.fn();
    expect(reloadOnceOnChunkError(new TypeError("Importing a module script failed."), { storage: null, now: 1, reload })).toBe(false);
    const a = env(1);
    expect(reloadOnceOnChunkError(new Error("boom"), a.env)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
