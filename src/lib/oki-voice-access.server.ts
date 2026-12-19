import { canOkiVoice } from "./oki-voice-access";

export async function loadOkiVoiceAccess(userId: string): Promise<{ active: boolean; admin: boolean }> {
  let admin = false;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadUserFeatures } = await import("./user-features");
    admin = (await loadUserFeatures(supabaseAdmin, userId)).admin;
  } catch {
    admin = false;
  }
  if (admin) return { active: false, admin: true };
  try {
    const { loadUnpackPaid } = await import("./unpack.server");
    return { active: await loadUnpackPaid(userId), admin: false };
  } catch {
    return { active: false, admin: false };
  }
}

/** Сервер: голос можно включать только при активной подписке или владельцу. */
export async function userCanOkiVoice(userId: string): Promise<boolean> {
  return canOkiVoice(await loadOkiVoiceAccess(userId));
}
