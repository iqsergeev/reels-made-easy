import { createServerOnlyFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

/**
 * Не даём Cloudflare оборвать работу, если браузер ушёл (перезагрузка страницы посреди ответа):
 * передаём промис в waitUntil запроса. Ответ клиенту отдаём как обычно.
 */
export const keepAlive = createServerOnlyFn(<T>(work: Promise<T>): Promise<T> => {
  try {
    const req = getRequest() as (Request & { waitUntil?: (p: Promise<unknown>) => void }) | undefined;
    req?.waitUntil?.(work.catch(() => undefined));
  } catch {
    // Вне запроса (тесты) - просто ждём.
  }
  return work;
});
