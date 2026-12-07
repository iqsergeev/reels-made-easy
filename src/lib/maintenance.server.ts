import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  MAINTENANCE_OFF,
  MAINTENANCE_SERVER_CACHE_MS,
  parseMaintenanceStatus,
  type MaintenanceStatus,
} from "./maintenance";

let cached: { at: number; value: MaintenanceStatus } | null = null;
let client: SupabaseClient | null | undefined;

/** Публичный клиент (anon): функция get_maintenance_status отдаёт только флаг. service_role не нужен. */
function anonClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  client = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return client;
}

/** Статус режима обслуживания с коротким кэшем. Любой сбой (нет функции, нет сети) - выключено. */
export async function loadMaintenanceStatus(now = Date.now()): Promise<MaintenanceStatus> {
  if (cached && now - cached.at < MAINTENANCE_SERVER_CACHE_MS) return cached.value;
  let value = MAINTENANCE_OFF;
  try {
    const db = anonClient();
    if (db) {
      const { data, error } = await db.rpc("get_maintenance_status");
      if (!error) value = parseMaintenanceStatus(data);
    }
  } catch {
    value = MAINTENANCE_OFF;
  }
  cached = { at: now, value };
  return value;
}

export function resetMaintenanceCacheForTests() {
  cached = null;
  client = undefined;
}
