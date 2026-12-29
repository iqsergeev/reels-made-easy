import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  isStoryVoice,
  missingStoryBrief,
  normalizeStoryBrief,
  type StoryBrief,
  type StoryProjectView,
} from "./story-video";

type Res = { ok: true; project: StoryProjectView } | { ok: false; error: string };
const fail = (error: string): Res => ({ ok: false, error });
const NOT_FOUND = "Проект не найден.";
const idSchema = z.object({ id: z.string().uuid() });
const briefSchema = z.record(z.string(), z.unknown());

export const parseStoryVideoBrief = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ text: z.string().min(2).max(3000), prev: briefSchema.optional() }).parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; brief: StoryBrief } | { ok: false; error: string }> => {
      const { parseStoryBrief } = await import("./story-video-ai.server");
      const prev = data.prev ? normalizeStoryBrief(data.prev) : null;
      const brief = await parseStoryBrief(context.userId, data.text, prev);
      if (!brief) return { ok: false, error: "Не получилось разобрать бриф. Попробуй ещё раз." };
      if (prev) {
        for (const k of Object.keys(prev) as (keyof StoryBrief)[]) {
          if (k !== "duration" && !brief[k]) brief[k] = prev[k];
        }
        if (!/\d+\s*(с|сек|s)/i.test(data.text)) brief.duration = prev.duration;
      }
      return { ok: true, brief };
    },
  );

export const createStoryVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ brief: briefSchema, overlayIds: z.array(z.string().uuid()).max(12).default([]) })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<Res> => {
    const brief = normalizeStoryBrief(data.brief);
    if (missingStoryBrief(brief).length) return fail("Заполни нишу, тему и призыв в конце.");
    const s = await import("./story-video.server");
    const db = await s.storyDb();
    const r = await s.createStory(db, context.userId, brief, data.overlayIds).catch(() => null);
    if (!r) return fail("Не получилось подготовить сюжет. Попробуй ещё раз.");
    if (!r.ok) return fail(r.error);
    return { ok: true, project: await s.storyView(db, r.row) };
  });

export const getStoryVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }): Promise<Res> => {
    const s = await import("./story-video.server");
    const db = await s.storyDb();
    const row = await s.loadStory(db, context.userId, data.id);
    return row ? { ok: true, project: await s.storyView(db, row) } : fail(NOT_FOUND);
  });

export const listStoryVideos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = await import("./story-video.server");
    const db = await s.storyDb();
    const { data } = await db
      .from("story_videos")
      .select("id, status, project, updated_at")
      .eq("user_id", context.userId)
      .order("updated_at", { ascending: false })
      .limit(20);
    return {
      ok: true as const,
      items: (
        (data ?? []) as {
          id: string;
          status: string;
          project: { hook?: string; brief?: StoryBrief };
          updated_at: string;
        }[]
      ).map((r) => ({
        id: r.id,
        status: r.status,
        title: r.project.hook || r.project.brief?.topic || "Сюжетный ролик",
        updatedAt: r.updated_at,
      })),
    };
  });

const sceneSchema = z.object({
  id: z.string().max(20),
  voice: z.string().max(600),
  plate: z.string().max(80),
  query: z.string().max(80),
  assetId: z.string().max(80),
  crop: z.enum(["center", "left", "right", "top", "bottom"]),
  duration: z.number(),
});

export const updateStoryVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        hook: z.string().max(160),
        caption: z.string().max(1200),
        scenes: z.array(sceneSchema).max(12),
        voiceId: z.string().max(20),
        musicId: z.string().max(20),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<Res> => {
    const s = await import("./story-video.server");
    const db = await s.storyDb();
    const row = await s.loadStory(db, context.userId, data.id);
    if (!row) return fail(NOT_FOUND);
    const next = await s.updateStory(db, row, data);
    return next
      ? { ok: true, project: await s.storyView(db, next) }
      : fail("Сейчас проект нельзя изменить.");
  });

