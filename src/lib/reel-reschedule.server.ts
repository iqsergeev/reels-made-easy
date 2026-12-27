/**
 * Перенос ролика в «Медиаплане» на любую дату и время (1.668), в том числе дополнительным
 * роликом на день, где три стандартных слота уже заняты, и в том числе ролика, который уже
 * стоит в отложенной публикации сети (загруженный MP4 встаёт туда сразу).
 *
 * Отложенный пост переносим так: сначала ставим новый пост на новое время с теми же аккаунтами,
 * режимом Reels и звуком, потом снимаем старый. Если новый пост не встал, старый остаётся как был.
 * Описание, video_options (режим, звук) и файл не меняются.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  effectiveMode,
  instagramPlan,
  isReadyUploadPath,
  keepsOriginalSound,
  musicSettingFor,
  planKeyPart,
} from "./video-mode";
import {
  aggregatePublishStatus,
  publicationsFromZernioPost,
  replacePublications,
  type PlatformPublication,
} from "./publish-status";
import { publishIdempotencyKey, isPublishNetwork, type PublishNetwork } from "./publish-targets";

export type RescheduleError = "notFound" | "locked" | "past" | "busy" | "publish" | "save";
export type RescheduleResult =
  { ok: true; scheduledFor: string; publishStatus: string } | { ok: false; error: RescheduleError };

export function validRescheduleTime(iso: string, now = Date.now()): boolean {
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= now + 60_000 && t <= now + 90 * 86400000;
}

type OutputRow = {
  id: string;
  batch_id: string;
  sequence: number | null;
  object_path: string;
  publish_status: string;
  scheduled_for: string | null;
  caption: string | null;
  hook_text: string | null;
  zernio_post_id?: string | null;
  cover_path?: string | null;
};

export async function rescheduleReelOutput(p: {
  userId: string;
  outputId: string;
  scheduledFor: string;
  now?: number;
}): Promise<RescheduleResult> {
  const now = p.now ?? Date.now();
  if (!validRescheduleTime(p.scheduledFor, now)) return { ok: false, error: "past" };
  const nextIso = new Date(p.scheduledFor).toISOString();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as unknown as SupabaseClient;

  const { data: batches } = await admin
    .from("reel_batches")
    .select("id, lang, kind")
    .eq("user_id", p.userId);
  const own = (batches ?? []) as { id: string; lang: string | null; kind: string | null }[];
  if (!own.length) return { ok: false, error: "notFound" };
  const { data: rowData } = await admin
    .from("reel_batch_outputs")
    .select("*" as never)
    .eq("id", p.outputId)
    .in(
      "batch_id",
      own.map((b) => b.id),
    )
    .maybeSingle();
  const row = rowData as unknown as OutputRow | null;
  if (!row) return { ok: false, error: "notFound" };
  if (row.publish_status === "published" || row.publish_status === "publishing")
    return { ok: false, error: "locked" };

  // То же самое время у другого ролика этого человека на том же аккаунте занимать нельзя; другой день и любое свободное время - можно.
  // Одно и то же время можно занять на разных аккаунтах (1.671); внутри одного аккаунта - нельзя.
  // Ролик без известных аккаунтов (общий слот) конфликтует с любым роликом на это время.
  const nextMs = Date.parse(nextIso);
  const { loadBusySlots, loadOutputAccounts } = await import("./account-time-conflict.server");
  const { hasAccountTimeConflict } = await import("./account-time-conflict");
  const others = await loadBusySlots(
    admin,
    own.map((b) => b.id),
    row.id,
  );
  const ownAccounts = await loadOutputAccounts(admin, row.id);
  if (hasAccountTimeConflict({ at: nextIso, accounts: ownAccounts, busy: others }))
    return { ok: false, error: "busy" };

  const { loadPublications, upsertPublications } = await import("./publish-status.server");
  const currentPubs = (await loadPublications(admin as never, [row.id])).byOutput.get(row.id) ?? [];
  if (currentPubs.some((pub) => pub.status === "publishing" || pub.status === "published"))
    return { ok: false, error: "locked" };
  const queued = currentPubs.filter((pub) => pub.status === "scheduled");
  const wasQueued = row.publish_status === "scheduled" || queued.length > 0;

  if (!wasQueued) {
    const { error } = await admin
      .from("reel_batch_outputs")
      .update({ scheduled_for: nextIso } as never)
      .eq("id", row.id)
      .neq("publish_status", "scheduled")
      .neq("publish_status", "published");
    if (error) {
      console.error("reel reschedule save failed", error.message);
      return { ok: false, error: "save" };
    }
    return { ok: true, scheduledFor: nextIso, publishStatus: row.publish_status };
  }

  const { zernioKeyOf } = await import("./zernio-key.server");
  const key = await zernioKeyOf(p.userId);
  if (!key) return { ok: false, error: "publish" };
  const { createVideoPost, deleteVideoPost } = await import("./zernio.server");

  const oldPostIds = [
    ...new Set(
      [...queued.map((q) => q.zernioPostId), row.zernio_post_id].filter((id): id is string =>
        Boolean(id),
      ),
    ),
  ];

  // Аккаунты, на которые стоял отложенный пост.
  const { loadOwnPublishAccounts } = await import("./social-accounts.server");
  const accounts = (await loadOwnPublishAccounts(admin as never, p.userId)).accounts;
  type Target = { platform: PublishNetwork; id: string; primary: boolean };
  const targets: Target[] = [];
  for (const pub of queued) {
    if (!isPublishNetwork(pub.platform)) continue;
    const acc =
      (pub.accountId ? accounts.find((a) => a.id === pub.accountId) : undefined) ??
      accounts.find((a) => a.platform === pub.platform && a.primary) ??
      accounts.find((a) => a.platform === pub.platform);
    if (acc && !targets.some((t) => t.id === acc.id))
      targets.push({ platform: pub.platform, id: acc.id, primary: Boolean(acc.primary) });
  }
  if (!targets.length) return { ok: false, error: "publish" };

  const batch = own.find((b) => b.id === row.batch_id);
  const { displayReelCaption, assetRewardAt } = await import("./calendar-caption");
  const { captionWord } = await import("./hook-text");
  const { data: assets } = await admin
    .from("reel_batch_assets")
    .select("code_word, code_word_reward" as never)
    .eq("batch_id", row.batch_id)
    .order("created_at")
    .order("id");
  const assetWords = (assets ?? []) as unknown as {
    code_word: string | null;
    code_word_reward?: string | null;
  }[];
  const { data: brief } = await admin
    .from("profiles")
    .select("brief_tone")
    .eq("user_id", p.userId)
    .maybeSingle();
  const lang = batch?.lang === "en" ? "en" : "ru";
  const tone = (brief as { brief_tone?: string | null } | null)?.brief_tone === "vy" ? "vy" : "ty";
  const seq = row.sequence ?? 1;
  const caption = displayReelCaption(
    row.hook_text ?? "",
    captionWord(row.hook_text ?? "", assetWords[seq - 1]?.code_word),
    row.caption,
    lang,
    tone,
    assetRewardAt(assetWords as never, seq),
  );

  const { loadVideoOptions } = await import("./video-options.server");
  const options =
    (
      await loadVideoOptions(admin, [
        { id: row.id, batch_id: row.batch_id, sequence: row.sequence },
      ])
    ).get(row.id) ?? null;
  const hasInstagram = targets.some((t) => t.platform === "instagram");
  let plan: ReturnType<typeof instagramPlan> | null = null;
  if (hasInstagram) {
    const { loadReelsSetting } = await import("./instagram-trial.server");
    const accountReels = (await loadReelsSetting(admin as never, p.userId)).setting;
    plan = instagramPlan(
      ...((c) => [c.mode, c.graduation] as const)(effectiveMode(options, accountReels)),
    );
  }
  const readyUpload = isReadyUploadPath(row.object_path);
  let rowMusic: { instagramAudio?: unknown; tiktokAudio?: unknown } = {};
  if (options?.music === "trending" && !keepsOriginalSound(readyUpload, options)) {
    const { loadAutopilotMusic, resolveAutopilotPublishMusic } =
      await import("./autopilot-music.server");
    const accountMusic = (await loadAutopilotMusic(admin as never, p.userId)).setting;
    try {
      rowMusic = await resolveAutopilotPublishMusic({
        key,
        setting: musicSettingFor(options, accountMusic),
        instagramAccountId: targets.find((t) => t.platform === "instagram")?.id ?? null,
        tiktokAccountId: targets.find((t) => t.platform === "tiktok")?.id ?? null,
        index: 0,
      });
    } catch (e) {
      console.error("reel reschedule music failed", e instanceof Error ? e.message : "error");
    }
  }

  const ttl = Math.ceil((nextMs - now) / 1000) + 86400;
  const { data: signed } = await admin.storage
    .from("reel-ready-videos")
    .createSignedUrl(row.object_path, ttl);
  if (!signed?.signedUrl) return { ok: false, error: "publish" };
  let coverUrl: string | undefined;
  if (row.cover_path) {
    const { COVER_BUCKET } = await import("./reel-cover");
    const { data: signedCover } = await admin.storage
      .from(COVER_BUCKET)
      .createSignedUrl(row.cover_path, ttl);
    if (signedCover?.signedUrl) coverUrl = signedCover.signedUrl;
  }

  const { splitIntoPosts } = await import("./social-accounts");
  const groups = splitIntoPosts(targets as never) as unknown as Target[][];
  const created: {
    id: string;
    group: Target[];
    post: Awaited<ReturnType<typeof createVideoPost>>;
  }[] = [];
  try {
    for (const group of groups) {
      const instagramAudio = rowMusic.instagramAudio as Parameters<
        typeof createVideoPost
      >[1]["instagramAudio"];
      const post = await createVideoPost(key, {
        accounts: group.map((acc) => ({ platform: acc.platform, id: acc.id })),
        videoUrl: signed.signedUrl,
        ...(coverUrl ? { coverUrl } : {}),
        caption,
        scheduledFor: nextIso,
        instagramAudio,
        instagramTrial: group.some((a) => a.platform === "instagram") ? plan?.trial : undefined,
        ...(plan?.shareToFeed === false && group.some((a) => a.platform === "instagram")
          ? { instagramShareToFeed: false as const }
          : {}),
        ...(rowMusic.tiktokAudio ? { tiktokAudio: rowMusic.tiktokAudio as never } : {}),
        idempotencyKey:
          publishIdempotencyKey(
            row.id,
            nextIso,
            group.map((a) => a.platform),
            (instagramAudio && group.some((a) => a.platform === "instagram")
              ? instagramAudio.audioId
              : null) ?? null,
            plan?.trial && group.some((a) => a.platform === "instagram")
              ? plan.trial.graduationStrategy
              : null,
            group.filter((acc) => !acc.primary).map((acc) => acc.id),
            Boolean(plan && group.some((a) => a.platform === "instagram") && planKeyPart(plan)),
          ) + `-mv${Date.now().toString(36)}`,
      });
      created.push({ id: post.id, group, post });
    }
  } catch (e) {
    console.error(
      "reel reschedule create failed",
      row.id,
      e instanceof Error ? e.message : "error",
    );
    for (const c of created) await deleteVideoPost(key, c.id).catch(() => undefined);
    return { ok: false, error: "publish" };
  }

  // Новый пост стоит: снимаем старые. Если старый снять не удалось, убираем новый, чтобы не вышло дважды.
  let cancelled = true;
  for (const postId of oldPostIds) {
    if (created.some((c) => c.id === postId)) continue;
    const result = await deleteVideoPost(key, postId);
    if (result === "rejected") {
      cancelled = false;
      break;
    }
  }
  if (!cancelled) {
    for (const c of created) await deleteVideoPost(key, c.id).catch(() => undefined);
    return { ok: false, error: "publish" };
  }

  // Старые строки «в очереди» убираем: у нового поста может быть другой ключ аккаунта.
  await admin
    .from("reel_output_publications")
    .delete()
    .eq("output_id", row.id)
    .eq("status", "scheduled");
  let pubs: PlatformPublication[] = currentPubs.filter((pub) => pub.status !== "scheduled");
  for (const c of created) {
    let incoming = publicationsFromZernioPost({
      _id: c.post.id,
      status: c.post.status,
      scheduledFor: c.post.scheduledFor ?? nextIso,
      platforms: c.post.platforms,
    }).map((pub) => ({
      ...pub,
      status: pub.status === "published" ? pub.status : ("scheduled" as const),
      scheduledFor: nextIso,
    }));
    if (!incoming.length) {
      incoming = c.group.map((acc) => ({
        platform: acc.platform,
        status: "scheduled" as const,
        scheduledFor: nextIso,
        zernioPostId: c.id,
        postUrl: null,
        error: null,
        accountId: acc.id,
      }));
    }
    pubs = replacePublications(pubs, incoming);
    await upsertPublications(admin as never, row.id, incoming);
  }
  const { error: saveError } = await admin
    .from("reel_batch_outputs")
    .update({
      scheduled_for: nextIso,
      publish_status: aggregatePublishStatus(pubs),
      ...(created[0] ? { zernio_post_id: created[0].id } : {}),
    } as never)
    .eq("id", row.id);
  if (saveError) {
    console.error("reel reschedule save failed", saveError.message);
    return { ok: false, error: "save" };
  }
  return { ok: true, scheduledFor: nextIso, publishStatus: aggregatePublishStatus(pubs) };
}
