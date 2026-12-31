import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function withGeoCountryHeader(request: Request): Request {
  const cfCountry = (request as Request & { cf?: { country?: string } }).cf?.country;
  if (!cfCountry || request.headers.get("cf-ipcountry")) return request;
  const headers = new Headers(request.headers);
  headers.set("cf-ipcountry", cfCountry);
  return new Request(request, { headers });
}

/**
 * Постоянные SEO-редиректы (301/308): www.xreels.one на xreels.one и адрес без завершающего слэша.
 * Раньше слэш отдавал временный 307, а www отвечал 200 с canonical.
 */
export function seoRedirect(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  const host = (
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    url.hostname
  )
    .split(",")[0]!
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
  let changed = false;
  if (host === "www.xreels.one") {
    url.protocol = "https:";
    url.host = "xreels.one";
    url.port = "";
    changed = true;
  }
  const p = url.pathname;
  if (
    p.length > 1 &&
    p.endsWith("/") &&
    !p.startsWith("/api/") &&
    !p.startsWith("/.well-known/") &&
    !p.startsWith("/lovable/")
  ) {
    url.pathname = p.replace(/\/+$/, "") || "/";
    changed = true;
  }
  if (p === "/en" || p === "/en/") {
    url.pathname = "/en/guides";
    changed = true;
  }
  if (p === "/for-agents" || p === "/en/for-agents") {
    url.pathname = p.startsWith("/en") ? "/en/ai" : "/ai";
    changed = true;
  }
  if (!changed) return null;
  if (url.hostname === "xreels.one" || url.hostname === "www.xreels.one") {
    url.protocol = "https:";
    url.host = "xreels.one";
    url.port = "";
  }
  return new Response(null, {
    status: 301,
    headers: { location: url.toString(), "cache-control": "public, max-age=3600" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const redirect = seoRedirect(request);
    if (redirect) return redirect;
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(withGeoCountryHeader(request), env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
