/** Автопостановка свежих слотов в очередь Zernio. Не пишет failed при сбое ключа. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { assetRewardAt, displayReelCaption, reelCaptionFallback } from "./calendar-caption";
import { captionWord } from "./hook-text";
import { publishIdempotencyKey, type PublishNetwork } from "./publish-targets";
import { canAutoScheduleOutput, publicationsFromZernioPost, replacePublications, shortPublishError, unlinkedScheduledPostIds } from "./publish-status";
import { splitIntoPosts } from "./social-accounts";
import { isMissingColumn } from "./reel-batches.functions";
import { isAutopilotScriptedOutput } from "./gallery-autopilot";
import { hasActiveSubscription } from "./subscription";
import {
  effectiveMode,
  instagramPlan,
  isReadyUploadPath,
  keepsOriginalSound,
  musicSettingFor,
  planKeyPart,
} from "./video-mode";
import { accountCovered } from "./account-addons";
import type { HookLang } from "./cabinet-content";
import { loadPublications, upsertPublications, updateOutputPublishStatus } from "./publish-status.server";
import {
  musicMoodQueries,
  musicSeed,
  parseMusicHistory,
  pickMoodQuery,
  pushMusicHistory,
  recentMusicIds,
  type MusicHistoryEntry,
} from "./autopilot-music";
import type { MusicCatalogCache } from "./autopilot-music.server";

/** Последние треки человека (profiles.music_recent, 0050) и его направление. До миграции - пустая история. */
async function loadMusicHistory(
  admin: SupabaseClient,
  userId: string,
): Promise<{ history: MusicHistoryEntry[]; niche: string | null } | null> {
  const { data, error } = await admin
    .from("profiles")
    .select("music_recent, niche" as never)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (!isMissingColumn(error)) console.error("music history load failed", error.message);
    // Без колонки всё равно не повторяем трек внутри запуска.
    return { history: [], niche: null };
  }
  const row = data as { music_recent?: unknown; niche?: string | null } | null;
  return { history: parseMusicHistory(row?.music_recent), niche: row?.niche ?? null };
}

async function saveMusicHistory(admin: SupabaseClient, userId: string, history: MusicHistoryEntry[]): Promise<void> {
  const { error } = await admin
    .from("profiles")
    .update({ music_recent: history } as never)
    .eq("user_id", userId);
  if (error && !isMissingColumn(error)) console.error("music history save failed", error.message);
}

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

async function knownZernioPostIds(admin: SupabaseClient, userId: string): Promise<Set<string>> {
  const { data: batches } = await admin.from("reel_batches").select("id").eq("user_id", userId);
  const batchIds = (batches ?? []).map((row) => row.id as string);
  if (!batchIds.length) return new Set();
  const { data: outputs } = await admin.from("reel_batch_outputs").select("id").in("batch_id", batchIds);
  const outputIds = (outputs ?? []).map((row) => row.id as string);
  if (!outputIds.length) return new Set();
  const { data: pubs } = await admin
    .from("reel_output_publications")
    .select("zernio_post_id")
    .in("output_id", outputIds)
    .not("zernio_post_id", "is", null);
  return new Set((pubs ?? []).map((row) => String(row.zernio_post_id ?? "")).filter(Boolean));
}

/**
 * Снимает посты Zernio на слотах пользователя, которых нет в нашей базе
 * (например, остались после выключения автопилота, когда удаление в Zernio не прошло).
 */
export async function cancelOrphanedAutopilotPosts(p: {
  admin: SupabaseClient;
  userId: string;
  accountIds: string[];
  slotTimes: string[];
}): Promise<{ cancelled: number }> {
  let cancelled = 0;
  const { loadUserZernioKey } = await import("./zernio-key.server");
  const key = await loadUserZernioKey(p.userId, p.admin);
  if (!key || !p.accountIds.length) return { cancelled };
  try {
    const { listScheduledVideoPosts, deleteVideoPost } = await import("./zernio.server");
    const posts = await listScheduledVideoPosts(key);
    const keepPostIds = await knownZernioPostIds(p.admin, p.userId);
    const toDelete = unlinkedScheduledPostIds({
      posts,
      accountIds: new Set(p.accountIds),
      keepPostIds,
    });
    for (const id of toDelete) {
      const result = await deleteVideoPost(key, id);
      if (result === "ok" || result === "missing") cancelled += 1;
      else console.error("auto-schedule orphan cancel rejected", id);
    }
  } catch (err) {
    console.error("auto-schedule orphan cancel failed", err instanceof Error ? err.message : "error");
  }
  return { cancelled };
}