export const replaceStoryVideoScene = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        sceneId: z.string().max(20),
        overlayId: z.string().uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<Res> => {
    const s = await import("./story-video.server");
    const db = await s.storyDb();
    const row = await s.loadStory(db, context.userId, data.id);
    if (!row) return fail(NOT_FOUND);
    const next = await s.replaceStoryScene(db, row, data.sceneId, data.overlayId).catch(() => null);
    return next
      ? { ok: true, project: await s.storyView(db, next) }
      : fail("Не нашёл другой кадр. Попробуй ещё раз или выбери свой.");
  });

export const getStoryVoiceSample = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ voiceId: z.string().max(20) }).parse(d))
  .handler(async ({ data }): Promise<{ ok: true; url: string } | { ok: false; error: string }> => {
    if (!isStoryVoice(data.voiceId)) return { ok: false, error: "Такого голоса нет." };
    const s = await import("./story-video.server");
    const url = await s.storyVoiceSample(await s.storyDb(), data.voiceId).catch(() => null);
    return url
      ? { ok: true, url }
      : { ok: false, error: "Озвучка сейчас недоступна. Попробуй позже." };
  });

export const startStoryVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        credits: z.number().int().min(1).max(500),
        confirmed: z.literal(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<Res> => {
    const s = await import("./story-video.server");
    const db = await s.storyDb();
    const row = await s.loadStory(db, context.userId, data.id);
    if (!row) return fail(NOT_FOUND);
    const r = await s.startStory(db, row, data.credits);
    return r.ok ? { ok: true, project: await s.storyView(db, r.row) } : fail(r.error);
  });

export const getStoryPlanAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { realImportReelDeps } = await import("./mcp-import-reel");
    const deps = await realImportReelDeps();
    const res = await deps.loadAccounts(context.userId).catch(() => null);
    const accounts = res?.hasKey ? res.accounts.filter((a) => a.platform === "instagram") : [];
    return {
      ok: true as const,
      accounts: accounts.map((a) => ({ id: a.id, platform: a.platform, username: a.username })),
    };
  });

export const planStoryVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        accountId: z.string().min(1).max(120),
        mode: z.enum(["trial", "feed"]),
        at: z.string().datetime({ offset: true }),
        confirmed: z.literal(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<Res> => {
    const s = await import("./story-video.server");
    const db = await s.storyDb();
    const row = await s.loadStory(db, context.userId, data.id);
    if (!row) return fail(NOT_FOUND);
    if (row.status !== "ready" || !row.output_path) return fail("Сначала собери ролик.");
    const { importReelForMcp, realImportReelDeps } = await import("./mcp-import-reel");
    const deps = await realImportReelDeps();
    const path = row.output_path;
    const at = new Date(Math.floor(Date.parse(data.at) / 60_000) * 60_000).toISOString();
    const res = await importReelForMcp(
      context.userId,
      {
        mediaId: row.id,
        account: data.accountId,
        reelsMode: data.mode,
        caption: row.project.caption || row.project.hook || row.project.brief.topic,
        scheduledFor: at,
        originalSound: true,
      },
      {
        ...deps,
        loadMedia: async () => {
          const file = await db.storage.from("generated-content").download(path);
          return file.data
            ? { bytes: new Uint8Array(await file.data.arrayBuffer()) }
            : { error: "Не получилось прочитать ролик." };
        },
      },
    ).catch(() => ({ ok: false as const, text: "" }));
    if (!res.ok) {
      const t = res.text;
      const safe =
        /подписк|занято|90 дней|будущ|прошл/i.test(t) && !/get_calendar|import_reel|\{/.test(t)
          ? t
          : "Не получилось поставить ролик в медиаплан. Проверь аккаунт и время и попробуй ещё раз.";
      return fail(safe);
    }
    const planned =
      typeof res.payload["scheduledFor"] === "string" ? res.payload["scheduledFor"] : at;
    const project = { ...row.project, plannedAt: planned };
    await db.from("story_videos").update({ project }).eq("id", row.id);
    return { ok: true, project: await s.storyView(db, { ...row, project }) };
  });
