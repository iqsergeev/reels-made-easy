/** Автопостановка свежих слотов в очередь Zernio. Не пишет failed при сбое ключа. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { assetRewardAt, displayReelCaption, reelCaptionFallback } from "./calendar-caption";
import { captionWord } from "./hook-text";
import { publishIdempotencyKey, type PublishNetwork } from "./publish-targets";
import { canAutoScheduleOutput, publicationsFromZernioPost, replacePublications } from "./publish-status";
import { splitIntoPosts } from "./social-accounts";
import { isMissingColumn } from "./reel-batches.functions";
import { hasActiveSubscription } from "./subscription";
import { trialParams } from "./instagram-trial";
import { accountCovered } from "./account-addons";
import type { HookLang } from "./cabinet-content";
import { loadPublications, upsertPublications, updateOutputPublishStatus } from "./publish-status.server";

type OutputRow = {
  id: string;
  batch_id: string;
  sequence: number;
  hook_text: string;
  object_path: string;
  publish_status: string;
  scheduled_for: string | null;
  caption?: string | null;
};

/**
 * Для роликов, которым только что впервые назначили слот: создаёт отложенный пост Zernio
 * во все подключённые сети, если есть активная подписка. Идемпотентно (по строкам
 * публикаций и Idempotency-Key). При 401 и прочих сбоях строки failed не пишет,
 * чтобы можно было повторить, когда ключ починят.
 */
