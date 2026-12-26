/** Сохранение описания AI-ролика из карточки медиаплана (1.669). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  GENERATED_CAPTION_MAX,
  generatedCaption,
  isGeneratedReelKind,
  withGeneratedCaption,
} from "./generated-caption";
import { generatedPlannedAt } from "./mediaplan-send";

export const saveGeneratedReelCaption = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), caption: z.string().max(GENERATED_CAPTION_MAX) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("generated_content")
      .select("id, kind, params, status")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error || !row) return { ok: false as const, error: "notFound" as const };
    const r = row as { kind: string; params: unknown; status: string };
    if (!isGeneratedReelKind(r.kind)) return { ok: false as const, error: "notFound" as const };
    const next = withGeneratedCaption(r.params, data.caption);
    const { data: rows, error: upErr } = await supabaseAdmin
      .from("generated_content")
      .update({ params: next as never })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select("id");
    if (upErr || !rows?.length) return { ok: false as const, error: "save" as const };
    return {
      ok: true as const,
      caption: generatedCaption(next),
      scheduledFor: generatedPlannedAt(next),
    };
  });
