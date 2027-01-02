/**
 * Серверные функции ручной и отложенной публикации каруселей для клиентского UI.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getCarouselPublishAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadCarouselPublishAccounts } = await import("./carousel-publish.server");
    const res = await loadCarouselPublishAccounts(
      supabaseAdmin as unknown as SupabaseClient,
      context.userId,
    );
    return { ok: true as const, hasKey: res.hasKey, accounts: res.accounts };
  });

const publishNowSchema = z.object({
  id: z.string().uuid(),
  accountIds: z.array(z.string().min(1)).min(1).max(20),
  caption: z.string().max(2200).optional(),
  aspect: z.enum(["3:4", "4:5", "1:1"]).optional(),
});

export const publishCarouselNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => publishNowSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { publishCarouselItem } = await import("./carousel-publish.server");
    return publishCarouselItem({
      admin: supabaseAdmin as unknown as SupabaseClient,
      userId: context.userId,
      contentId: data.id,
      mode: "now",
      accountIds: data.accountIds,
      caption: data.caption,
      aspect: data.aspect,
    });
  });

const scheduleSchema = z.object({
  id: z.string().uuid(),
  accountIds: z.array(z.string().min(1)).min(1).max(20),
  scheduledFor: z.string().datetime({ offset: true }),
  caption: z.string().max(2200).optional(),
  aspect: z.enum(["3:4", "4:5", "1:1"]).optional(),
});

export const scheduleCarouselPublish = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => scheduleSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { publishCarouselItem } = await import("./carousel-publish.server");
    return publishCarouselItem({
      admin: supabaseAdmin as unknown as SupabaseClient,
      userId: context.userId,
      contentId: data.id,
      mode: "schedule",
      scheduledFor: data.scheduledFor,
      accountIds: data.accountIds,
      caption: data.caption,
      aspect: data.aspect,
      autopublish: true,
    });
  });

export const syncCarouselPublishStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { syncCarouselPublishStatusForItem } = await import("./carousel-publish.server");
    return syncCarouselPublishStatusForItem({
      admin: supabaseAdmin as unknown as SupabaseClient,
      userId: context.userId,
      contentId: data.id,
    });
  });
