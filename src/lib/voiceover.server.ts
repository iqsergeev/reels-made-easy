/**
 * Озвучка по сохранённому voice ID: список голосов, расчёт стоимости и сама озвучка.
 * Русский текст перед синтезом проходит авторасстановку ударений (внутри синтеза речи),
 * наружу возвращается только исходный текст без знаков ударения.
 * Кредиты списываются у всех, включая админов; при сбое возвращаются.
 */
import {
  builtinVoices,
  estimateVoiceover,
  findCatalogVoice,
  isBuiltinVoiceId,
  isVoiceIdShape,
  neutralVoiceText,
  VOICEOVER_TEXT_MAX,
  type SavedVoice,
  type VoiceoverLanguage,
} from "./voiceover";

export type VoiceoverDeps = {
  siteKey: () => string | null;
  userKey: (userId: string) => Promise<string | null>;
  listVoices: (
    key: string,
    opts: { token?: string | null },
  ) => Promise<
    | {
        ok: true;
        items: {
          id: string;
          name: string;
          language: string | null;
          gender: string | null;
          preview: string | null;
          own: boolean;
        }[];
        next: string | null;
      }
    | { ok: false; error: string }
  >;
  synthesize: (
    key: string,
    voiceId: string,
    text: string,
    language?: VoiceoverLanguage,
  ) => Promise<
    { ok: true; audio: Uint8Array } | { ok: false; error: "auth" | "credits" | "provider" }
  >;
  access: (userId: string) => Promise<string | null>;
  balance: (userId: string) => Promise<number>;
  debit: (
    userId: string,
    amount: number,
    reason: string,
  ) => Promise<{ ok: true; balance: number } | { ok: false; reason: string }>;
  refund: (userId: string, amount: number, reason: string) => Promise<unknown>;
  store: (
    userId: string,
    audio: Uint8Array,
  ) => Promise<{ storagePath: string; fileId: string; audioUrl: string } | null>;
  duration: (audio: Uint8Array) => Promise<number | null>;
};

async function realDeps(): Promise<VoiceoverDeps> {
  return {
    siteKey: () => {
      // Озвучка идёт через уже настроенный серверный ключ генерации, без прямого облачного ключа голосов.
      const key = process.env["KIE_API_KEY"]?.trim();
      return key ? "configured" : null;
    },
    userKey: async (userId) =>
      (await import("./module-keys.server")).loadModuleKey(userId, "elevenlabs"),
    listVoices: async (key, opts) =>
      (await import("./elevenlabs.server")).listElevenVoices(key, { token: opts.token ?? null }),
    synthesize: async (_key, voiceId, text, language) => {
      const lang = language ?? (/[А-Яа-яЁё]/.test(text) ? "ru" : "en");
      const res = await (
        await import("./kie-voiceover.server")
      ).synthesizeViaKie(voiceId, text, lang);
      if (res.ok && !(await import("./kie-voiceover.server")).looksLikeMp3(res.audio)) {
        console.error("voiceover: provider returned non-audio content");
        return { ok: false, error: "provider" };
      }
      return res;
    },
    access: async (userId) =>
      (await import("./content-generation.server")).checkGenerationAccess(userId),
    balance: async (userId) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      return (
        await (await import("./credits.server")).ensureUserCredits(supabaseAdmin as never, userId)
      ).balance;
    },
    debit: async (userId, amount, reason) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      return (await import("./credits.server")).debitCredits(
        supabaseAdmin as never,
        userId,
        amount,
        reason,
      );
    },
    refund: async (userId, amount, reason) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      return (await import("./credits.server")).refundCredits(
        supabaseAdmin as never,
        userId,
        amount,
        reason,
      );
    },
    store: async (userId, audio) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // Бакет chat-attachments принимает audio/mpeg (generated-content - только картинки и видео).
      const bucket = "chat-attachments";
      const fileId = crypto.randomUUID();
      const path = userId + "/voiceover/" + fileId + ".mp3";
      const up = await supabaseAdmin.storage
        .from(bucket)
        .upload(path, audio, { contentType: "audio/mpeg", upsert: false });
      if (up.error) {
        console.error("voiceover upload failed", up.error.message);
        return null;
      }
      const signed = await supabaseAdmin.storage.from(bucket).createSignedUrl(path, 7 * 86_400, {
        download: "xreels-voiceover-" + fileId + ".mp3",
      });
      if (!signed.data?.signedUrl) return null;
      return {
        storagePath: bucket + "/" + path,
        fileId,
        audioUrl: (await import("./mcp-references.server")).publicStorageUrl(signed.data.signedUrl),
      };
    },
    duration: async (audio) =>
      (await import("./media-duration.server")).probeDurationSeconds(audio),
  };
}

