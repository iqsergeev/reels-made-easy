/**
 * «Видео с аватаром» в чате OKI: свои голоса и свои аватары пользователя (сервер).
 * - свои голоса: голоса из подключённого модуля озвучки (ключ пользователя), свои клонированные голоса,
 *   записанный голос из «Моих аватаров»;
 * - свои аватары: паспорта из «Мои аватары» и свои аватары из подключённого модуля аватаров.
 * Ключи модулей остаются на сервере, в браузер уходят только списки.
 */
import { loadModuleKey, moduleKeyLast4 } from "./module-keys.server";
import {
  avatarFileRef,
  pickOwnAvatarPortrait,
  pickOwnAvatarVoice,
  speechLanguage,
  type ExpertVoiceKind,
} from "./expert-own";

export type ExpertOwnVoice = {
  kind: ExpertVoiceKind;
  id: string;
  name: string;
  preview: string | null;
};
export type ExpertOwnAvatar = {
  source: "mine" | "module";
  id: string;
  name: string;
  image: string | null;
  /** Кадр для говорящего аватара (storage:// или ссылка). Для аватара из модуля пусто. */
  photoRef: string | null;
  hasVoice: boolean;
};

export type ExpertOwnOptions = {
  voiceModuleConnected: boolean;
  avatarModuleConnected: boolean;
  voices: ExpertOwnVoice[];
  avatars: ExpertOwnAvatar[];
};

export async function loadExpertOwnOptions(userId: string): Promise<ExpertOwnOptions> {
  const last4 = await moduleKeyLast4(userId).catch(() => ({ heygen: null, elevenlabs: null }));
  const voiceModuleConnected = Boolean(last4.elevenlabs);
  const avatarModuleConnected = Boolean(last4.heygen);

  const voices: ExpertOwnVoice[] = [];
  const avatars: ExpertOwnAvatar[] = [];

  const cloned = await import("./voice-clone.server")
    .then((m) => m.listClonedVoices(userId))
    .catch(() => []);
  for (const v of cloned)
    voices.push({ kind: "clone", id: v.voiceId, name: v.name, preview: v.previewUrl ?? null });

  const mine = await import("./user-avatars.server")
    .then((m) => m.listUserAvatars(userId))
    .catch(() => []);
  for (const a of mine) {
    const files = a.files.map((f) => ({ kind: f.kind, name: f.name, path: f.ref, url: f.url }));
    const portrait = pickOwnAvatarPortrait(files);
    const voice = pickOwnAvatarVoice(files);
    if (voice) voices.push({ kind: "avatar", id: a.id, name: a.name, preview: voice.url ?? null });
    if (portrait) {
      avatars.push({
        source: "mine",
        id: a.id,
        name: a.name,
        image: portrait.url ?? null,
        photoRef: portrait.path,
        hasVoice: Boolean(voice),
      });
    }
  }

  if (voiceModuleConnected) {
    const key = await loadModuleKey(userId, "elevenlabs");
    if (key) {
      const list = await (await import("./elevenlabs.server")).listElevenVoices(key, {});
      if (list.ok) {
        // Сначала свои голоса аккаунта (клоны и добавленные), потом остальные голоса этого аккаунта.
        const sorted = [...list.items].sort((a, b) => Number(b.own) - Number(a.own));
        for (const v of sorted)
          voices.push({ kind: "eleven", id: v.id, name: v.name, preview: v.preview ?? null });
      }
    }
  }

  if (avatarModuleConnected) {
    const key = await loadModuleKey(userId, "heygen");
    if (key) {
      const list = await (await import("./heygen.server")).listHeygenAvatars(key, { own: true });
      if (list.ok) {
        for (const a of list.items)
          avatars.push({
            source: "module",
            id: a.id,
            name: a.name,
            image: a.image,
            photoRef: null,
            hasVoice: false,
          });
      }
    }
  }

  return { voiceModuleConnected, avatarModuleConnected, voices, avatars };
}

/** Кадр выбранного аватара из «Моих аватаров». Чужой или пустой аватар - null. */
export async function resolveMyAvatarPhotoRef(
  userId: string,
  avatarId: string,
): Promise<string | null> {
  const avatar = await (
    await import("./user-avatars.server")
  )
    .getUserAvatar(userId, avatarId)
    .catch(() => null);
  if (!avatar) return null;
  const portrait = pickOwnAvatarPortrait(
    avatar.files.map((f) => ({ kind: f.kind, name: f.name, path: f.ref })),
  );
  return portrait?.path ?? null;
}

export type OwnSpeech =
  { ok: true; audio: Uint8Array } | { ok: false; error: "voice" | "own_voice" };

/**
 * Озвучка выбранным голосом. Русские ударения ставятся внутри синтеза (субтитры берут чистый сценарий).
 * preset - голос сайта, eleven - голос из модуля пользователя, clone - свой клонированный голос,
 * avatar - записанный голос из «Моих аватаров».
 */
export async function synthesizeExpertSpeech(
  userId: string,
  kind: ExpertVoiceKind,
  voiceId: string,
  script: string,
): Promise<OwnSpeech> {
  if (kind === "preset") {
    const key = process.env["ELEVENLABS_API_KEY"]?.trim();
    if (!key || !key.startsWith("sk_")) return { ok: false, error: "voice" };
    const { resolveExpertVoiceId } = await import("./expert-video");
    const tts = await (
      await import("./elevenlabs.server")
    ).synthesizeSpeech(key, resolveExpertVoiceId(voiceId), script);
    return tts.ok ? { ok: true, audio: tts.audio } : { ok: false, error: "voice" };
  }
  if (kind === "eleven") {
    const key = await loadModuleKey(userId, "elevenlabs");
    if (!key) return { ok: false, error: "own_voice" };
    const tts = await (await import("./elevenlabs.server")).synthesizeSpeech(key, voiceId, script);
    return tts.ok ? { ok: true, audio: tts.audio } : { ok: false, error: "own_voice" };
  }
  const clone = await import("./voice-clone.server");
  const lang = speechLanguage(script);
  if (kind === "clone") {
    const own = await clone.findClonedVoice(userId, voiceId);
    if (!own) return { ok: false, error: "own_voice" };
    const tts = await clone.synthesizeClonedVoice(own.referencePath, script, lang);
    return tts.ok ? { ok: true, audio: tts.audio } : { ok: false, error: "own_voice" };
  }
  const avatar = await (
    await import("./user-avatars.server")
  )
    .getUserAvatar(userId, voiceId)
    .catch(() => null);
  if (!avatar) return { ok: false, error: "own_voice" };
  const file = pickOwnAvatarVoice(
    avatar.files.map((f) => ({ kind: f.kind, name: f.name, path: f.ref })),
  );
  if (!file || !file.path.startsWith(avatarFileRef(""))) return { ok: false, error: "own_voice" };
  const path = file.path.slice(avatarFileRef("").length);
  if (!path.startsWith(userId + "/")) return { ok: false, error: "own_voice" };
  const tts = await clone.synthesizeClonedVoice(path, script, lang);
  return tts.ok ? { ok: true, audio: tts.audio } : { ok: false, error: "own_voice" };
}
