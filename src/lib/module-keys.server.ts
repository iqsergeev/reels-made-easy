/**
 * Ключи модулей HeyGen и ElevenLabs (только сервер). Ключ из Supabase Vault (функции module_key_*,
 * миграция 0092, доступны только service_role). Ключ не логируем и не отдаём в браузер.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanModuleKey, looksLikeModuleKey, type ModuleKeyError, type ModuleKeyId } from "./module-keys";

type Db = SupabaseClient;

async function adminDb(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

export async function loadModuleKey(userId: string, module: ModuleKeyId, db?: Db): Promise<string | null> {
  const admin = db ?? (await adminDb());
  const { data, error } = await admin.rpc("module_key_get", { p_user: userId, p_module: module });
  if (error) {
    console.error("module key read failed", module, error.code ?? "error");
    return null;
  }
  return typeof data === "string" && data ? data : null;
}

export async function moduleKeyLast4(userId: string, db?: Db): Promise<Record<ModuleKeyId, string | null>> {
  const admin = db ?? (await adminDb());
  const out: Record<ModuleKeyId, string | null> = { heygen: null, elevenlabs: null };
  const { data, error } = await admin.from("module_user_keys").select("module, last4").eq("user_id", userId);
  if (error) return out;
  for (const r of (data ?? []) as { module: string; last4: string }[]) {
    if (r.module === "heygen" || r.module === "elevenlabs") out[r.module] = r.last4;
  }
  return out;
}

export type KeyCheck = (key: string) => Promise<{ ok: true } | { ok: false; error: ModuleKeyError }>;

export async function saveModuleKey(
  userId: string,
  module: ModuleKeyId,
  raw: string,
  check: KeyCheck,
): Promise<{ ok: true; last4: string } | { ok: false; error: ModuleKeyError }> {
  const key = cleanModuleKey(raw);
  if (!looksLikeModuleKey(key)) return { ok: false, error: "bad_format" };
  const checked = await check(key);
  if (!checked.ok) return checked;
  const admin = await adminDb();
  const { data, error } = await admin.rpc("module_key_set", { p_user: userId, p_module: module, p_key: key });
  if (error || typeof data !== "string") {
    console.error("module key save failed", module, error?.code ?? "error");
    return { ok: false, error: "save" };
  }
  return { ok: true, last4: data };
}

export async function removeModuleKey(userId: string, module: ModuleKeyId): Promise<{ ok: boolean }> {
  const admin = await adminDb();
  const { error } = await admin.rpc("module_key_delete", { p_user: userId, p_module: module });
  if (error) {
    console.error("module key delete failed", module, error.code ?? "error");
    return { ok: false };
  }
  return { ok: true };
}