let testDeps: VoiceoverDeps | null = null;
/** Только для тестов. */
export function __setVoiceoverDeps(d: VoiceoverDeps | null): void {
  testDeps = d;
}
async function deps(): Promise<VoiceoverDeps> {
  return testDeps ?? realDeps();
}

async function collectVoices(
  d: VoiceoverDeps,
  key: string,
  onlyOwn: boolean,
): Promise<SavedVoice[]> {
  const out: SavedVoice[] = [];
  let token: string | null = null;
  for (let page = 0; page < 6; page++) {
    const res = await d.listVoices(key, { token });
    if (!res.ok) break;
    for (const v of res.items) {
      if (onlyOwn && !v.own) continue;
      out.push({
        voiceId: v.id,
        name: neutralVoiceText(v.name) ?? "Голос",
        language: neutralVoiceText(v.language),
        gender: v.gender,
        previewUrl: v.preview,
        source: "saved",
      });
    }
    token = res.next;
    if (!token) break;
  }
  return out;
}

/** Голоса, доступные пользователю: встроенные голоса xReels и сохранённые голоса из модуля голосов. */
export async function listSavedVoices(
  userId: string,
): Promise<{ voices: SavedVoice[]; savedVoicesAvailable: boolean }> {
  const d = await deps();
  const voices = builtinVoices();
  const seen = new Set(voices.map((v) => v.voiceId));
  let saved = false;
  const userKey = await d.userKey(userId).catch(() => null);
  if (userKey) {
    saved = true;
    for (const v of await collectVoices(d, userKey, false)) {
      if (!seen.has(v.voiceId)) {
        seen.add(v.voiceId);
        voices.push(v);
      }
    }
  }
  const site = d.siteKey();
  if (site && site !== userKey) {
    for (const v of await collectVoices(d, site, true)) {
      if (!seen.has(v.voiceId)) {
        seen.add(v.voiceId);
        voices.push(v);
      }
    }
  }
  // Свои клонированные голоса пользователя - только его собственные.
  const cloned = await (await import("./voice-clone.server")).listClonedVoices(userId);
  for (const v of cloned) {
    if (!seen.has(v.voiceId)) {
      seen.add(v.voiceId);
      const { createdAt: _c, ...rest } = v;
      voices.push(rest);
    }
  }
  return { voices, savedVoicesAvailable: saved };
}

type Resolved =
  | { ok: true; key: string; voice: SavedVoice; cloneRef?: string }
  | { ok: false; error: "voice_missing" | "voice_invalid" | "unavailable" };

async function resolveVoice(
  d: VoiceoverDeps,
  userId: string,
  rawVoiceId: string | undefined,
  opts: { estimate?: boolean } = {},
): Promise<Resolved> {
  const requested = (rawVoiceId ?? "").trim();
  if (!requested) return { ok: false, error: "voice_missing" };
  const catalog = findCatalogVoice(requested);
  const voiceId = catalog ? catalog.voiceId : requested;
  if (!catalog && !isVoiceIdShape(voiceId)) return { ok: false, error: "voice_invalid" };
  if (isBuiltinVoiceId(voiceId)) {
    // Для расчёта стоимости ключ озвучки не нужен: достаточно, что голос есть в списке.
    // Встроенный голос озвучивается ключом xReels, а если его нет - ключом модуля голосов пользователя.
    const key = d.siteKey() ?? (await d.userKey(userId).catch(() => null)) ?? "";
    if (!key && !opts.estimate) return { ok: false, error: "unavailable" };
    const b = builtinVoices().find((v) => v.voiceId === voiceId)!;
    return { ok: true, key, voice: b };
  }
  const { isClonedVoiceId } = await import("./voice-clone");
  if (isClonedVoiceId(voiceId)) {
    const own = await (await import("./voice-clone.server")).findClonedVoice(userId, voiceId);
    if (!own) return { ok: false, error: "voice_invalid" };
    const { createdAt: _c, referencePath, ...rest } = own;
    return { ok: true, key: "", voice: rest, cloneRef: referencePath };
  }
  const userKey = await d.userKey(userId).catch(() => null);
  if (userKey) {
    const found = (await collectVoices(d, userKey, false)).find((v) => v.voiceId === voiceId);
    if (found) return { ok: true, key: userKey, voice: found };
  }
  const site = d.siteKey();
  if (site) {
    const found = (await collectVoices(d, site, true)).find((v) => v.voiceId === voiceId);
    if (found) return { ok: true, key: site, voice: found };
  }
  return { ok: false, error: "voice_invalid" };
}

