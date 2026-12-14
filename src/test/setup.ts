import "@testing-library/jest-dom/vitest";
import { clearGeneratedCache } from "@/lib/generated-cache";
import { clearCapturedPosters } from "@/lib/use-reel-poster";

// Список генераций «Моего контента» кэшируется в памяти вкладки: между тестами его сбрасываем.
afterEach(() => {
  clearGeneratedCache();
  clearCapturedPosters();
});

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// jsdom не умеет грузить медиа: load() только шумит «Not implemented».
Object.defineProperty(HTMLMediaElement.prototype, "load", { writable: true, configurable: true, value: () => {} });

// Тесты никогда не ходят к настоящему провайдеру ИИ: ключи из окружения машины обнуляем (провайдер - моки в тестах).
process.env["OKI_XAI_API_KEY"] = "";
process.env["OKI_XAI_PROXY"] = "";
delete process.env["AI_PROVIDER"];
