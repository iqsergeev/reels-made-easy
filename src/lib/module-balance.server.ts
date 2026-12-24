/**
 * Остаток баланса ElevenLabs и HeyGen по своему ключу пользователя (только сервер).
 * Ключ берём через loadModuleKey и наружу не отдаём. Кеш около 60 с на пользователя и модуль.
 * Любая ошибка - null: строка остатка просто не показывается.
 */
import { loadModuleKey } from "./module-keys.server";
import type { ModuleKeyId } from "./module-keys";
import type { ModuleBalance, ModuleBalances } from "./module-balance";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const MODULE_BALANCE_TTL_MS = 60_000;
const FAIL_TTL_MS = 15_000;
const cache = new Map<string, { until: number; value: ModuleBalance | null }>();

export function clearModuleBalanceCache(): void {
  cache.clear();
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v)
    ? v
    : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))
      ? Number(v)
      : null;

async function readJson(res: Response): Promise<unknown> {
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function parseElevenBalance(body: unknown): ModuleBalance | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  const limit = num(o["character_limit"]);
  const used = num(o["character_count"]);
  if (limit === null || used === null || limit <= 0) return null;
  return {
    kind: "elevenlabs",
    remaining: Math.max(0, limit - used),
    limit,
    resetUnix: num(o["next_character_count_reset_unix"]),
  };
}

export function parseHeygenBalance(body: unknown): ModuleBalance | null {
  if (!body || typeof body !== "object") return null;
  const root = body as Record<string, unknown>;
  const data = (root["data"] && typeof root["data"] === "object" ? root["data"] : root) as Record<
    string,
    unknown
  >;
  const wallet = data["wallet"];
  if (wallet && typeof wallet === "object") {
    const w = wallet as Record<string, unknown>;
    const amount = num(w["remaining_balance"]);
    if (amount !== null)
      return {
        kind: "heygen",
        amount,
        currency: typeof w["currency"] === "string" ? w["currency"] : "usd",
      };
  }
  return null;
}

async function fetchBalance(
  module: ModuleKeyId,
  key: string,
  f: FetchLike,
): Promise<ModuleBalance | null> {
  try {
    if (module === "elevenlabs") {
      const res = await f("https://api.elevenlabs.io/v1/user/subscription", {
        headers: { "xi-api-key": key },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status !== 200) return null;
      return parseElevenBalance(await readJson(res));
    }
    const res = await f("https://api.heygen.com/v3/users/me", {
      headers: { "X-Api-Key": key },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 200) return null;
    return parseHeygenBalance(await readJson(res));
  } catch {
    return null;
  }
}

export async function moduleBalance(
  userId: string,
  module: ModuleKeyId,
  deps: { loadKey?: typeof loadModuleKey; fetch?: FetchLike; now?: () => number } = {},
): Promise<ModuleBalance | null> {
  const now = deps.now ?? Date.now;
  const ck = userId + ":" + module;
  const hit = cache.get(ck);
  if (hit && now() < hit.until) return hit.value;
  const key = await (deps.loadKey ?? loadModuleKey)(userId, module);
  const value = key ? await fetchBalance(module, key, deps.fetch ?? fetch) : null;
  // Неудачу держим в кеше меньше, чтобы остаток появился скорее после восстановления связи.
  cache.set(ck, { until: now() + (value ? MODULE_BALANCE_TTL_MS : FAIL_TTL_MS), value });
  return value;
}

export async function moduleBalances(userId: string): Promise<ModuleBalances> {
  const [heygen, elevenlabs] = await Promise.all([
    moduleBalance(userId, "heygen"),
    moduleBalance(userId, "elevenlabs"),
  ]);
  return { heygen, elevenlabs };
}
