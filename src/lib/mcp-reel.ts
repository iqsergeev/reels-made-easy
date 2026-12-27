/**
 * MCP schedule_reel: постановка готового ролика в медиаплан на дату и время
 * с необязательным режимом Reels в Instagram («trial» - пробный, «feed» - в основную ленту).
 * Ролик - готовый ролик из сборки (id из list_library, поле reels). Время пишем в scheduled_for,
 * режим - в video_options ролика: его берут публикация кнопкой «Опубликовать» и автопостановка.
 * Если у человека включены автопилот и «Публиковать сам», ролик сразу уходит в отложенную публикацию
 * тем же путём, что и ролики автопилота. Иначе он ждёт в медиаплане.
 */
import { z } from "zod";
import { moscowLabel, resolveScheduleMoment, type McpAccountOption } from "./mcp-carousel";
import { parseVideoOptions, type VideoOptions } from "./video-mode";
import type { TrialGraduation } from "./instagram-trial";

export type McpScheduleReelArgs = {
  reelId: string;
  at?: string;
  scheduledFor?: string;
  date?: string;
  time?: string;
  reelsMode?: "trial" | "feed";
  account?: string;
  caption?: string;
};

export const mcpScheduleReelArgs = z
  .object({
    reelId: z.string().uuid(),
    at: z.string().max(40).optional(),
    scheduledFor: z.string().max(40).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Дата в формате ГГГГ-ММ-ДД")
      .optional(),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Время в формате ЧЧ:ММ")
      .optional(),
    reelsMode: z.enum(["trial", "feed"]).optional(),
    account: z.string().trim().min(1).max(120).optional(),
    caption: z.string().trim().max(2200).optional(),
  })
  .strict();

export type McpReelRow = {
  id: string;
  batchId: string;
  scheduledFor: string | null;
  publishStatus: string;
  approvedAt: string | null;
  videoOptions: unknown;
};

export type McpGeneratedRow = {
  id: string;
  kind: string;
  status: string;
  hidden: boolean;
  params: Record<string, unknown>;
};

export type McpScheduleReelDeps = {
  loadReel: (userId: string, reelId: string) => Promise<McpReelRow | null>;
  /** true - это материал из «Моего контента», а не готовый ролик из сборки. */
  isGenerated: (userId: string, id: string) => Promise<boolean>;
  /** AI-ролик из «Моего контента» (1.669): строка generated_content. */
  loadGenerated?: (userId: string, id: string) => Promise<McpGeneratedRow | null>;
  /** Записать params AI-ролика целиком (описание и, если передано, слот). */
  saveGeneratedParams?: (userId: string, id: string, params: Record<string, unknown>) => Promise<boolean>;
  /** Режим Reels аккаунта: trial или feed. */
  accountMode?: (userId: string) => Promise<string>;
  loadAccounts: (userId: string) => Promise<McpAccountOption[]>;
  slotTaken: (userId: string, iso: string, exceptId: string) => Promise<boolean>;
  save: (
    reelId: string,
    patch: { scheduledFor: string; videoOptions?: VideoOptions; caption?: string },
  ) => Promise<boolean>;
  /** Правка описания и режима уже перенесённого ролика без смены времени и статуса. */
  saveParams?: (
    reelId: string,
    patch: { videoOptions?: VideoOptions; caption?: string },
  ) => Promise<boolean>;
  accountGraduation: (userId: string) => Promise<TrialGraduation>;
  /** Отложенная публикация роликов, стоящих в медиаплане, если включено «Публиковать сам». */
  autoPublish: (userId: string) => Promise<void>;
  publishStatus: (reelId: string) => Promise<string>;
  nowMs?: () => number;
};

export type McpScheduleReelOutcome =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; text: string };

const normHandle = (s: string) => s.trim().replace(/^@/, "").toLowerCase();


/**
 * AI-ролик из «Моего контента»: правка описания (caption) и, если передано время, перенос слота.
 * Без времени меняется только описание: слот, режим и звук остаются как были.
 */
