/**
 * «Модули» HeyGen и ElevenLabs (1.443): свой ключ пользователя, списки у сервиса по запросу и «Видео с аватаром».
 * Ключи - только на сервере (Vault), в браузер уходит маска. Генерация - подписка или админ и общий
 * проверка на сервере. Кредиты xReels не списываются:
 * генерацию оплачивает аккаунт сервиса пользователя.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MODULE_KEY_ERROR_TEXT, maskModuleKey, type ModuleKeysState } from "./module-keys";
import {
  AVATAR_ASPECTS,
  AVATAR_AUDIO_TYPES,
  AVATAR_MODEL_ID,
  AVATAR_PHOTO_TYPES,
  AVATAR_QUALITIES,
  AVATAR_SCRIPT_MAX,
  AVATAR_UPLOAD_MAX,
  HEYGEN_TASK_PREFIX,
} from "./avatar-video";
import type { HeygenAvatar, HeygenVoice } from "./heygen.server";
import type { ElevenVoice } from "./elevenlabs.server";

const moduleId = z.enum(["heygen", "elevenlabs"]);

export const getModuleKeys = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ keys: ModuleKeysState; canGenerate: boolean }> => {
    const [{ moduleKeyLast4 }, { checkAvatarAccess }] = await Promise.all([
      import("./module-keys.server"),
      import("./avatar-video.server"),
    ]);
    const [l4, gate] = await Promise.all([
      moduleKeyLast4(context.userId),
      checkAvatarAccess(context.userId),
    ]);
    return {
      keys: {
        heygen: { connected: Boolean(l4.heygen), mask: maskModuleKey(l4.heygen) },
        elevenlabs: { connected: Boolean(l4.elevenlabs), mask: maskModuleKey(l4.elevenlabs) },
      },
      canGenerate: gate === null,
    };
  });

/** Остаток баланса ElevenLabs и HeyGen (1.640): только цифры, ключ остаётся на сервере. */
export const getModuleBalances = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    (await import("./module-balance.server")).moduleBalances(context.userId),
  );

export const saveModuleKeyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ module: moduleId, key: z.string().max(400) }).parse(d))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; mask: string | null } | { ok: false; error: string }> => {
      const { saveModuleKey } = await import("./module-keys.server");
      const check =
        data.module === "heygen"
          ? (await import("./heygen.server")).checkHeygenKey
          : (await import("./elevenlabs.server")).checkElevenKey;
      const res = await saveModuleKey(context.userId, data.module, data.key, (k) => check(k));
      if (!res.ok) return { ok: false, error: MODULE_KEY_ERROR_TEXT[res.error] };
      return { ok: true, mask: maskModuleKey(res.last4) };
    },
  );

export const removeModuleKeyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ module: moduleId }).parse(d))
  .handler(async ({ data, context }) =>
    (await import("./module-keys.server")).removeModuleKey(context.userId, data.module),
  );

type ListErr = { ok: false; error: "not_connected" | "auth" | "provider" };

export const listHeygenAvatarsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ own: z.boolean(), token: z.string().max(500).nullable().optional() }).parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; items: HeygenAvatar[]; next: string | null } | ListErr> => {
      const key = await (
        await import("./module-keys.server")
      ).loadModuleKey(context.userId, "heygen");
      if (!key) return { ok: false, error: "not_connected" };
      return (await import("./heygen.server")).listHeygenAvatars(key, {
        own: data.own,
        token: data.token ?? null,
      });
    },
  );

export const listHeygenVoicesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        own: z.boolean(),
        language: z.string().max(40).nullable().optional(),
        gender: z.string().max(20).nullable().optional(),
        query: z.string().max(80).nullable().optional(),
        token: z.string().max(500).nullable().optional(),
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; items: HeygenVoice[]; next: string | null } | ListErr> => {
      const key = await (
        await import("./module-keys.server")
      ).loadModuleKey(context.userId, "heygen");
      if (!key) return { ok: false, error: "not_connected" };
      return (await import("./heygen.server")).listHeygenVoices(key, {
        own: data.own,
        language: data.language ?? null,
        gender: data.gender ?? null,
        query: data.query ?? null,
        token: data.token ?? null,
      });
    },
  );

