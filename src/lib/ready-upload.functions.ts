import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription } from "./subscription";
import { readyLimit, validPlanDate } from "./ready-upload";
import { z } from "zod";

export const importReady = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    if (!(input instanceof FormData)) throw new Error("form");
    const file = input.get("video");
    if (
      !file ||
      typeof file === "string" ||
      file.type !== "video/mp4" ||
      file.size < 64 ||
      file.size > readyLimit
    )
      throw new Error("video");
    return {
      file,
      at: z.string().datetime().parse(input.get("at")),
      caption: z.string().trim().min(1).max(2200).parse(input.get("caption")),
      reelsMode: z.enum(["trial", "feed"]).optional().parse(input.get("reelsMode") ?? undefined),
      // «Сохранить оригинальный звук»: без поля - включён.
      originalSound: input.get("originalSound") === null ? true : input.get("originalSound") !== "false",
    };
  })
  .handler(async ({ context, data }) => {
    const { userId, supabase } = context;
    const { data: sub } = await supabase
      .from("profiles")
      .select("subscription_status,subscription_expires_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (!hasActiveSubscription(sub)) return { error: "subscription" } as const;
    if (!validPlanDate(data.at)) return { error: "time" } as const;
    return (await import("./ready-upload.server")).saveReady(userId, data);
  });