async function scheduleGeneratedReelForMcp(
  userId: string,
  args: McpScheduleReelArgs,
  gen: McpGeneratedRow,
  deps: McpScheduleReelDeps,
  hasMoment: boolean,
): Promise<McpScheduleReelOutcome> {
  const { generatedPlannedAt } = await import("./mediaplan-send");
  const cap = await import("./generated-caption");
  if (!cap.isGeneratedReelKind(gen.kind)) {
    return {
      ok: false,
      text: "Этот материал - генерация из «Моего контента», а не AI-ролик. Передай id AI-ролика из get_calendar (source: ai).",
    };
  }
  const currentAt = generatedPlannedAt(gen.params);
  if (!currentAt) {
    return { ok: false, text: "Этот AI-ролик не стоит в медиаплане. Сначала поставь его в медиаплан в кабинете." };
  }
  const status = typeof gen.params["publish_status"] === "string" ? (gen.params["publish_status"] as string) : "";
  if (status === "published" || status === "partial") return { ok: false, text: "Этот AI-ролик уже опубликован." };
  if (status === "publishing") return { ok: false, text: "Этот AI-ролик сейчас публикуется, менять его нельзя." };
  if (!hasMoment && args.caption === undefined && !args.reelsMode) {
    return {
      ok: false,
      text: "Передай caption (описание) или новое время: scheduledFor либо пару date и time.",
    };
  }
  let nextAt = currentAt;
  if (hasMoment) {
    const moment = resolveScheduleMoment(
      {
        ...(args.date ? { date: args.date } : {}),
        ...(args.time ? { time: args.time } : {}),
        ...(args.scheduledFor || args.at ? { scheduledFor: (args.scheduledFor ?? args.at)! } : {}),
      },
      deps.nowMs ? deps.nowMs() : Date.now(),
    );
    if (!moment.ok) return { ok: false, text: moment.error };
    nextAt = moment.iso;
  }
  let next: Record<string, unknown> = { ...gen.params };
  if (args.caption !== undefined) next = cap.withGeneratedCaption(next, args.caption);
  if (args.reelsMode) next[cap.GENERATED_MODE_KEY] = args.reelsMode;
  if (hasMoment) next["mediaplan_at"] = nextAt;
  const saved = deps.saveGeneratedParams ? await deps.saveGeneratedParams(userId, gen.id, next) : false;
  if (!saved) return { ok: false, text: "Не получилось сохранить AI-ролик. Попробуй ещё раз." };
  const accountMode = deps.accountMode ? await deps.accountMode(userId).catch(() => "feed") : "feed";
  const mode = cap.generatedOwnMode(next) ?? accountMode;
  return {
    ok: true,
    payload: {
      reelId: gen.id,
      source: "ai",
      scheduledFor: new Date(nextAt).toISOString(),
      scheduledMoscow: moscowLabel(new Date(nextAt).toISOString()) + " МСК",
      placedInMediaplan: true,
      moved: hasMoment && Date.parse(nextAt) !== Date.parse(currentAt),
      captionOnly: !hasMoment,
      publishStatus: status || "none",
      reelsMode: mode,
      sound: next["music"] === "trending" ? "music" : "original",
      caption: cap.generatedCaption(next),
    },
  };
}