export const listElevenVoicesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        query: z.string().max(80).nullable().optional(),
        token: z.string().max(500).nullable().optional(),
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; items: ElevenVoice[]; next: string | null } | ListErr> => {
      const key = await (
        await import("./module-keys.server")
      ).loadModuleKey(context.userId, "elevenlabs");
      if (!key) return { ok: false, error: "not_connected" };
      return (await import("./elevenlabs.server")).listElevenVoices(key, {
        query: data.query ?? null,
        token: data.token ?? null,
      });
    },
  );

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Своё фото или свою запись речи - в аккаунт пользователя у сервиса. У себя файл не храним. */
export const uploadAvatarFileFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        purpose: z.enum(["photo", "audio"]),
        mime: z.string().max(40),
        name: z.string().max(120),
        data: z.string().max(Math.ceil((AVATAR_UPLOAD_MAX * 4) / 3) + 8),
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<
      | { ok: true; assetId: string }
      | { ok: false; error: "not_connected" | "type" | "size" | "auth" | "provider" }
    > => {
      const allowed: readonly string[] =
        data.purpose === "photo" ? AVATAR_PHOTO_TYPES : AVATAR_AUDIO_TYPES;
      if (!allowed.includes(data.mime)) return { ok: false, error: "type" };
      const bytes = b64ToBytes(data.data);
      if (!bytes.length || bytes.length > AVATAR_UPLOAD_MAX) return { ok: false, error: "size" };
      const key = await (
        await import("./module-keys.server")
      ).loadModuleKey(context.userId, "heygen");
      if (!key) return { ok: false, error: "not_connected" };
      const mime = data.mime === "audio/mp3" ? "audio/mpeg" : data.mime;
      return (await import("./heygen.server")).uploadHeygenAsset(
        key,
        bytes,
        mime,
        data.name.replace(/[^\w.\-]+/g, "_") || "file",
      );
    },
  );

export type AvatarCreateError =
  | "subscription"
  | "limit"
  | "not_connected"
  | "eleven_not_connected"
  | "auth"
  | "eleven_auth"
  | "credits"
  | "eleven_credits"
  | "busy"
  | "provider"
  | "save";

export const createAvatarVideoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        source: z.object({
          kind: z.enum(["avatar", "photo"]),
          id: z.string().min(1).max(200),
          name: z.string().max(120).optional(),
        }),
        script: z.string().trim().min(1).max(AVATAR_SCRIPT_MAX),
        voice: z.object({
          kind: z.enum(["heygen", "eleven", "audio"]),
          id: z.string().min(1).max(200),
          professional: z.boolean().optional(),
          name: z.string().max(120).optional(),
        }),
        aspect: z.enum(AVATAR_ASPECTS),
        quality: z.enum(AVATAR_QUALITIES),
        captions: z.boolean(),
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<
      { ok: true; id: string } | { ok: false; error: AvatarCreateError; cap?: number }
    > => {
      const { checkAvatarAccess } = await import("./avatar-video.server");
      if (await checkAvatarAccess(context.userId)) return { ok: false, error: "subscription" };
      const { loadModuleKey } = await import("./module-keys.server");
      const key = await loadModuleKey(context.userId, "heygen");
      if (!key) return { ok: false, error: "not_connected" };
      const hg = await import("./heygen.server");

      let voice: import("./heygen.server").AvatarVoice;
      // Сценарий для голоса аватара с русскими ударениями; в generated_content.prompt остаётся чистый сценарий.
      let spokenScript = data.script;
      if (data.voice.kind === "eleven") {
        const elKey = await loadModuleKey(context.userId, "elevenlabs");
        if (!elKey) return { ok: false, error: "eleven_not_connected" };
        const tts = await (
          await import("./elevenlabs.server")
        ).synthesizeSpeech(elKey, data.voice.id, data.script);
        if (!tts.ok)
          return {
            ok: false,
            error:
              tts.error === "auth"
                ? "eleven_auth"
                : tts.error === "credits"
                  ? "eleven_credits"
                  : "provider",
          };
        const up = await hg.uploadHeygenAsset(key, tts.audio, tts.mime, "speech.mp3");
        if (!up.ok) return { ok: false, error: up.error };
        voice = { kind: "audio", assetId: up.assetId };
      } else if (data.voice.kind === "audio") {
        voice = { kind: "audio", assetId: data.voice.id };
      } else {
        voice = {
          kind: "heygen",
          voiceId: data.voice.id,
          professional: Boolean(data.voice.professional),
        };
        const { applyRussianStress } = await import("./russian-stress");
        spokenScript = await applyRussianStress(data.script, { format: "unicode" });
      }

      const created = await hg.createHeygenVideo(
        key,
        {
          source:
            data.source.kind === "avatar"
              ? { kind: "avatar", avatarId: data.source.id }
              : { kind: "photo", assetId: data.source.id },
          script: spokenScript,
          voice,
          aspect: data.aspect,
          resolution: data.quality,
          captions: data.captions,
          title: "xReels - " + data.script.slice(0, 40),
        },
        crypto.randomUUID(),
      );
      if (!created.ok) {
        console.error("avatar video start failed", created.error, created.message);
        return { ok: false, error: created.error };
      }
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row, error } = await supabaseAdmin
        .from("generated_content")
        .insert({
          user_id: context.userId,
          kind: "avatar",
          model: AVATAR_MODEL_ID,
          prompt: data.script,
          params: {
            provider: "heygen",
            quality: data.quality,
            captions: data.captions,
            voice: data.voice.kind,
            voice_name: data.voice.name ?? "",
            avatar_name: data.source.name ?? "",
          },
          status: "processing",
          aspect: data.aspect,
          task_id: HEYGEN_TASK_PREFIX + created.videoId,
        } as never)
        .select("id")
        .single();
      if (error || !row) {
        console.error("avatar video insert failed", error?.message);
        return { ok: false, error: "save" };
      }
      return { ok: true, id: (row as { id: string }).id };
    },
  );

export const listUserAvatarsFn = listHeygenAvatarsFn;
