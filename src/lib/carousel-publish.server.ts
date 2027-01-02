/**
 * Серверная публикация каруселей (ручная и через автопилот/Медиаплан):
 * 1) Рендерит слайды в PNG (renderDocAllSlidesPng) и загружает в Supabase Storage (generated-content).
 * 2) Создаёт пост в публикаторе (createCarouselPost) с массивом mediaItems (type: "image").
 * 3) Сохраняет статус публикации в generated_content.params (без миграции БД).
 * 4) Обрабатывает запланированные карусели в фоновом тике автопилота и синхронизирует статусы.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseDoc, type CarouselDoc } from "./carousel";
import { importedSlidePaths } from "./carousel-import";
import type { CarouselAspect } from "./carousel-satori.server";
import { GENERATED_BUCKET } from "./content-generation.server";
import {
  CAROUSEL_MAX_PUBLISH_SLIDES,
  readCarouselPublishMeta,
  summarizeCarouselPublishStatus,
  writeCarouselPublishMeta,
  type CarouselPublishAccountOption,
  type CarouselPublicationEntry,
  type CarouselPublishStatus,
  type SerializableParams,
} from "./carousel-publish";
import { PUBLISH_NETWORKS, type PublishNetwork } from "./publish-targets";
import { accountCovered } from "./account-addons";
import { hasActiveSubscription } from "./subscription";
import type { ZernioCreatedPost } from "./zernio.server";

export type RenderedCarouselSlides = {
  paths: string[];
  urls: string[];
};

export type CarouselPublishDeps = {
  loadUserKey?: (userId: string, admin: SupabaseClient) => Promise<string | null>;
  loadAccounts?: (admin: SupabaseClient, userId: string) => Promise<CarouselPublishAccountOption[]>;
  renderAndUpload?: (
    admin: SupabaseClient,
    userId: string,
    contentId: string,
    doc: CarouselDoc,
    options: { aspect?: CarouselAspect; ttlSeconds: number },
  ) => Promise<RenderedCarouselSlides>;
  createPost?: (
    key: string,
    p: {
      accounts: { id: string; platform: string }[];
      imageUrls: string[];
      caption: string;
      scheduledFor?: string | undefined;
      idempotencyKey: string;
    },
  ) => Promise<ZernioCreatedPost>;
  deletePost?: (key: string, postId: string) => Promise<"ok" | "missing" | "rejected">;
  getPost?: (key: string, postId: string) => Promise<ZernioCreatedPost | null>;
  nowMs?: () => number;
};

/** Читает фоновые изображения AI-карусели из generated-content как data: URL для рендера. */
async function loadCarouselBackgroundDataUrls(
  admin: SupabaseClient,
  userId: string,
  doc: CarouselDoc,
): Promise<(string | null)[]> {
  if (doc.format !== "ai" || !doc.bgIds.length) {
    return doc.slides.map(() => null);
  }
  const uniqueIds = [...new Set(doc.bgIds.filter((id): id is string => Boolean(id)))];
  if (!uniqueIds.length) return doc.slides.map(() => null);
  const { data } = await admin
    .from("generated_content")
    .select("id, status, file_path")
    .in("id", uniqueIds)
    .eq("user_id", userId);
  const byId = new Map(
    ((data ?? []) as Array<{ id: string; status: string; file_path: string | null }>).map((r) => [r.id, r]),
  );

  return Promise.all(
    doc.slides.map(async (_, idx) => {
      const bgId = doc.bgIds[idx];
      if (!bgId) return null;
      const row = byId.get(bgId);
      if (!row || row.status !== "ready" || !row.file_path) return null;
      const { data: blob, error } = await admin.storage.from(GENERATED_BUCKET).download(row.file_path);
      if (error || !blob) return null;
      const buf = Buffer.from(await blob.arrayBuffer());
      const mime = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
      return `data:${mime};base64,${buf.toString("base64")}`;
    }),
  );
}

/** Импортированная карусель: подписывает исходные слайды без перерисовки (порядок сохраняется). */
export async function signImportedCarouselSlidePaths(
  admin: SupabaseClient,
  paths: string[],
  ttlSeconds: number,
): Promise<RenderedCarouselSlides> {
  const ttl = Math.max(3600, Math.floor(ttlSeconds));
  const { data, error } = await admin.storage.from(GENERATED_BUCKET).createSignedUrls(paths, ttl);
  if (error) throw new Error("Imported slides sign failed: " + error.message);
  const byPath = new Map<string, string>();
  for (const d of data ?? []) if (d.path && d.signedUrl) byPath.set(d.path, d.signedUrl);
  const urls = paths.map((path) => {
    const url = byPath.get(path);
    if (!url) throw new Error("Imported slide missing: " + path);
    return url;
  });
  return { paths: [...paths], urls };
}

