import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription } from "./subscription";
import { readyLimit, validPlanDate } from "./ready-upload";
import { z } from "zod";

function parseList(raw: FormDataEntryValue | null, re: RegExp): string[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  return [
    ...new Set(
      raw
        .split(",")
        .map((x) => x.trim())
        .filter((x) => re.test(x)),
    ),
  ].slice(0, 200);
}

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
      reelsMode: z
        .enum(["trial", "feed"])
        .optional()
        .parse(input.get("reelsMode") ?? undefined),
      // «Сохранить оригинальный звук»: без поля - включён.
      originalSound:
        input.get("originalSound") === null ? true : input.get("originalSound") !== "false",
      // Целевые аккаунты (1.671): id аккаунтов и сети без отдельного аккаунта (основной аккаунт сети).
      accountIds: parseList(input.get("accountIds"), /^[A-Za-z0-9_-]{1,64}$/),
      platforms: parseList(input.get("platforms"), /^(instagram|tiktok|facebook)$/),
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
    const { accountIds, platforms, ...rest } = data;
    let accounts: import("./account-time-conflict").SlotAccounts = null;
    if (accountIds.length || platforms.length) {
      const { platformAccount } = await import("./account-time-conflict");
      const picked: { id: string; platform: string }[] = [];
      if (accountIds.length) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { loadOwnPublishAccounts } = await import("./social-accounts.server");
        const own = (await loadOwnPublishAccounts(supabaseAdmin as never, userId)).accounts;
        for (const acc of own) {
          if (accountIds.includes(acc.id)) picked.push({ id: acc.id, platform: acc.platform });
        }
        // Неизвестные id не расширяют выбор: считаем их отдельными аккаунтами.
        for (const id of accountIds)
          if (!picked.some((a) => a.id === id)) picked.push({ id, platform: "" });
      }
      for (const platform of platforms) {
        if (!picked.some((a) => a.platform === platform)) picked.push(platformAccount(platform));
      }
      accounts = picked.length ? picked : null;
    }
    return (await import("./ready-upload.server")).saveReady(userId, { ...rest, accounts });
  });

async function resolveAccounts(
  userId: string,
  accountIds: string[],
  platforms: string[],
): Promise<import("./account-time-conflict").SlotAccounts> {
  if (!accountIds.length && !platforms.length) return null;
  const { platformAccount } = await import("./account-time-conflict");
  const picked: { id: string; platform: string }[] = [];
  if (accountIds.length) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadOwnPublishAccounts } = await import("./social-accounts.server");
    const own = (await loadOwnPublishAccounts(supabaseAdmin as never, userId)).accounts;
    for (const acc of own)
      if (accountIds.includes(acc.id)) picked.push({ id: acc.id, platform: acc.platform });
    for (const id of accountIds)
      if (!picked.some((a) => a.id === id)) picked.push({ id, platform: "" });
  }
  for (const platform of platforms)
    if (!picked.some((a) => a.platform === platform)) picked.push(platformAccount(platform));
  return picked.length ? picked : null;
}

async function subscribed(
  supabase: { from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => { maybeSingle: () => PromiseLike<{ data: unknown }> } } } },
  userId: string,
) {
  const { data: sub } = await supabase
    .from("profiles")
    .select("subscription_status,subscription_expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  return hasActiveSubscription(sub as never);
}

/** Выдаёт место для прямой загрузки готового MP4 в хранилище (частями, с докачкой), минуя сервер сайта. */
export const prepareReadyUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        size: z.number().int().positive(),
        type: z.string().max(100),
        name: z.string().max(300).optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { readyLimit, readyLimitMb } = await import("./ready-upload");
    if (!(await subscribed(context.supabase as never, context.userId)))
      return { error: "subscription" } as const;
    const isMp4 = data.type === "video/mp4" || /\.mp4$/i.test(data.name ?? "");
    if (!isMp4) return { error: "format", limitMb: readyLimitMb } as const;
    if (data.size > readyLimit || data.size < 64)
      return { error: "too_large", limitMb: readyLimitMb } as const;
    const uploadId = crypto.randomUUID();
    const { READY_STAGING_BUCKET, readyStagingPath } = await import("./ready-upload.server");
    return {
      uploadId,
      bucket: READY_STAGING_BUCKET,
      path: readyStagingPath(context.userId, uploadId),
      limitMb: readyLimitMb,
      maxBytes: readyLimit,
    } as const;
  });

/** Завершает прямую загрузку: проверяет файл, сохраняет оригинал и создаёт запись медиаплана (без публикации). */
export const finishReadyUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        uploadId: z.string().uuid(),
        at: z.string().datetime(),
        caption: z.string().trim().min(1).max(2200),
        reelsMode: z.enum(["trial", "feed"]).optional(),
        originalSound: z.boolean().optional(),
        accountIds: z
          .array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/))
          .max(200)
          .optional(),
        platforms: z
          .array(z.enum(["instagram", "tiktok", "facebook"]))
          .max(3)
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { userId } = context;
    if (!(await subscribed(context.supabase as never, userId)))
      return { error: "subscription" } as const;
    if (!validPlanDate(data.at)) return { error: "time" } as const;
    const accounts = await resolveAccounts(
      userId,
      [...new Set(data.accountIds ?? [])],
      [...new Set(data.platforms ?? [])],
    );
    const { accountIds: _a, platforms: _p, originalSound, ...rest } = data;
    return (await import("./ready-upload.server")).saveReadyFromUpload(userId, {
      ...rest,
      originalSound: originalSound !== false,
      accounts,
    });
  });

/** Удаляет незавершённую прямую загрузку (отмена или ошибка). */
export const discardReadyUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ uploadId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { READY_STAGING_BUCKET, readyStagingPath } = await import("./ready-upload.server");
    await supabaseAdmin.storage
      .from(READY_STAGING_BUCKET)
      .remove([readyStagingPath(context.userId, data.uploadId)]);
    return { ok: true } as const;
  });