export type VoiceoverInput = {
  text?: string | undefined;
  voiceId?: string | undefined;
  language?: string | undefined;
};

export type VoiceoverError =
  | "text_missing"
  | "text_too_long"
  | "language"
  | "voice_missing"
  | "voice_invalid"
  | "subscription"
  | "unavailable"
  | "insufficient_credits"
  | "voice_failed"
  | "save";

export const VOICEOVER_ERROR_TEXT: Record<VoiceoverError, string> = {
  text_missing: "Передай text - текст для озвучки.",
  text_too_long: "Текст слишком длинный: максимум " + VOICEOVER_TEXT_MAX + " символов.",
  language: "language: ru или en.",
  voice_missing: "Передай voiceId - сохранённый голос. Список голосов: list_voices.",
  voice_invalid: "Такого сохранённого голоса нет. Выбери voiceId из списка list_voices.",
  subscription: "Озвучка работает по подписке.",
  unavailable: "Озвучка сейчас недоступна. Попробуй ещё раз через минуту.",
  insufficient_credits: "Кредитов не хватает, озвучка не запущена и ничего не списано.",
  voice_failed: "Не получилось сделать озвучку. Кредиты возвращены, попробуй ещё раз.",
  save: "Не получилось сохранить аудио. Кредиты возвращены, попробуй ещё раз.",
};

type Prepared =
  | {
      ok: true;
      text: string;
      language: VoiceoverLanguage;
      voice: SavedVoice;
      key: string;
      cloneRef?: string;
      estimatedSeconds: number;
      estimatedCredits: number;
      balance: number;
    }
  | { ok: false; error: VoiceoverError; estimatedCredits?: number; balance?: number };

async function prepare(
  userId: string,
  input: VoiceoverInput,
  opts: { estimate?: boolean } = {},
): Promise<Prepared> {
  const d = await deps();
  const text = (input.text ?? "").replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, error: "text_missing" };
  if (text.length > VOICEOVER_TEXT_MAX) return { ok: false, error: "text_too_long" };
  const langRaw = (input.language ?? "ru").trim().toLowerCase();
  if (!(langRaw === "ru" || langRaw === "en")) return { ok: false, error: "language" };
  const language = langRaw as VoiceoverLanguage;
  // Расчёт стоимости ничего не запускает, поэтому доступен и без подписки.
  if (!opts.estimate) {
    const block = await d.access(userId);
    if (block === "subscription") return { ok: false, error: "subscription" };
    if (block) return { ok: false, error: "unavailable" };
  }
  const voice = await resolveVoice(d, userId, input.voiceId, opts);
  if (!voice.ok) return { ok: false, error: voice.error };
  const est = estimateVoiceover(text);
  const balance = await d.balance(userId);
  return {
    ok: true,
    text,
    language,
    voice: voice.voice,
    key: voice.key,
    ...(voice.cloneRef ? { cloneRef: voice.cloneRef } : {}),
    ...est,
    balance,
  };
}

export type VoiceoverEstimateResult =
  | {
      ok: true;
      dryRun: true;
      text: string;
      voiceId: string;
      voiceName: string;
      language: VoiceoverLanguage;
      estimatedSeconds: number;
      estimatedCredits: number;
      balance: number;
      balanceAfterIfRun: number;
      enoughCredits: boolean;
    }
  | {
      ok: false;
      error: VoiceoverError;
      message: string;
      estimatedCredits?: number;
      balance?: number;
    };