/**
 * Рендерит все слайды карусели в PNG, загружает в бакет generated-content
 * и возвращает подписанные URL с достаточным TTL для публикации.
 */
export async function renderAndUploadCarouselSlides(
  admin: SupabaseClient,
  userId: string,
  contentId: string,
  doc: CarouselDoc,
  options: { aspect?: CarouselAspect; ttlSeconds?: number; backgrounds?: (string | null)[] } = {},
): Promise<RenderedCarouselSlides> {
  const slides = doc.slides.slice(0, CAROUSEL_MAX_PUBLISH_SLIDES);
  if (!slides.length) {
    throw new Error("Carousel has no slides");
  }
  const trimmedDoc: CarouselDoc = {
    ...doc,
    slides,
    bgIds: doc.bgIds.slice(0, slides.length),
  };
  const backgrounds = options.backgrounds ?? (await loadCarouselBackgroundDataUrls(admin, userId, trimmedDoc));
  const { renderDocAllSlidesPng } = await import("./carousel-satori.server");
  const rendered = await renderDocAllSlidesPng(trimmedDoc, {
    aspect: options.aspect ?? "3:4",
    backgrounds,
  });

  const ttl = Math.max(3600, Math.floor(options.ttlSeconds ?? 3600));
  const paths: string[] = [];
  const urls: string[] = [];

  for (let i = 0; i < rendered.length; i++) {
    const item = rendered[i];
    if (!item) throw new Error(`Missing rendered slide ${i + 1}`);
    const path = `${userId}/carousel-slides/${contentId}/slide-${String(i + 1).padStart(2, "0")}.png`;
    const { error: uploadError } = await admin.storage.from(GENERATED_BUCKET).upload(path, item.png, {
      contentType: "image/png",
      upsert: true,
    });
    if (uploadError) {
      throw new Error(`Slide ${i + 1} upload failed: ${uploadError.message}`);
    }
    const { data: signed, error: signError } = await admin.storage
      .from(GENERATED_BUCKET)
      .createSignedUrl(path, ttl);
    if (signError || !signed?.signedUrl) {
      throw new Error(`Slide ${i + 1} sign failed: ${signError?.message ?? "no url"}`);
    }
    paths.push(path);
    urls.push(signed.signedUrl);
  }

  return { paths, urls };
}

/** Список подключённых аккаунтов пользователя для публикации каруселей + наличие ключа. */
export async function loadCarouselPublishAccounts(
  admin: SupabaseClient,
  userId: string,
): Promise<{ hasKey: boolean; accounts: CarouselPublishAccountOption[] }> {
  const { loadUserZernioKey } = await import("./zernio-key.server");
  const key = await loadUserZernioKey(userId, admin);
  const { loadOwnPublishAccounts } = await import("./social-accounts.server");
  const own = (await loadOwnPublishAccounts(admin, userId)).accounts;
  if (!own.length) {
    return { hasKey: Boolean(key), accounts: [] };
  }
  const primaryOf = (network: PublishNetwork) =>
    own.find((acc) => acc.platform === network && acc.primary)?.id ?? null;
  const { loadPublishAccess } = await import("./account-addons.server");
  const access = await loadPublishAccess(
    admin,
    userId,
    {
      instagram: primaryOf("instagram"),
      tiktok: primaryOf("tiktok"),
      facebook: primaryOf("facebook"),
    },
    undefined,
    own.map((acc) => acc.id),
  );
  return {
    hasKey: Boolean(key),
    accounts: own.map((acc) => ({
      id: acc.id,
      platform: acc.platform,
      username: acc.username,
      primary: Boolean(acc.primary),
      autopilot: acc.autopilot,
      covered: accountCovered(access, acc.id),
    })),
  };
}

function normalizeEntryStatus(
  rawStatus: string | undefined,
  postStatus: string,
  scheduledFor: string | null,
  hasError: boolean,
): CarouselPublicationEntry["status"] {
  const s = (rawStatus || postStatus || "").toLowerCase();
  if (s === "published" || s === "posted" || s === "completed" || s === "success") return "published";
  if (s === "failed" || s === "error" || hasError) return "failed";
  if (s === "publishing" || s === "processing" || s === "in_progress") return "publishing";
  if (s === "scheduled" || scheduledFor) return "scheduled";
  return "publishing";
}

