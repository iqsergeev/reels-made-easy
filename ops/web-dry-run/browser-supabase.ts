const URL_VAR = "VITE_SUPABASE_URL";
const KEY_VAR = "VITE_SUPABASE_PUBLISHABLE_KEY";

function publicHttpsUrl(raw: string | undefined): boolean {
  if (!raw || !/^https:\/\//i.test(raw) || /[\s\\]/.test(raw)) return false;
  try {
    const url = new URL(raw);
    return Boolean(url.hostname && !url.username && !url.password && !url.hash && !url.search);
  } catch {
    return false;
  }
}

function publicKey(raw: string | undefined): boolean {
  if (!raw || raw.length > 4096) return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(raw)) return true;
  const parts = raw.split(".");
  if (parts.length !== 3 || !parts.every((p) => /^[A-Za-z0-9_-]+$/.test(p))) return false;
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8"));
    return Boolean(
      payload && typeof payload === "object" && "role" in payload && payload.role === "anon",
    );
  } catch {
    return false;
  }
}

/** The browser receives VITE_ values at build time. Runtime server credentials cannot replace them. */
export function requireBrowserSupabaseConfig(env: Record<string, string | undefined>): void {
  const missing = [
    ...(!publicHttpsUrl(env[URL_VAR]) ? [URL_VAR] : []),
    ...(!publicKey(env[KEY_VAR]) ? [KEY_VAR] : []),
  ];
  if (missing.length) {
    // Never print the supplied values. A wrong key could be privileged.
    throw new Error(
      "xReels web build requires a public HTTPS endpoint and a publishable/anon key: " +
        missing.join(", "),
    );
  }
}