async function writeScheduleError(p: {
  admin: SupabaseClient;
  outputId: string;
  when: string;
  message: string;
  accounts: { platform: string; id: string }[];
}): Promise<void> {
  const error = shortPublishError(p.message);
  if (!error || !p.accounts.length) return;
  const incoming = p.accounts.map((account) => ({
    platform: account.platform as "instagram" | "tiktok",
    status: "none" as const,
    error,
    scheduledFor: p.when,
    zernioPostId: null,
    postUrl: null,
    accountId: account.id,
  }));
  try {
    const { upsertPublications } = await import("./publish-status.server");
    await upsertPublications(p.admin, p.outputId, incoming);
  } catch (err) {
    console.error("auto-schedule error write failed", p.outputId, err instanceof Error ? err.message : "error");
  }
}

/**
 * Единая проверка перед любой автопостановкой в Zernio: флаг автопилота включён
 * и условия открытия выполнены (loadAutopilotFlag). Не смогли проверить - не публикуем.
 * Без тумблера «Публиковать сам» (1.470, autopilot_auto_publish) автопилот расставляет ролики по слотам, но поста
 * в Zernio не создаёт - публикует человек сам. Через эту проверку идут и autoScheduleFreshOutputs, и scheduleSlottedAutopilotOutputs.
 */
export async function autopilotAllowsPublishing(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { loadAutopilotFlag } = await import("./gallery-autopilot.server");
  const flag = await loadAutopilotFlag(admin as never, userId);
  // 1.470: публикует только тот, кто сам включил «Публиковать сам» (autopilot_auto_publish). По умолчанию выключено у всех.
  return flag.available && flag.enabled && flag.autoPublish === true;
}

/**
 * Генерировать ли обложку автоматически в автопилоте:
 * только если у ролика ещё нет своей/сгенерированной обложки И включён тумблер «Генерировать обложку».
 */
export function shouldAutopilotGenerateCover(p: {
  existingCoverPath?: string | null | undefined;
  autopilotGenerateCover: boolean;
}): boolean {
  if (p.existingCoverPath && p.existingCoverPath.trim()) return false;
  return p.autopilotGenerateCover === true;
}

/** Читает настройку profiles.autopilot_generate_cover. Нет колонки или ошибка - выключено (false). */
async function loadAutopilotGenerateCover(admin: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await admin
      .from("profiles")
      .select("autopilot_generate_cover")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      if (!isMissingColumn(error)) console.error("autopilot generate cover read failed", error.message);
      return false;
    }
    return (data as { autopilot_generate_cover?: boolean | null } | null)?.autopilot_generate_cover === true;
  } catch {
    return false;
  }
}