/** Приводит ответ публикатора к единому списку статусов по аккаунтам. */
export function mapPostToCarouselEntries(
  post: ZernioCreatedPost,
  targets: readonly { id: string; platform: PublishNetwork; username?: string | null | undefined }[],
  scheduledFor: string | null,
): {
  entries: CarouselPublicationEntry[];
  status: CarouselPublishStatus;
  publishedAt: string | null;
  error: string | null;
} {
  const entries: CarouselPublicationEntry[] = targets.map((target) => {
    const matched =
      post.platforms.find(
        (p) =>
          (typeof p.accountId === "string" && p.accountId === target.id) ||
          (p.platform === target.platform && targets.filter((t) => t.platform === target.platform).length === 1),
      ) ?? null;
    const errText = matched?.errorMessage ? String(matched.errorMessage).slice(0, 240) : null;
    const st = normalizeEntryStatus(matched?.status, post.status, matched?.scheduledFor ?? scheduledFor, Boolean(errText));
    return {
      platform: target.platform,
      accountId: target.id,
      username: target.username ?? null,
      status: st,
      zernioPostId: post.id,
      platformPostUrl: matched?.platformPostUrl ?? null,
      scheduledFor: matched?.scheduledFor ?? post.scheduledFor ?? scheduledFor,
      publishedAt: matched?.publishedAt ?? (st === "published" ? new Date().toISOString() : null),
      error: errText,
    };
  });
  const status = summarizeCarouselPublishStatus(entries);
  const publishedTimes = entries
    .map((e) => e.publishedAt)
    .filter((v): v is string => Boolean(v))
    .sort();
  const publishedAt = publishedTimes.length ? publishedTimes[publishedTimes.length - 1]! : null;
  const firstError = entries.find((e) => e.error)?.error ?? null;
  return { entries, status, publishedAt, error: firstError };
}

export type PublishCarouselResult =
  | {
      ok: true;
      status: CarouselPublishStatus;
      postId: string;
      scheduledFor: string | null;
      publications: CarouselPublicationEntry[];
      params: SerializableParams;
    }
  | {
      ok: false;
      error:
        | "not_found"
        | "not_carousel"
        | "no_slides"
        | "no_key"
        | "no_accounts"
        | "addon_required"
        | "invalid_schedule"
        | "cancel_failed"
        | "publish_failed";
      message?: string;
    };

/**
 * Публикует или планирует карусель пользователя.
 * mode = "now" -> публикует сразу (отменяя прежний запланированный пост, если он был).
 * mode = "schedule" -> планирует на scheduledFor (ISO) и сохраняет mediaplan_at.
 */