export async function autoScheduleFreshOutputs(p: {
  admin: SupabaseClient;
  userId: string;
  outputIds: string[];
}): Promise<{ scheduled: number; skipped: number }> {
  let scheduled = 0;
  let skipped = 0;
  if (!p.outputIds.length) return { scheduled, skipped };
  const key = process.env["ZERNIO_API_KEY"];
  if (!key) return { scheduled, skipped: p.outputIds.length };

  const { data: profile } = await p.admin
    .from("profiles")
    .select("subscription_status, subscription_expires_at, zernio_account_id, zernio_tiktok_account_id, brief_tone")
    .eq("user_id", p.userId)
    .maybeSingle();
  if (!hasActiveSubscription(profile ?? null)) return { scheduled, skipped: p.outputIds.length };

  // Аккаунты Instagram и TikTok с включённым автопилотом (0046; основной по умолчанию включён).
  const { loadOwnPublishAccounts } = await import("./social-accounts.server");
  const own = (await loadOwnPublishAccounts(p.admin, p.userId)).accounts.filter(
    (acc) => (acc.platform === "instagram" || acc.platform === "tiktok") && acc.autopilot,
  );
  const primaryOf = (network: PublishNetwork) =>
    own.find((acc) => acc.platform === network && acc.primary)?.id ?? null;
  const primaryIds: Partial<Record<PublishNetwork, string | null>> = {
    instagram: primaryOf("instagram"),
    tiktok: primaryOf("tiktok"),
  };
  // Доплата за аккаунт (0039): без неё автопубликации в этот аккаунт нет, ролик остаётся в календаре.
  const { loadPublishAccess } = await import("./account-addons.server");
  const access = await loadPublishAccess(p.admin, p.userId, primaryIds, undefined, own.map((acc) => acc.id));
  const allAccounts = own.filter((acc) => accountCovered(access, acc.id));
  if (!allAccounts.length) return { scheduled, skipped: p.outputIds.length };
  const groups = splitIntoPosts(allAccounts);
  const firstOf = (network: PublishNetwork) =>
    (allAccounts.find((acc) => acc.platform === network && acc.primary) ??
      allAccounts.find((acc) => acc.platform === network))?.id ?? null;
  const ids = { instagram: firstOf("instagram"), tiktok: firstOf("tiktok") };

  let rows: OutputRow[] | null = null;
  let captionColumn = true;
  let { data: first, error } = await p.admin
    .from("reel_batch_outputs")
    .select("id, batch_id, sequence, hook_text, object_path, publish_status, scheduled_for, caption")
    .in("id", p.outputIds);
  if (error && isMissingColumn(error)) {
    captionColumn = false;
    const retry = await p.admin
      .from("reel_batch_outputs")
      .select("id, batch_id, sequence, hook_text, object_path, publish_status, scheduled_for")
      .in("id", p.outputIds);
    rows = retry.data as OutputRow[] | null;
    error = retry.error;
  } else {
    rows = first as OutputRow[] | null;
  }
  if (error || !rows?.length) {
    if (error) console.error("auto-schedule load failed", error);
    return { scheduled, skipped: p.outputIds.length };
  }

  const { byOutput } = await loadPublications(p.admin, rows.map((row) => row.id));
  const eligible = rows.filter((row) =>
    canAutoScheduleOutput({
      scheduledFor: row.scheduled_for,
      publications: byOutput.get(row.id) ?? [],
      publishStatus: row.publish_status,
    }),
  );
  skipped += rows.length - eligible.length;
  if (!eligible.length) return { scheduled, skipped };

  const batchIds = [...new Set(eligible.map((row) => row.batch_id))];
  const { data: batches } = await p.admin.from("reel_batches").select("id, lang, kind").in("id", batchIds);
  const batchById = new Map((batches ?? []).map((batch) => [batch.id as string, batch]));
  // Клипы из «Нарезки видео» (0042) автопилот не публикует: только по нажатию человека.
  const autoEligible = eligible.filter((row) => batchById.get(row.batch_id)?.kind !== "cuts");
  skipped += eligible.length - autoEligible.length;
  if (!autoEligible.length) return { scheduled, skipped };

  type AssetRow = { batch_id: string; code_word: string | null; code_word_reward?: string | null };
  let assets: AssetRow[] = [];
  let { data: firstAssets, error: assetError } = await p.admin
    .from("reel_batch_assets")
    .select("batch_id, code_word, code_word_reward")
    .in("batch_id", batchIds)
    .order("created_at")
    .order("id");
  if (assetError && isMissingColumn(assetError)) {
    const retry = await p.admin
      .from("reel_batch_assets")
      .select("batch_id, code_word")
      .in("batch_id", batchIds)
      .order("created_at")
      .order("id");
    assets = (retry.data as AssetRow[] | null) ?? [];
    assetError = retry.error;
  } else {
    assets = (firstAssets as AssetRow[] | null) ?? [];
  }
  if (assetError) console.error("auto-schedule assets failed", assetError);
  const assetsByBatch = new Map<string, AssetRow[]>();
  for (const asset of assets) {
    const list = assetsByBatch.get(asset.batch_id) ?? [];
    list.push(asset);
    assetsByBatch.set(asset.batch_id, list);
  }

  const { createVideoPost } = await import("./zernio.server");
  // Режим Reels по умолчанию из «Профиля»: пробный ролик или основная лента.
  const { loadReelsSetting } = await import("./instagram-trial.server");
  const instagramTrial = allAccounts.some((account) => account.platform === "instagram")
    ? trialParams((await loadReelsSetting(p.admin, p.userId)).setting)
    : undefined;
  const { loadAutopilotMusic, resolveAutopilotPublishMusic } = await import("./autopilot-music.server");
  const musicSetting = (await loadAutopilotMusic(p.admin, p.userId)).setting;
  const publishTone = profile?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);

  let musicIndex = 0;
  for (const row of autoEligible) {
    const when = row.scheduled_for;
    if (!when) {
      skipped += 1;
      continue;
    }
    const ttl = Math.ceil((Date.parse(when) - Date.now()) / 1000) + 86400;
    if (ttl <= 0) {
      skipped += 1;
      continue;
    }
    const { data: signed } = await p.admin.storage.from("reel-ready-videos").createSignedUrl(row.object_path, ttl);
    if (!signed) {
      skipped += 1;
      continue;
    }
    const batch = batchById.get(row.batch_id);
    const batchAssets = assetsByBatch.get(row.batch_id);
    const lang: HookLang = batch?.lang === "en" ? "en" : "ru";
    try {
      const music = await resolveAutopilotPublishMusic({
        key,
        setting: musicSetting,
        instagramAccountId: ids.instagram ?? null,
        tiktokAccountId: ids.tiktok ?? null,
        index: musicIndex,
      });
      musicIndex += 1;
      const caption = displayReelCaption(
        row.hook_text,
        captionWord(row.hook_text, batchAssets?.[(row.sequence ?? 1) - 1]?.code_word),
        captionColumn ? row.caption ?? null : null,
        lang,
        publishTone,
        assetRewardAt(batchAssets, row.sequence ?? 1),
        reelCaptionFallback(batch?.kind, row.hook_text),
      );
      let rowPubs = byOutput.get(row.id) ?? [];
      let anyOk = false;
      // В одном посте Zernio - не больше одного аккаунта каждой сети (статистика по аккаунтам).
      for (const [index, group] of groups.entries()) {
        const accounts = group.map((acc) => ({ platform: acc.platform, id: acc.id }));
        try {
          const post = await createVideoPost(key, {
            accounts,
            videoUrl: signed.signedUrl,
            caption,
            scheduledFor: when,
            instagramTrial: accounts.some((acc) => acc.platform === "instagram") ? instagramTrial : undefined,
            ...(music.instagramAudio ? { instagramAudio: music.instagramAudio } : {}),
            ...(music.tiktokAudio ? { tiktokAudio: music.tiktokAudio } : {}),
            idempotencyKey: publishIdempotencyKey(
              row.id,
              when,
              accounts.map((account) => account.platform),
              music.instagramAudio?.audioId ?? music.tiktokAudio?.musicSoundId ?? null,
              instagramTrial?.graduationStrategy ?? null,
              group.filter((acc) => !acc.primary).map((acc) => acc.id),
            ),
          });
          let incoming = publicationsFromZernioPost({
            _id: post.id,
            status: post.status,
            scheduledFor: post.scheduledFor ?? when,
            platforms: post.platforms,
          });
          if (!incoming.length) {
            incoming = accounts.map((account) => ({
              platform: account.platform as PublishNetwork,
              status: "scheduled" as const,
              scheduledFor: when,
              zernioPostId: post.id,
              postUrl: null,
              error: null,
              accountId: account.id,
            }));
          }
          rowPubs = replacePublications(rowPubs, incoming);
          await upsertPublications(p.admin, row.id, incoming);
          await updateOutputPublishStatus(p.admin, row.id, rowPubs, index === 0 ? post.id : undefined);
          byOutput.set(row.id, rowPubs);
          anyOk = true;
        } catch (err) {
          // Не пишем failed: слот останется, повтор на следующей загрузке кабинета.
          console.error("auto-schedule zernio failed", row.id, err instanceof Error ? err.message : "error");
        }
      }
      if (anyOk) scheduled += 1;
      else skipped += 1;
    } catch (err) {
      // Не пишем failed: слот останется, повтор на следующей загрузке кабинета.
      console.error("auto-schedule zernio failed", row.id, err instanceof Error ? err.message : "error");
      skipped += 1;
    }
  }
  return { scheduled, skipped };
}


