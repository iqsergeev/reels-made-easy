/**
 * Серверная проверка перед любым вызовом модели в чате OKI: подписка, владелец, ключ ИИ.
 * Платформа ИИ - шлюз Lovable AI (ключ LOVABLE_API_KEY в окружении сервера); значение сюда не попадает.
 */
import { decideOkiBlock, OKI_PAYWALL_ENABLED, type OkiBlock } from "./oki-gate";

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
  isConfigured: () => Boolean(process.env["LOVABLE_API_KEY"]?.trim()),
};

/** null - OKI можно отвечать через модель; иначе - причина отказа (модель не вызывается). */
export async function checkOkiAccess(userId: string, deps: OkiGateDeps = realDeps): Promise<OkiBlock | null> {
  const enabled = deps.enabled ?? OKI_PAYWALL_ENABLED;
  if (!enabled) return null;
  // Сначала ключ: без него отвечать нечем ни платным, ни владельцу.
  if (!deps.isConfigured()) return decideOkiBlock({ enabled, paid: false, admin: false, configured: false });
  const admin = await deps.isAdmin(userId);
  if (admin) return null;
  const paid = await deps.isPaid(userId);
  return decideOkiBlock({ enabled, paid, admin, configured: true });
}