export async function publishCarouselItem(p: {
  admin: SupabaseClient;
  userId: string;
  contentId: string;
  mode: "now" | "schedule";
  scheduledFor?: string | null | undefined;
  accountIds?: string[] | undefined;
  caption?: string | undefined;
  aspect?: CarouselAspect | undefined;
  autopublish?: boolean | undefined;
  deps?: CarouselPublishDeps | undefined;
}): Promise<PublishCarouselResult> {
  const nowMs = p.deps?.nowMs ? p.deps.nowMs() : Date.now();
  const { data: row, error: loadErr } = await p.admin
    .from("generated_content")
    .select("id, kind, status, prompt, params")
    .eq("id", p.contentId)
    .eq("user_id", p.userId)
    .maybeSingle();

  if (loadErr || !row) return { ok: false, error: "not_found" };
  const r = row as { id: string; kind: string; status: string; prompt: string; params: unknown };
  if (r.kind !== "carousel") return { ok: false, error: "not_carousel" };

  const baseParams =
    r.params && typeof r.params === "object" && !Array.isArray(r.params)
      ? { ...(r.params as Record<string, unknown>) }
      : {};
  const doc = parseDoc(baseParams["carousel"]);
  // Импортированная готовая карусель (XR-CAR-014): слайды уже лежат в хранилище как есть.
  const importedPaths = importedSlidePaths(baseParams).filter((path) => path.startsWith(p.userId + "/"));
  if (!importedPaths.length && (!doc || !doc.slides.length)) return { ok: false, error: "no_slides" };

  let scheduledIso: string | null = null;
  if (p.mode === "schedule") {
    const raw = p.scheduledFor ?? null;
    if (!raw || Number.isNaN(Date.parse(raw)) || Date.parse(raw) <= nowMs + 60_000) {
      return { ok: false, error: "invalid_schedule" };
    }
    scheduledIso = new Date(raw).toISOString();
  }

  const key = p.deps?.loadUserKey
    ? await p.deps.loadUserKey(p.userId, p.admin)
    : await (await import("./zernio-key.server")).loadUserZernioKey(p.userId, p.admin);
  if (!key) return { ok: false, error: "no_key" };

  const allAccounts = p.deps?.loadAccounts
    ? await p.deps.loadAccounts(p.admin, p.userId)
    : (await loadCarouselPublishAccounts(p.admin, p.userId)).accounts;

  if (!allAccounts.length) return { ok: false, error: "no_accounts" };

  const requestedIds = p.accountIds?.filter(Boolean) ?? [];
  const picked = requestedIds.length
    ? allAccounts.filter((a) => requestedIds.includes(a.id))
    : allAccounts.filter((a) => a.primary || a.autopilot);
  const finalPicked = picked.length ? picked : allAccounts;
  const covered = finalPicked.filter((a) => a.covered);
  if (!covered.length) return { ok: false, error: "addon_required" };

  const existingMeta = readCarouselPublishMeta(baseParams);
  // При немедленной публикации или перепланировании снимаем старый отложенный пост, чтобы не вышел дубль.
  if (existingMeta.zernioPostId && (existingMeta.status === "scheduled" || existingMeta.status === "failed")) {
    const delFn =
      p.deps?.deletePost ?? (await import("./zernio.server")).deleteVideoPost;
    const cancelRes = await delFn(key, existingMeta.zernioPostId);
    if (cancelRes === "rejected") {
      return { ok: false, error: "cancel_failed" };
    }
  }

  const ttlSeconds = scheduledIso
    ? Math.max(3600, Math.ceil((Date.parse(scheduledIso) - nowMs) / 1000) + 86400)
    : 3600;

  let uploaded: RenderedCarouselSlides;
  try {
    if (importedPaths.length) {
      uploaded = await signImportedCarouselSlidePaths(p.admin, importedPaths, ttlSeconds);
    } else {
      const renderFn = p.deps?.renderAndUpload ?? renderAndUploadCarouselSlides;
      uploaded = await renderFn(p.admin, p.userId, p.contentId, doc!, {
        aspect: p.aspect ?? "3:4",
        ttlSeconds,
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : "render_failed";
    const failedParams = writeCarouselPublishMeta(baseParams, {
      status: "failed",
      error: "Не удалось подготовить слайды к публикации. Попробуй ещё раз.",
    });
    await p.admin
      .from("generated_content")
      .update({ params: failedParams as never })
      .eq("id", p.contentId)
      .eq("user_id", p.userId);
    return { ok: false, error: "publish_failed", message: msg };
  }

  const caption = (p.caption ?? existingMeta.caption ?? doc?.caption ?? doc?.slides[0]?.title ?? "").trim();
  const idempotencyKey = `carousel-${p.contentId}-${p.mode}-${scheduledIso ?? Math.floor(nowMs / 60_000)}`;

  let created: ZernioCreatedPost;
  try {
    const createFn =
      p.deps?.createPost ?? (await import("./zernio.server")).createCarouselPost;
    created = await createFn(key, {
      accounts: covered.map((a) => ({ id: a.id, platform: a.platform })),
      imageUrls: uploaded.urls,
      caption,
      ...(scheduledIso ? { scheduledFor: scheduledIso } : {}),
      idempotencyKey,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : "publish_failed";
    const failedParams = writeCarouselPublishMeta(baseParams, {
      status: "failed",
      caption,
      platforms: [...new Set(covered.map((a) => a.platform))],
      accountIds: covered.map((a) => a.id),
      slidePaths: uploaded.paths,
      error: "Не удалось отправить карусель. Проверь подключение аккаунта и попробуй ещё раз.",
    });
    await p.admin
      .from("generated_content")
      .update({ params: failedParams as never })
      .eq("id", p.contentId)
      .eq("user_id", p.userId);
    return { ok: false, error: "publish_failed", message: msg };
  }

  const mapped = mapPostToCarouselEntries(created, covered, scheduledIso);
  const nextParams = writeCarouselPublishMeta(baseParams, {
    status: mapped.status,
    zernioPostId: created.id,
    caption,
    scheduledFor: scheduledIso ?? existingMeta.scheduledFor,
    publishedAt: mapped.publishedAt,
    error: mapped.error,
    platforms: [...new Set(covered.map((a) => a.platform))],
    accountIds: covered.map((a) => a.id),
    publications: mapped.entries,
    slidePaths: uploaded.paths,
    ...(p.autopublish !== undefined ? { autopublish: p.autopublish } : {}),
  });

  await p.admin
    .from("generated_content")
    .update({ params: nextParams as never })
    .eq("id", p.contentId)
    .eq("user_id", p.userId);

  return {
    ok: true,
    status: mapped.status,
    postId: created.id,
    scheduledFor: scheduledIso ?? existingMeta.scheduledFor,
    publications: mapped.entries,
    params: nextParams,
  };
}

/** Синхронизирует статус опубликованной/запланированной карусели с внешним публикатором. */
export async function syncCarouselPublishStatusForItem(p: {
  admin: SupabaseClient;
  userId: string;
  contentId: string;
  deps?: CarouselPublishDeps | undefined;
}): Promise<{ ok: boolean; status?: CarouselPublishStatus; params?: SerializableParams }> {
  const { data: row, error } = await p.admin
    .from("generated_content")
    .select("id, kind, params")
    .eq("id", p.contentId)
    .eq("user_id", p.userId)
    .maybeSingle();
  if (error || !row) return { ok: false };
  const r = row as { id: string; kind: string; params: unknown };
  if (r.kind !== "carousel") return { ok: false };
  const baseParams =
    r.params && typeof r.params === "object" && !Array.isArray(r.params)
      ? { ...(r.params as Record<string, unknown>) }
      : {};
  const meta = readCarouselPublishMeta(baseParams);
  if (!meta.zernioPostId) return { ok: true, status: meta.status, params: baseParams as SerializableParams };

  const key = p.deps?.loadUserKey
    ? await p.deps.loadUserKey(p.userId, p.admin)
    : await (await import("./zernio-key.server")).loadUserZernioKey(p.userId, p.admin);
  if (!key) return { ok: true, status: meta.status, params: baseParams as SerializableParams };

  const getFn = p.deps?.getPost ?? (await import("./zernio.server")).getVideoPost;
  const post = await getFn(key, meta.zernioPostId);
  if (!post) return { ok: true, status: meta.status, params: baseParams as SerializableParams };

  const targets = meta.publications.length
    ? meta.publications.map((e) => ({ id: e.accountId, platform: e.platform, username: e.username }))
    : meta.accountIds.map((id, idx) => ({
        id,
        platform: meta.platforms[idx] ?? PUBLISH_NETWORKS[0],
        username: null,
      }));
  if (!targets.length) return { ok: true, status: meta.status, params: baseParams as SerializableParams };

  const mapped = mapPostToCarouselEntries(post, targets, meta.scheduledFor);
  const nextParams = writeCarouselPublishMeta(baseParams, {
    status: mapped.status,
    publishedAt: mapped.publishedAt,
    error: mapped.error,
    publications: mapped.entries,
  });

  if (mapped.status !== meta.status || mapped.error !== meta.error || mapped.publishedAt !== meta.publishedAt) {
    await p.admin
      .from("generated_content")
      .update({ params: nextParams as never })
      .eq("id", p.contentId)
      .eq("user_id", p.userId);
  }
  return { ok: true, status: mapped.status, params: nextParams };
}

export type AutopilotCarouselReport = {
  checked: number;
  scheduled: number;
  published: number;
  synced: number;
  skipped: number;
  failed: number;
};

/**
 * Автопилот / Медиаплан для каруселей:
 * 1) Находит карусели с params.mediaplan_at без zernio_post_id и ставит их в очередь (или публикует, если слот уже наступил).
 * 2) Синхронизирует статусы уже запланированных каруселей, чей слот прошёл.
 */
export async function autopilotPublishScheduledCarousels(
  admin: SupabaseClient,
  options: { nowMs?: number; limit?: number; deps?: CarouselPublishDeps } = {},
): Promise<AutopilotCarouselReport> {
  const nowMs = options.nowMs ?? (options.deps?.nowMs ? options.deps.nowMs() : Date.now());
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const report: AutopilotCarouselReport = {
    checked: 0,
    scheduled: 0,
    published: 0,
    synced: 0,
    skipped: 0,
    failed: 0,
  };

  const { data: rows, error } = await admin
    .from("generated_content")
    .select("id, user_id, kind, status, hidden, params")
    .eq("kind", "carousel")
    .eq("hidden", false)
    .neq("status", "failed")
    .not("params->>mediaplan_at", "is", null)
    .limit(limit);

  if (error || !rows?.length) return report;

  const userAllowedCache = new Map<string, boolean>();
  const isUserAutopilotReady = async (userId: string): Promise<boolean> => {
    const cached = userAllowedCache.get(userId);
    if (cached !== undefined) return cached;
    const [{ data: profile }, { data: features }] = await Promise.all([
      admin
        .from("profiles")
        .select("subscription_status, subscription_expires_at, autopilot_auto_publish")
        .eq("user_id", userId)
        .maybeSingle(),
      admin.from("user_features").select("is_admin").eq("user_id", userId).maybeSingle(),
    ]);
    const prof = profile as {
      subscription_status?: string | null;
      subscription_expires_at?: string | null;
      autopilot_auto_publish?: boolean | null;
    } | null;
    const paid =
      hasActiveSubscription(prof as Parameters<typeof hasActiveSubscription>[0]) ||
      (features as { is_admin?: boolean | null } | null)?.is_admin === true;
    const ok = paid && prof?.autopilot_auto_publish !== false;
    userAllowedCache.set(userId, ok);
    return ok;
  };

  for (const raw of rows as Array<{
    id: string;
    user_id: string;
    params: unknown;
  }>) {
    report.checked += 1;
    const params =
      raw.params && typeof raw.params === "object" && !Array.isArray(raw.params)
        ? (raw.params as Record<string, unknown>)
        : {};
    const meta = readCarouselPublishMeta(params);
    if (!meta.scheduledFor) {
      report.skipped += 1;
      continue;
    }
    const slotMs = Date.parse(meta.scheduledFor);
    if (Number.isNaN(slotMs)) {
      report.skipped += 1;
      continue;
    }

    // Уже опубликованные и финальные не трогаем.
    if (meta.status === "published") {
      report.skipped += 1;
      continue;
    }

    // Если пост уже создан у публикатора и время слота прошло - синхронизируем статус.
    if (meta.zernioPostId && (meta.status === "scheduled" || meta.status === "publishing")) {
      if (slotMs <= nowMs + 5 * 60_000) {
        const synced = await syncCarouselPublishStatusForItem({
          admin,
          userId: raw.user_id,
          contentId: raw.id,
          deps: options.deps,
        });
        if (synced.ok) report.synced += 1;
      } else {
        report.skipped += 1;
      }
      continue;
    }

    // Если уже была ошибка без явного сброса - не спамим ретраями.
    if (meta.status === "failed") {
      report.skipped += 1;
      continue;
    }

    // Карусель в Медиаплане, но ещё не отправлена в публикатор.
    // Публикуем/планируем, если у пользователя включён автопилот-публикация или явно включён carousel_autopublish.
    const allowed = meta.autopublish || (await isUserAutopilotReady(raw.user_id));
    if (!allowed) {
      report.skipped += 1;
      continue;
    }

    // Слишком старые пропущенные слоты (старше 30 минут) не публикуем внезапно.
    if (slotMs < nowMs - 30 * 60_000) {
      report.skipped += 1;
      continue;
    }

    // Горизонт планирования - до 14 дней вперёд (чтобы подписанный URL не протух).
    if (slotMs > nowMs + 14 * 86_400_000) {
      report.skipped += 1;
      continue;
    }

    const mode: "now" | "schedule" = slotMs > nowMs + 60_000 ? "schedule" : "now";
    const res = await publishCarouselItem({
      admin,
      userId: raw.user_id,
      contentId: raw.id,
      mode,
      scheduledFor: mode === "schedule" ? meta.scheduledFor : undefined,
      accountIds: meta.accountIds.length ? meta.accountIds : undefined,
      caption: meta.caption ?? undefined,
      autopublish: true,
      deps: options.deps,
    });

    if (res.ok) {
      if (mode === "schedule") report.scheduled += 1;
      else report.published += 1;
    } else if (res.error === "no_key" || res.error === "no_accounts" || res.error === "addon_required") {
      report.skipped += 1;
    } else {
      report.failed += 1;
    }
  }

  return report;
}