/** Стоимость до запуска: ничего не синтезирует и не списывает. */
export async function estimateVoiceoverFor(
  userId: string,
  input: VoiceoverInput,
): Promise<VoiceoverEstimateResult> {
  const p = await prepare(userId, input, { estimate: true });
  if (!p.ok) return { ok: false, error: p.error, message: VOICEOVER_ERROR_TEXT[p.error] };
  return {
    ok: true,
    dryRun: true,
    text: p.text,
    voiceId: p.voice.voiceId,
    voiceName: p.voice.name,
    language: p.language,
    estimatedSeconds: p.estimatedSeconds,
    estimatedCredits: p.estimatedCredits,
    balance: p.balance,
    balanceAfterIfRun: p.balance - p.estimatedCredits,
    enoughCredits: p.balance >= p.estimatedCredits,
  };
}

export type VoiceoverResult =
  | {
      ok: true;
      audioUrl: string;
      storagePath: string;
      fileId: string;
      voiceId: string;
      voiceName: string;
      language: VoiceoverLanguage;
      text: string;
      durationSec: number | null;
      estimatedCredits: number;
      creditsCharged: number;
      balanceAfter: number;
      format: "mp3";
    }
  | {
      ok: false;
      error: VoiceoverError;
      message: string;
      estimatedCredits?: number;
      balance?: number;
    };

/** Озвучка текста сохранённым голосом. Списывает estimatedCredits у всех пользователей, включая админов. */
export async function generateVoiceover(
  userId: string,
  input: VoiceoverInput,
): Promise<VoiceoverResult> {
  const d = await deps();
  const p = await prepare(userId, input);
  if (!p.ok) return { ok: false, error: p.error, message: VOICEOVER_ERROR_TEXT[p.error] };
  if (p.balance < p.estimatedCredits) {
    return {
      ok: false,
      error: "insufficient_credits",
      message:
        "Кредитов не хватает: нужно " +
        p.estimatedCredits +
        ", на балансе " +
        p.balance +
        ". Озвучка не запущена и ничего не списано.",
      estimatedCredits: p.estimatedCredits,
      balance: p.balance,
    };
  }
  const debit = await d.debit(userId, p.estimatedCredits, "voiceover:" + p.voice.voiceId);
  if (!debit.ok) {
    if (debit.reason === "insufficient") {
      return {
        ok: false,
        error: "insufficient_credits",
        message: VOICEOVER_ERROR_TEXT.insufficient_credits,
        estimatedCredits: p.estimatedCredits,
        balance: p.balance,
      };
    }
    return {
      ok: false,
      error: "save",
      message: "Не получилось списать кредиты. Озвучка не запущена, попробуй ещё раз.",
    };
  }
  const refund = () =>
    d.refund(userId, p.estimatedCredits, "voiceover_refund").catch(() => undefined);
  // Синтез сам ставит русские ударения в копию текста для озвучки.
  const tts = p.cloneRef
    ? await (
        await import("./voice-clone.server")
      ).synthesizeClonedVoice(p.cloneRef, p.text, p.language)
    : await d.synthesize(p.key, p.voice.voiceId, p.text, p.language);
  if (!tts.ok) {
    await refund();
    return { ok: false, error: "voice_failed", message: VOICEOVER_ERROR_TEXT.voice_failed };
  }
  const saved = await d.store(userId, tts.audio);
  if (!saved) {
    await refund();
    return { ok: false, error: "save", message: VOICEOVER_ERROR_TEXT.save };
  }
  const duration = await d.duration(tts.audio).catch(() => null);
  return {
    ok: true,
    audioUrl: saved.audioUrl,
    storagePath: saved.storagePath,
    fileId: saved.fileId,
    voiceId: p.voice.voiceId,
    voiceName: p.voice.name,
    language: p.language,
    text: p.text,
    durationSec: duration == null ? null : Math.round(duration * 10) / 10,
    estimatedCredits: p.estimatedCredits,
    creditsCharged: p.estimatedCredits,
    balanceAfter: debit.balance,
    format: "mp3",
  };
}
