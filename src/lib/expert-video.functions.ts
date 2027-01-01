import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { EXPERT_SCRIPT_MAX, EXPERT_TOPIC_MAX } from "./expert-video";
import { OKI_VOICES } from "./oki-voices";
import { EXPERT_VOICE_KINDS } from "./expert-own";

const VOICE_IDS = OKI_VOICES.map((v) => v.id) as [string, ...string[]];

export const generateExpertScriptFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ topic: z.string().trim().min(3).max(EXPERT_TOPIC_MAX), lang: z.enum(["ru", "en"]) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { canUseLegacyProduction } = await import("./production-launch.server");
    if (!(await canUseLegacyProduction(context.userId)))
      return { ok: false as const, error: "later" as const };
    const { writeExpertScript } = await import("./expert-video.server");
    return writeExpertScript({ userId: context.userId, topic: data.topic, lang: data.lang });
  });

export const createExpertVideoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        photoRef: z.string().trim().min(8).max(2000).optional(),
        script: z.string().trim().min(20).max(EXPERT_SCRIPT_MAX),
        voiceId: z.string().trim().min(1).max(200),
        voiceKind: z.enum(EXPERT_VOICE_KINDS).optional(),
        myAvatarId: z.string().uuid().optional(),
        moduleAvatarId: z.string().trim().min(1).max(200).optional(),
        captions: z.boolean(),
      })
      .refine(
        (d) =>
          d.voiceKind && d.voiceKind !== "preset"
            ? true
            : (VOICE_IDS as readonly string[]).includes(d.voiceId),
        { message: "voice" },
      )
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { startExpertVideo } = await import("./expert-video.server");
    return startExpertVideo({
      userId: context.userId,
      photoRef: data.photoRef,
      script: data.script,
      voiceId: data.voiceId,
      voiceKind: data.voiceKind,
      myAvatarId: data.myAvatarId,
      moduleAvatarId: data.moduleAvatarId,
      captions: data.captions,
    });
  });

export const listExpertPortraitsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("generated_content")
      .select("id, kind, model, params, status, file_path, created_at")
      .order("created_at", { ascending: false })
      .limit(80);
    if (error)
      return { ok: true as const, items: [] as { id: string; ref: string; url: string | null }[] };
    const rows = (data ?? []) as {
      id: string;
      kind: string;
      params: unknown;
      status: string;
      file_path: string | null;
    }[];
    const portraits: { id: string; ref: string; path: string | null }[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const params =
        row.params && typeof row.params === "object" && !Array.isArray(row.params)
          ? (row.params as Record<string, unknown>)
          : {};
      const photo = typeof params["photo_ref"] === "string" ? params["photo_ref"] : "";
      if (photo && !seen.has(photo)) {
        seen.add(photo);
        portraits.push({ id: row.id + "-photo", ref: photo, path: null });
      }
      if (
        row.kind === "image" &&
        row.status === "ready" &&
        row.file_path &&
        !seen.has(row.file_path)
      ) {
        seen.add(row.file_path);
        portraits.push({ id: row.id, ref: "", path: row.file_path });
      }
      if (portraits.length >= 12) break;
    }
    const gen = await import("./content-generation.server");
    const paths = portraits.map((p) => p.path).filter((p): p is string => Boolean(p));
    const signed = paths.length
      ? await gen.signGenerated(paths).catch(() => new Map<string, string>())
      : new Map<string, string>();
    const items = [];
    for (const p of portraits) {
      if (p.path) {
        const url = signed.get(p.path) ?? null;
        if (url) items.push({ id: p.id, ref: url, url });
        continue;
      }
      const url = await gen.resolveRefUrl(p.ref, context.userId);
      items.push({ id: p.id, ref: p.ref, url });
    }
    return { ok: true as const, items };
  });

/** Свои голоса и свои аватары пользователя для формы «Видео с аватаром». */
export const getExpertOwnOptionsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { loadExpertOwnOptions } = await import("./expert-own.server");
    try {
      return { ok: true as const, ...(await loadExpertOwnOptions(context.userId)) };
    } catch {
      return {
        ok: false as const,
        voiceModuleConnected: false,
        avatarModuleConnected: false,
        voices: [],
        avatars: [],
      };
    }
  });