export async function scheduleReelForMcp(
  userId: string,
  args: McpScheduleReelArgs,
  deps: McpScheduleReelDeps,
): Promise<McpScheduleReelOutcome> {
  const hasMoment = Boolean(args.scheduledFor || args.at || (args.date && args.time));
  const reel = await deps.loadReel(userId, args.reelId);
  if (!reel && deps.loadGenerated) {
    const gen = await deps.loadGenerated(userId, args.reelId);
    if (gen) return scheduleGeneratedReelForMcp(userId, args, gen, deps, hasMoment);
  }
  const moment = resolveScheduleMoment(
    {
      ...(args.date ? { date: args.date } : {}),
      ...(args.time ? { time: args.time } : {}),
      ...(args.scheduledFor || args.at ? { scheduledFor: (args.scheduledFor ?? args.at)! } : {}),
    },
    deps.nowMs ? deps.nowMs() : Date.now(),
  );
  if (!moment.ok) return { ok: false, text: moment.error };

  if (!reel) {
    if (await deps.isGenerated(userId, args.reelId)) {
      return {
        ok: false,
        text: "Этот материал - генерация из «Моего контента», а не готовый ролик из сборки. Передай id готового ролика из list_library (поле reels).",
      };
    }
    return { ok: false, text: "Ролик не найден среди твоих готовых роликов. Возьми id из list_library (поле reels)." };
  }
  if (reel.publishStatus === "published") return { ok: false, text: "Этот ролик уже опубликован." };
  if (reel.publishStatus === "publishing") {
    return { ok: false, text: "Этот ролик сейчас публикуется, перенести его нельзя." };
  }
  if (reel.publishStatus === "scheduled") {
    // Уже в отложенной публикации: переносим сам отложенный пост на новое время.
    // Сначала записываем переданные описание и режим, чтобы перенесённый пост ушёл уже с ними.
    let movedOptions: VideoOptions | undefined;
    if (args.reelsMode) {
      const prev = parseVideoOptions(reel.videoOptions) ?? {};
      movedOptions = { ...prev, mode: args.reelsMode };
      if (args.reelsMode === "trial")
        movedOptions.graduation = prev.graduation ?? (await deps.accountGraduation(userId));
      else delete movedOptions.graduation;
    }
    if (movedOptions || args.caption) {
      await deps.saveParams?.(reel.id, {
        ...(movedOptions ? { videoOptions: movedOptions } : {}),
        ...(args.caption ? { caption: args.caption } : {}),
      });
    }
    const { rescheduleReelOutput } = await import("./reel-reschedule.server");
    const moved = await rescheduleReelOutput({
      userId,
      outputId: reel.id,
      scheduledFor: moment.iso,
    });
    if (!moved.ok) {
      const why =
        moved.error === "busy"
          ? "Это время уже занято другим роликом на этом аккаунте в медиаплане. Выбери другое время."
          : moved.error === "past"
            ? "Выбери время в будущем."
            : moved.error === "locked"
              ? "Этот ролик уже выходит или вышел, перенести его нельзя."
              : "Не получилось перенести отложенную публикацию. Ролик остался на прежнем времени.";
      return { ok: false, text: why };
    }
    const storedMoved = movedOptions ?? parseVideoOptions(reel.videoOptions);
    return {
      ok: true,
      payload: {
        reelId: reel.id,
        scheduledFor: moved.scheduledFor,
        scheduledMoscow: moscowLabel(moved.scheduledFor) + " МСК",
        placedInMediaplan: true,
        moved: true,
        previousScheduledFor: reel.scheduledFor,
        publishStatus: moved.publishStatus,
        autoPublishScheduled: moved.publishStatus === "scheduled",
        ...(storedMoved?.mode ? { reelsMode: storedMoved.mode } : {}),
        ...(args.caption ? { caption: args.caption } : {}),
      },
    };
  }
  if (!reel.approvedAt && !reel.scheduledFor) {
    return { ok: false, text: "Этот ролик ещё ждёт проверки. Подтверди его, потом ставь в медиаплан." };
  }

  let account: McpAccountOption | undefined;
  if (args.account) {
    const all = await deps.loadAccounts(userId);
    const want = args.account.trim();
    const found =
      all.find((a) => a.id === want) ??
      all.find((a) => normHandle(a.username) === normHandle(want));
    if (!found) {
      const list = all.length ? all.map((a) => "@" + a.username + " (" + a.id + ")").join(", ") : "нет подключённых";
      return { ok: false, text: "Не нашёл подключённый аккаунт «" + want + "». Аккаунты: " + list + "." };
    }
    account = found;
  }

  if (await deps.slotTaken(userId, moment.iso, reel.id)) {
    return { ok: false, text: "Это время уже занято другим роликом на этом аккаунте в медиаплане. Выбери другое время." };
  }

  let videoOptions: VideoOptions | undefined;
  if (args.reelsMode) {
    const prev = parseVideoOptions(reel.videoOptions) ?? {};
    videoOptions = { ...prev, mode: args.reelsMode };
    if (args.reelsMode === "trial") videoOptions.graduation = prev.graduation ?? (await deps.accountGraduation(userId));
    else delete videoOptions.graduation;
  }

  const saved = await deps.save(reel.id, {
    scheduledFor: moment.iso,
    ...(videoOptions ? { videoOptions } : {}),
    ...(args.caption ? { caption: args.caption } : {}),
  });
  if (!saved) return { ok: false, text: "Не получилось поставить ролик в медиаплан. Попробуй ещё раз." };

  try {
    await deps.autoPublish(userId);
  } catch {
    // Ролик уже в медиаплане; отложенную публикацию поставит автопилот позже.
  }
  const status = await deps.publishStatus(reel.id).catch(() => "none");
  const stored = videoOptions ?? parseVideoOptions(reel.videoOptions);
  return {
    ok: true,
    payload: {
      reelId: reel.id,
      scheduledFor: moment.iso,
      scheduledMoscow: moscowLabel(moment.iso) + " МСК",
      placedInMediaplan: true,
      publishStatus: status,
      autoPublishScheduled: status === "scheduled",
      ...(args.reelsMode ? { reelsMode: args.reelsMode } : stored?.mode ? { reelsMode: stored.mode } : {}),
      ...(account ? { account: { id: account.id, username: account.username, platform: account.platform } } : {}),
      ...(args.caption ? { caption: args.caption } : {}),
    },
  };
}

