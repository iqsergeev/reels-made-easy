import { EMPTY_REEL_IDEA_FACTS, type ReelIdeaFacts } from "./oki-reel-ideas";

/** Продукт, аудитория и портрет для идей Reels. Сбой чтения - пустые поля, без выдуманных фактов. */
export async function loadReelIdeaFacts(userId: string): Promise<ReelIdeaFacts> {
  try {
    const [{ supabaseAdmin }, unpack] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./author-unpack.server"),
    ]);
    const [profileRes, portrait] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("brief_product, brief_audience, about")
        .eq("user_id", userId)
        .maybeSingle(),
      unpack.loadMemoryPortrait(userId),
    ]);
    const row = (profileRes.data ?? null) as {
      brief_product?: string | null;
      brief_audience?: string | null;
      about?: string | null;
    } | null;
    return {
      product: (row?.brief_product ?? "").trim(),
      audience: (row?.brief_audience ?? "").trim(),
      about: (row?.about ?? "").trim(),
      portrait: (portrait.text ?? "").trim(),
    };
  } catch {
    return EMPTY_REEL_IDEA_FACTS;
  }
}
