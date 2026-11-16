/**
 * «Ваши подложки» (user_backings, миграция 0021): запись под RLS клиента.
 * Без таблицы (миграция не применена) функции молча ничего не делают:
 * кабинет тогда берёт прошлые подложки из партий, как раньше.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { isMissingRelation, isOwnBackingPath } from "./reach-section";

export type BackingInput = { path: string; name: string; size: number; contentType: string };

type Db = SupabaseClient<Database>;

/** Сохраняет загруженные подложки (повторная запись того же файла ничего не меняет). */
export async function rememberBackings(
  db: Db,
  userId: string,
  backings: readonly BackingInput[],
): Promise<boolean> {
  const rows = backings
    .filter(
      (b) => isOwnBackingPath(userId, b.path) && b.contentType.startsWith("video/") && b.size > 0,
    )
    .map((b) => ({
      user_id: userId,
      object_path: b.path,
      file_name: b.name.slice(0, 255),
      file_size: b.size,
      content_type: b.contentType.slice(0, 100),
    }));
  if (!rows.length) return false;
  const { error } = await db
    .from("user_backings")
    .upsert(rows, { onConflict: "user_id,object_path", ignoreDuplicates: true });
  if (error) {
    if (!isMissingRelation(error)) console.error("user backing save failed", error.message);
    return false;
  }
  return true;
}

/**
 * Подложка только что ушла в охватный ролик: отмечаем last_used_at, чтобы в следующий
 * раз она была выбрана по умолчанию. Если её ещё нет в библиотеке - добавляем.
 */
export async function markBackingUsed(
  db: Db,
  userId: string,
  backing: BackingInput,
): Promise<boolean> {
  if (!isOwnBackingPath(userId, backing.path)) return false;
  const now = new Date().toISOString();
  const { data: touched, error } = await db
    .from("user_backings")
    .update({ last_used_at: now })
    .eq("user_id", userId)
    .eq("object_path", backing.path)
    .select("id");
  if (error) {
    if (!isMissingRelation(error)) console.error("user backing touch failed", error.message);
    return false;
  }
  if (touched?.length) return true;
  const { error: insertError } = await db.from("user_backings").upsert(
    {
      user_id: userId,
      object_path: backing.path,
      file_name: backing.name.slice(0, 255),
      file_size: backing.size,
      content_type: backing.contentType.slice(0, 100),
      last_used_at: now,
    },
    { onConflict: "user_id,object_path", ignoreDuplicates: true },
  );
  if (insertError) {
    if (!isMissingRelation(insertError))
      console.error("user backing save failed", insertError.message);
    return false;
  }
  return true;
}
