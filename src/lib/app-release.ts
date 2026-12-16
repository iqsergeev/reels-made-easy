import { CURRENT_VERSION } from "@/lib/changelog";

/** A value from this bundle, never overwritten by the network or stored data. */
export const COMPILED_APP_VERSION = CURRENT_VERSION.version;
export const APP_RELEASE_PATH = "/api/public/app-release";
export const APP_RELEASE_SCHEMA = 1;
export const RELEASE_POLL_MS = 60_000;
export const RELEASE_MAX_RETRY_MS = 300_000;
export const RELEASE_TIMEOUT_MS = 8_000;

// xReels release numbers currently omit SemVer's patch (e.g. 1.494 means 1.494.0).
// Compare bounded non-negative numeric parts, not floats or lexical order.
function releaseParts(value: unknown): number[] | null {
  if (typeof value !== "string" || /^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){1,2}$/.exec(value)?.[0] !== value) return null;
  return value.split(".").map(Number);
}

export function isNewerAppRelease(installed: string, deployed: string): boolean {
  const a = releaseParts(installed);
  const b = releaseParts(deployed);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) {
    const diff = (b[i] ?? 0) - (a[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export function parseAppRelease(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  return Object.keys(payload).length === 2 &&
    Object.hasOwn(payload, "schema") && payload["schema"] === APP_RELEASE_SCHEMA &&
    Object.hasOwn(payload, "version") && typeof payload["version"] === "string" && releaseParts(payload["version"])
    ? payload["version"] : null;
}

export function appReleaseRetryDelay(failures: number): number {
  return failures < 1 ? RELEASE_POLL_MS : Math.min(RELEASE_MAX_RETRY_MS, 30_000 * (2 ** Math.min(failures - 1, 4)));
}

/** Only this origin's real endpoint can trigger a notice; no cookies, redirects or cache. */
export async function fetchAppRelease(origin: string, signal: AbortSignal): Promise<string | null> {
  const url = new URL(APP_RELEASE_PATH, origin).href;
  try {
    const response = await fetch(url, {
      cache: "no-store",
      credentials: "omit",
      mode: "same-origin",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: { Accept: "application/json" },
      signal,
    });
    if (!response.ok || response.url !== url || response.redirected) return null;
    if (response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return null;
    return parseAppRelease(await response.json());
  } catch {
    return null;
  }
}

export function deployedAppReleaseResponse(): Response {
  return Response.json({ schema: APP_RELEASE_SCHEMA, version: COMPILED_APP_VERSION }, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "CDN-Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
