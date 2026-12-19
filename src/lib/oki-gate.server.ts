/**
 * Серверная проверка перед любым вызовом модели в чате OKI: подписка, владелец, ключ ИИ.
 * Платформа ИИ - Grok через xAI (OKI_XAI_API_KEY, ai-client.server.ts) или шлюз Lovable AI (LOVABLE_API_KEY); значения сюда не попадают.
 */
import { decideOkiBlock, OKI_PAYWALL_ENABLED, type OkiAccessBlock } from "./oki-gate";

export type OkiGateDeps = {
  enabled?: boolean;
  isPaid: (userId: string) => Promise<boolean>;
  isAdmin: (userId: string) => Promise<boolean>;
  isConfigured: () => boolean;
};

const realDeps: OkiGateDeps = {
  isPaid: async (userId) => {
    const { loadUnpackPaid } = await import("./unpack.server");
    return loadUnpackPaid(userId);
  },
  isAdmin: async (userId) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { loadUserFeatures } = await import("./user-features");
      return (await loadUserFeatures(supabaseAdmin, userId)).admin;
    } catch {
      return false;
    }
  },
  // Ключ ИИ: Grok через xAI (OKI_XAI_API_KEY) или шлюз Lovable (LOVABLE_API_KEY). Значения сюда не попадают.
  isConfigured: () => Boolean(process.env["OPENAI_API_KEY"]?.trim() || process.env["OKI_XAI_API_KEY"]?.trim() || process.env["LOVABLE_API_KEY"]?.trim()),
};

/** null - OKI можно отвечать через модель; иначе - причина отказа (модель не вызывается). */
export async function checkOkiAccess(
  userId: string,
  deps: OkiGateDeps = realDeps,
  voice = false,
): Promise<OkiAccessBlock | null> {
  const enabled = deps.enabled ?? OKI_PAYWALL_ENABLED;
  if (!enabled) return null;
  // Сначала ключ: без него отвечать нечем ни платным, ни владельцу.
  if (!deps.isConfigured()) return decideOkiBlock({ enabled, paid: false, admin: false, configured: false, voice });
  const admin = await deps.isAdmin(userId);
  if (admin) return null;
  const paid = await deps.isPaid(userId);
  return decideOkiBlock({ enabled, paid, admin, configured: true, voice });
}