export async function realScheduleReelDeps(): Promise<McpScheduleReelDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as never as import("@supabase/supabase-js").SupabaseClient;
  const ownBatchIds = async (userId: string) => {
    const { data } = await supabaseAdmin.from("reel_batches").select("id").eq("user_id", userId).eq("status", "ready");
    return (data ?? []).map((b) => b.id as string);
  };
  return {
    loadReel: async (userId, reelId) => {
      const ids = await ownBatchIds(userId);
      if (!ids.length) return null;
      const { data } = await supabaseAdmin
        .from("reel_batch_outputs")
        .select("id, batch_id, scheduled_for, publish_status, approved_at, video_options" as never)
        .eq("id", reelId)
        .in("batch_id", ids)
        .maybeSingle();
      const r = data as unknown as {
        id: string;
        batch_id: string;
        scheduled_for: string | null;
        publish_status: string;
        approved_at: string | null;
        video_options?: unknown;
      } | null;
      if (!r) return null;
      return {
        id: r.id,
        batchId: r.batch_id,
        scheduledFor: r.scheduled_for,
        publishStatus: r.publish_status,
        approvedAt: r.approved_at,
        videoOptions: r.video_options ?? null,
      };
    },
    isGenerated: async (userId, id) => {
      const { data } = await supabaseAdmin
        .from("generated_content")
        .select("id")
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      return Boolean(data);
    },
    loadGenerated: async (userId, id) => {
      const { data } = await supabaseAdmin
        .from("generated_content")
        .select("id, kind, status, hidden, params")
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      const g = data as unknown as {
        id: string;
        kind: string;
        status: string;
        hidden: boolean | null;
        params: unknown;
      } | null;
      if (!g) return null;
      return {
        id: g.id,
        kind: g.kind,
        status: g.status,
        hidden: g.hidden === true,
        params:
          g.params && typeof g.params === "object" && !Array.isArray(g.params)
            ? { ...(g.params as Record<string, unknown>) }
            : {},
      };
    },
    saveGeneratedParams: async (userId, id, params) => {
      const { data, error } = await supabaseAdmin
        .from("generated_content")
        .update({ params: params as never })
        .eq("id", id)
        .eq("user_id", userId)
        .select("id");
      if (error) {
        console.error("mcp schedule_reel generated save failed", error.message);
        return false;
      }
      return Boolean(data?.length);
    },
    accountMode: async (userId) => {
      const { data } = await supabaseAdmin
        .from("profiles")
        .select("instagram_reels_mode")
        .eq("user_id", userId)
        .maybeSingle();
      return (data as { instagram_reels_mode?: string | null } | null)?.instagram_reels_mode === "trial" ? "trial" : "feed";
    },
    loadAccounts: async (userId) =>
      (await (await import("./carousel-publish.server")).loadCarouselPublishAccounts(admin as never, userId)).accounts,
    slotTaken: async (userId, iso, exceptId) => {
      const ids = await ownBatchIds(userId);
      if (!ids.length) return false;
      // Одно и то же время можно занять на разных аккаунтах (1.671); внутри одного аккаунта - нельзя.
      const { loadBusySlots, loadOutputAccounts } = await import("./account-time-conflict.server");
      const { hasAccountTimeConflict } = await import("./account-time-conflict");
      const busy = await loadBusySlots(admin, ids, exceptId);
      const own = await loadOutputAccounts(admin, exceptId);
      return hasAccountTimeConflict({ at: iso, accounts: own, busy });
    },
    saveParams: async (reelId, patch) => {
      const update: Record<string, unknown> = {};
      if (patch.videoOptions) update["video_options"] = patch.videoOptions;
      if (patch.caption) update["caption"] = patch.caption;
      if (!Object.keys(update).length) return true;
      const { error } = await supabaseAdmin
        .from("reel_batch_outputs")
        .update(update as never)
        .eq("id", reelId)
        .neq("publish_status", "published");
      if (error) {
        console.error("mcp schedule_reel params save failed", error.message);
        return false;
      }
      return true;
    },
    save: async (reelId, patch) => {
      const update: Record<string, unknown> = { scheduled_for: patch.scheduledFor };
      if (patch.videoOptions) update["video_options"] = patch.videoOptions;
      if (patch.caption) update["caption"] = patch.caption;
      const { data, error } = await supabaseAdmin
        .from("reel_batch_outputs")
        .update(update as never)
        .eq("id", reelId)
        .neq("publish_status", "scheduled")
        .neq("publish_status", "published")
        .select("id");
      if (error) {
        console.error("mcp schedule_reel save failed", error.message);
        return false;
      }
      return Boolean(data?.length);
    },
    accountGraduation: async (userId) => {
      const { loadReelsSetting } = await import("./instagram-trial.server");
      return (await loadReelsSetting(admin as never, userId)).setting.graduation;
    },
    autoPublish: async (userId) => {
      const { scheduleSlottedAutopilotOutputs } = await import("./auto-schedule.server");
      await scheduleSlottedAutopilotOutputs({ admin: admin as never, userId });
    },
    publishStatus: async (reelId) => {
      const { data } = await supabaseAdmin
        .from("reel_batch_outputs")
        .select("publish_status")
        .eq("id", reelId)
        .maybeSingle();
      return (data as { publish_status?: string } | null)?.publish_status ?? "none";
    },
  };
}
