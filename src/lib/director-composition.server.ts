/**
 * Флаг «режиссёрского слоя» раскадровки: director_composition_settings.enabled.
 * По умолчанию выключен. Любая ошибка чтения (нет таблицы, сбой базы) = выключено.
 */
export async function isDirectorCompositionEnabled(): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("director_composition_settings" as never)
      .select("enabled")
      .eq("id", 1)
      .maybeSingle();
    if (error || !data) return false;
    return (data as unknown as { enabled?: boolean }).enabled === true;
  } catch {
    return false;
  }
}

/** Ниша автора из профиля для выбора приёмов. Сбой - пустая строка. */
export async function loadDirectorNicheText(userId: string): Promise<string> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("niche, niche_subtype, brief_product, brief_audience")
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) return "";
    const p = data as unknown as Record<string, string | null>;
    return [p["brief_product"], p["niche"], p["niche_subtype"], p["brief_audience"]].filter(Boolean).join(" ");
  } catch {
    return "";
  }
}
