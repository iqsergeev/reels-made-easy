/** Сохранение описания и кодового слова ролика из календаря. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { HookLang } from "./cabinet-content";
import {
  CAPTION_MAX,
  assetWordAt,
  calendarEditBlock,
  displayReelCaption,
  storedCaptionValue,
} from "./calendar-caption";
import { captionWord, optionalCodeWord, reelCaption } from "./hook-text";
import { isMissingColumn } from "./reel-batches.functions";

/**
 * Правка подписи и кодового слова одного ролика.
 * Только будущие, ещё не отправленные в Zernio.
 * Подпись — reel_batch_outputs.caption (0017, до миграции своё описание не сохранить).
 * Слово — reel_batch_assets.code_word (колонка уже есть).
 */
export const saveCalendarReelCaption = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        outputId: z.string().uuid(),
        caption: z.string().max(CAPTION_MAX),
        codeWord: z.string().max(40),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: row, error } = await db
      .from("reel_batch_outputs")
      .select("id, batch_id, sequence, hook_text, publish_status, scheduled_for")
      .eq("id", data.outputId)
      .maybeSingle();
    if (error) console.error("calendar caption read failed", error.message);
    if (!row) return { ok: false as const, error: "save" as const };

    const block = calendarEditBlock({
      scheduledFor: row.scheduled_for ?? "",
      publishStatus: row.publish_status,
    });
    if (block) return { ok: false as const, error: block };

    const word = optionalCodeWord(data.codeWord);
    const { data: batchInfo } = await db.from("reel_batches").select("lang").eq("id", row.batch_id).maybeSingle();
    const { data: assets } = await db
      .from("reel_batch_assets")
      .select("id, code_word")
      .eq("batch_id", row.batch_id)
      .order("created_at")
      .order("id");
    const { data: brief } = await db
      .from("profiles")
      .select("brief_tone")
      .eq("user_id", context.userId)
      .maybeSingle();
    const lang: HookLang = batchInfo?.lang === "en" ? "en" : "ru";
    const tone = brief?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);
    const toStore = storedCaptionValue(data.caption, row.hook_text, word, lang, tone);
    const shown = displayReelCaption(row.hook_text, word, toStore, lang, tone);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const asset = assets?.[(row.sequence ?? 1) - 1];
    if (asset) {
      const current = captionWord(row.hook_text, assetWordAt(assets, row.sequence ?? 1));
      if (current !== word) {
        const { error: wordError } = await supabaseAdmin
          .from("reel_batch_assets")
          .update({ code_word: word || null })
          .eq("id", asset.id);
        if (wordError) {
          console.error("calendar code word save failed", wordError.message);
          return { ok: false as const, error: "save" as const };
        }
      }
    }

    const { error: capError } = await supabaseAdmin
      .from("reel_batch_outputs")
      .update({ caption: toStore })
      .eq("id", row.id);
    if (capError && isMissingColumn(capError)) {
      if (toStore) {
        return {
          ok: true as const,
          caption: reelCaption(row.hook_text, word, lang, tone),
          codeWord: word,
          captionSaved: false as const,
          error: "notReady" as const,
        };
      }
      return {
        ok: true as const,
        caption: reelCaption(row.hook_text, word, lang, tone),
        codeWord: word,
        captionSaved: false as const,
      };
    }
    if (capError) {
      console.error("calendar caption save failed", capError.message);
      return { ok: false as const, error: "save" as const };
    }
    return { ok: true as const, caption: shown, codeWord: word, captionSaved: true as const };
  });
