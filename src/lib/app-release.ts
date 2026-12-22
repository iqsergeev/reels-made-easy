import { CURRENT_VERSION } from "@/lib/changelog";

/** A value from this bundle, never overwritten by the network or stored data. */
export const COMPILED_APP_VERSION = CURRENT_VERSION.version;
export const APP_RELEASE_PATH = "/api/public/app-release";
export const APP_RELEASE_SCHEMA = 2;
/** Unique per build (vite define); tests and dev fall back to "dev". */
export const COMPILED_BUILD_ID: string = typeof __XREELS_BUILD_ID__ === "string" ? __XREELS_BUILD_ID__ : "dev";
export type AppRelease = { version: string; buildId: string };
const BUILD_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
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

export function parseAppRelease(value: unknown): AppRelease | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  const { schema, version, buildId } = payload;
  return Object.keys(payload).length === 3 && schema === APP_RELEASE_SCHEMA &&
    typeof version === "string" && releaseParts(version) &&
    typeof buildId === "string" && BUILD_ID_RE.test(buildId)
    ? { version, buildId } : null;
}

/** A different deployed build (not an older release) means the open tab is stale. */
export function isNewDeployedBuild(installed: AppRelease, deployed: AppRelease | null): boolean {
  if (!deployed || installed.buildId === "dev") return false;
  if (deployed.buildId === installed.buildId) return false;
  return !isNewerAppRelease(deployed.version, installed.version);
}

export const INSTALLED_RELEASE: AppRelease = { version: COMPILED_APP_VERSION, buildId: COMPILED_BUILD_ID };

export function appReleaseRetryDelay(failures: number): number {
  return failures < 1 ? RELEASE_POLL_MS : Math.min(RELEASE_MAX_RETRY_MS, 30_000 * (2 ** Math.min(failures - 1, 4)));
}

/** Only this origin's real endpoint can trigger a notice; no cookies, redirects or cache. */
export async function fetchAppRelease(origin: string, signal: AbortSignal): Promise<AppRelease | null> {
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
  return Response.json({ schema: APP_RELEASE_SCHEMA, version: COMPILED_APP_VERSION, buildId: COMPILED_BUILD_ID }, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      Pragma: "no-cache",
      "CDN-Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
