import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type OkiLiveStart =
  | { ok: true; url: string; maxSeconds: number }
  | { ok: false; error: "subscription" | "unavailable" };

/** Показывать ли «Живой разговор»: только платным (или владельцу) и только если релей настроен. ИИ не вызывается. */
export const getOkiLiveAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ available: boolean }> => {
    const { readOkiLiveSecret } = await import("./oki-live.server");
    if (!readOkiLiveSecret()) return { available: false };
    const { checkOkiAccess } = await import("./oki-gate.server");
    return { available: (await checkOkiAccess(context.userId)) === null };
  });

/** Токен на одну сессию. Подписку проверяет сервер; без неё токен не выдаётся. */
export const startOkiLive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OkiLiveStart> => {
    const { readOkiLiveSecret, issueOkiLiveToken, okiLiveUrl, OKI_LIVE_SESSION_MAX_S } = await import("./oki-live.server");
    const secret = readOkiLiveSecret();
    if (!secret) return { ok: false, error: "unavailable" };
    const { checkOkiAccess } = await import("./oki-gate.server");
    const block = await checkOkiAccess(context.userId);
    if (block === "subscription") return { ok: false, error: "subscription" };
    if (block) return { ok: false, error: "unavailable" };
    let reqUrl: string | null = null;
    try {
      reqUrl = getRequest()?.url ?? null;
    } catch {
      reqUrl = null;
    }
    const token = issueOkiLiveToken(secret, context.userId);
    console.info("[oki-live] token", JSON.stringify({ user: context.userId.slice(0, 8) }));
    return { ok: true, url: okiLiveUrl(reqUrl, token), maxSeconds: OKI_LIVE_SESSION_MAX_S };
  });