/** Владелец или админ (user_features.is_admin): подписка для автопубликации не нужна. Не смогли проверить - нет. */
async function isAdminUser(admin: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await admin.from("user_features").select("is_admin").eq("user_id", userId).maybeSingle();
    if (error) return false;
    return (data as { is_admin?: boolean | null } | null)?.is_admin === true;
  } catch {
    return false;
  }
}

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
  // Только свой ключ человека (и у админа тоже), общий ключ сайта автопилот не использует (1.470).
  const { loadUserZernioKey } = await import("./zernio-key.server");
  const key = await loadUserZernioKey(p.userId, p.admin);
  if (!key) return { scheduled, skipped: p.outputIds.length };
  // Автопилот выключен или закрыт (autopilot_unlocked): ролики остаются в календаре, в Zernio не уходят.
  if (!(await autopilotAllowsPublishing(p.admin, p.userId))) return { scheduled, skipped: p.outputIds.length };
  // Автопилот публикации берёт только подтверждённые в «Цехе» ролики (0061).
  const { filterApprovedOutputIds } = await import("./reel-approval");
  const approvedIds = await filterApprovedOutputIds(p.admin, p.outputIds);
  skipped += p.outputIds.length - approvedIds.length;
  if (!approvedIds.length) return { scheduled, skipped };
  p = { ...p, outputIds: approvedIds };

  const { data: profile } = await p.admin
    .from("profiles")
    .select("subscription_status, subscription_expires_at, zernio_account_id, zernio_tiktok_account_id, brief_tone")
    .eq("user_id", p.userId)
    .maybeSingle();
  if (!hasActiveSubscription(profile ?? null) && !(await isAdminUser(p.admin, p.userId))) return { scheduled, skipped: p.outputIds.length };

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
  const { data: batches } = await p.admin.from("reel_batches").select("id, lang, kind, reel_style").in("id", batchIds);
  const batchById = new Map((batches ?? []).map((batch) => [batch.id as string, batch]));
  // Автопилот публикует только сценарные ролики с описанием (не простые и не «Нарезку»).
  const autoEligible = eligible.filter((row) => {
    const b = batchById.get(row.batch_id);
    return isAutopilotScriptedOutput({
      kind: b?.kind as string | null | undefined,
      reelStyle: b?.reel_style as string | null | undefined,
      caption: captionColumn ? row.caption ?? null : null,
    });
  });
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
  const hasInstagram = allAccounts.some((account) => account.platform === "instagram");
  const accountReels = hasInstagram ? (await loadReelsSetting(p.admin, p.userId)).setting : null;
  // Свой выбор ролика (1.183: режим и музыка в «Цехе») перекрывает общие значения аккаунта.
  const { loadVideoOptions } = await import("./video-options.server");
  const videoOptions = await loadVideoOptions(p.admin, autoEligible.map((r) => ({ id: r.id, batch_id: r.batch_id, sequence: r.sequence })));
  const { loadAutopilotMusic, resolveAutopilotPublishMusic } = await import("./autopilot-music.server");
  const musicSetting = (await loadAutopilotMusic(p.admin, p.userId)).setting;
  const publishTone = profile?.brief_tone === "vy" ? ("vy" as const) : ("ty" as const);
  const autopilotGenerateCover = await loadAutopilotGenerateCover(p.admin, p.userId);
  // Разнообразие музыки (0050): помним последние треки человека, не повторяем их подряд.
  const anyTrending =
    musicSetting.mode === "trending" ||
    autoEligible.some((r) => videoOptions.get(r.id)?.music === "trending");
  const musicHistory = anyTrending ? await loadMusicHistory(p.admin, p.userId) : null;
  let history = musicHistory?.history ?? [];
  const historyBefore = history;
  const musicCatalog: MusicCatalogCache = {};
  const moodQuery = pickMoodQuery(
    musicMoodQueries(musicHistory?.niche ?? null),
    Math.floor(Date.now() / 86_400_000),
  );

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
    const { data: signed, error: signError } = await p.admin.storage.from("reel-ready-videos").createSignedUrl(row.object_path, ttl);
    if (!signed?.signedUrl) {
      console.error("auto-schedule signed url failed", row.id, signError?.message ?? "no url");
      await writeScheduleError({
        admin: p.admin,
        outputId: row.id,
        when,
        message: signError?.message || "signed url failed",
        accounts: allAccounts.map((acc) => ({ platform: acc.platform, id: acc.id })),
      });
      skipped += 1;
      continue;
    }
    const batch = batchById.get(row.batch_id);
    const batchAssets = assetsByBatch.get(row.batch_id);
    const lang: HookLang = batch?.lang === "en" ? "en" : "ru";
    try {
      const own = videoOptions.get(row.id) ?? null;
      const rowPlan = accountReels ? instagramPlan(...((c) => [c.mode, c.graduation] as const)(effectiveMode(own, accountReels))) : null;
      const instagramTrial = rowPlan?.trial;
      const music = await resolveAutopilotPublishMusic({
        key,
        // Загруженный MP4 с оригинальным звуком выходит со своей дорожкой, без трендовой музыки.
        setting: keepsOriginalSound(isReadyUploadPath(row.object_path), own)
          ? { ...musicSetting, mode: "none" as const }
          : musicSettingFor(own, musicSetting),
        instagramAccountId: ids.instagram ?? null,
        tiktokAccountId: ids.tiktok ?? null,
        index: musicIndex,
        ...(musicHistory
          ? {
              recent: { instagram: recentMusicIds(history, "instagram"), tiktok: recentMusicIds(history, "tiktok") },
              seed: musicSeed(row.id),
              mood: moodQuery,
              catalog: musicCatalog,
            }
          : {}),
      });
      musicIndex += 1;
      if (musicHistory && music.picked) {
        const at = new Date().toISOString();
        history = pushMusicHistory(history, [
          ...(music.picked.instagram ? [{ id: music.picked.instagram, platform: "instagram" as const, at }] : []),
          ...(music.picked.tiktok ? [{ id: music.picked.tiktok, platform: "tiktok" as const, at }] : []),
        ]);
      }
      const caption = displayReelCaption(
        row.hook_text,
        captionWord(row.hook_text, batchAssets?.[(row.sequence ?? 1) - 1]?.code_word),
        captionColumn ? row.caption ?? null : null,
        lang,
        publishTone,
        assetRewardAt(batchAssets, row.sequence ?? 1),
        reelCaptionFallback(batch?.kind, row.hook_text),
      );
      // Обложка: если человек уже сгенерировал/загрузил её заранее - используем её.
      // Автоматически генерируем обложку ТОЛЬКО в автопилоте при включённом тумблере «Генерировать обложку».
      let signedCoverUrl: string | undefined;
      const { data: coverRow, error: coverErr } = await p.admin
        .from("reel_batch_outputs")
        .select("cover_path")
        .eq("id", row.id)
        .maybeSingle();
      const existingCoverPath = !coverErr
        ? ((coverRow as { cover_path?: string | null } | null)?.cover_path ?? null)
        : null;
      if (existingCoverPath) {
        const { COVER_BUCKET } = await import("./reel-cover");
        const { data: signedCover } = await p.admin.storage
          .from(COVER_BUCKET)
          .createSignedUrl(existingCoverPath, ttl);
        if (signedCover?.signedUrl) signedCoverUrl = signedCover.signedUrl;
      } else if (!coverErr && shouldAutopilotGenerateCover({ existingCoverPath, autopilotGenerateCover })) {
        const { buildDefaultCoverPrompt } = await import("./reel-cover");
        const { generateAndSaveReelCover } = await import("./reel-cover.server");
        const generated = await generateAndSaveReelCover({
          admin: p.admin,
          userId: p.userId,
          outputId: row.id,
          prompt: buildDefaultCoverPrompt(caption, row.hook_text),
          signedTtl: ttl,
        });
        if (generated.ok) {
          signedCoverUrl = generated.coverUrl;
        } else {
          console.warn("auto-schedule cover generation skipped", row.id, generated.error);
        }
      }
      let rowPubs = byOutput.get(row.id) ?? [];
      let anyOk = false;
      // В одном посте Zernio - не больше одного аккаунта каждой сети (статистика по аккаунтам).
      for (const [index, group] of groups.entries()) {
        const accounts = group.map((acc) => ({ platform: acc.platform, id: acc.id }));
        try {
          const post = await createVideoPost(key, {
            accounts,
            videoUrl: signed.signedUrl,
            ...(signedCoverUrl ? { coverUrl: signedCoverUrl } : {}),
            caption,
            scheduledFor: when,
            instagramTrial: accounts.some((acc) => acc.platform === "instagram") ? instagramTrial : undefined,
            ...(rowPlan?.shareToFeed === false && accounts.some((acc) => acc.platform === "instagram")
              ? { instagramShareToFeed: false as const }
              : {}),
            ...(music.instagramAudio ? { instagramAudio: music.instagramAudio } : {}),
            ...(music.tiktokAudio ? { tiktokAudio: music.tiktokAudio } : {}),
            idempotencyKey: publishIdempotencyKey(
              row.id,
              when,
              accounts.map((account) => account.platform),
              music.instagramAudio?.audioId ?? music.tiktokAudio?.musicSoundId ?? null,
              instagramTrial?.graduationStrategy ?? null,
              group.filter((acc) => !acc.primary).map((acc) => acc.id),
              Boolean(rowPlan && accounts.some((acc) => acc.platform === "instagram") && planKeyPart(rowPlan)),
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
          const message = err instanceof Error ? err.message : "error";
          console.error("auto-schedule zernio failed", row.id, message);
          await writeScheduleError({
            admin: p.admin,
            outputId: row.id,
            when,
            message,
            accounts,
          });
        }
      }
      if (anyOk) {
        scheduled += 1;
        // Метка «поставил автопилот» (0096): выключение снимает только такие посты, ручные не трогает.
        const { error: markError } = await p.admin
          .from("reel_batch_outputs")
          .update({ autopilot_scheduled: true } as never)
          .eq("id", row.id);
        if (markError && !isMissingColumn(markError)) console.error("auto-schedule mark failed", row.id, markError.message);
      } else skipped += 1;
    } catch (err) {
      // Не пишем failed: слот останется, повтор на следующей загрузке кабинета.
      const message = err instanceof Error ? err.message : "error";
      console.error("auto-schedule zernio failed", row.id, message);
      await writeScheduleError({
        admin: p.admin,
        outputId: row.id,
        when,
        message,
        accounts: allAccounts.map((acc) => ({ platform: acc.platform, id: acc.id })),
      });
      skipped += 1;
    }
  }
  if (musicHistory && history !== historyBefore) await saveMusicHistory(p.admin, p.userId, history);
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
  if (!(await autopilotAllowsPublishing(p.admin, p.userId))) return { scheduled: 0, skipped: 0 };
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
  const rows = (outputs ?? []) as SlottedOutput[];
  // 1.470: «сирот» в Zernio (посты на аккаунтах человека, которых нет в нашей базе) больше не удаляем:
  // со своим ключом это могли бы быть посты, которые человек поставил сам вне xReels. cancelOrphanedAutopilotPosts оставлена.
  const pick = slottedOutputsToSchedule(rows, cuts);
  if (!pick.length) return { scheduled: 0, skipped: 0 };
  return autoScheduleFreshOutputs({ admin: p.admin, userId: p.userId, outputIds: pick });
}
