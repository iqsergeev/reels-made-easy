import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

/** Путь текущего запроса: на сервере из Request, в браузере из адреса страницы. */
export const resolveRequestPathname = createIsomorphicFn()
  .server((): string => {
    try {
      const request = getRequest();
      return new URL(request.url).pathname;
    } catch {
      return "/";
    }
  })
  .client((): string => (typeof window !== "undefined" ? window.location.pathname : "/"));