/** Ролик в календаре, который мог остаться без поста в Zernio. */
export type SlottedOutput = { id: string; batch_id: string; scheduled_for: string | null; publish_status: string | null };

/**
 * Какие ролики автопилота стоят на будущем слоте, но в Zernio не ушли:
 * не опубликованы, не запланированы и не из «Нарезки видео» (их ставит только человек).
 */
export function slottedOutputsToSchedule(
  outputs: readonly SlottedOutput[],
  cutsBatchIds: ReadonlySet<string>,
  now = Date.now(),
): string[] {
  return outputs
    .filter((row) => {
      if (cutsBatchIds.has(row.batch_id)) return false;
      if (row.publish_status === "scheduled" || row.publish_status === "published") return false;
      const when = row.scheduled_for ? Date.parse(row.scheduled_for) : NaN;
      return Number.isFinite(when) && when > now;
    })
    .map((row) => row.id);
}

/**
 * Ставит в Zernio все ролики автопилота, которые уже стоят в календаре на будущем
 * слоте, но поста у них нет (например, их сняло выключение автопилота).
 * Вызывается при повторном включении автопилота. Подписку и доплаты проверяет
 * autoScheduleFreshOutputs.
 */
export async function scheduleSlottedAutopilotOutputs(p: {
  admin: SupabaseClient;
  userId: string;
}): Promise<{ scheduled: number; skipped: number }> {
  const { data: batches, error: batchError } = await p.admin
    .from("reel_batches")
    .select("id, kind")
    .eq("user_id", p.userId)
    .eq("status", "ready");
  if (batchError || !batches?.length) {
    if (batchError) console.error("slotted schedule batches failed", batchError.message);
    return { scheduled: 0, skipped: 0 };
  }
  const ids = batches.map((row) => row.id as string);
  const cuts = new Set(batches.filter((row) => row.kind === "cuts").map((row) => row.id as string));
  const { data: outputs, error: outError } = await p.admin
    .from("reel_batch_outputs")
    .select("id, batch_id, scheduled_for, publish_status")
    .in("batch_id", ids)
    .gt("scheduled_for", new Date().toISOString());
  if (outError) {
    console.error("slotted schedule outputs failed", outError.message);
    return { scheduled: 0, skipped: 0 };
  }
  const pick = slottedOutputsToSchedule((outputs ?? []) as SlottedOutput[], cuts);
  if (!pick.length) return { scheduled: 0, skipped: 0 };
  return autoScheduleFreshOutputs({ admin: p.admin, userId: p.userId, outputIds: pick });
}
