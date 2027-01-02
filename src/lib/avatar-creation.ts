/**
 * «Создать свой аватар»: фото-паспорт персонажа и короткая видеокарточка с голосом пользователя.
 * Чистые правила: модели, параметры, стоимость и тексты генерации.
 */
import { contentModel, contentUnitCost } from "./content-models";

export const AVATAR_PHOTO_MODEL = "nano-banana-pro";
export const AVATAR_PHOTO_ASPECT = "16:9";
export const AVATAR_PHOTO_PARAMS = { size: "2K", count: 1 } as const;

export const AVATAR_VIDEO_MODEL = "happywan";
export const AVATAR_VIDEO_ASPECT = "16:9";
export const AVATAR_VIDEO_SECONDS = 8;
export const AVATAR_VIDEO_PARAMS = {
  duration: AVATAR_VIDEO_SECONDS,
  quality: "720p",
  sound: true,
} as const;

export const AVATAR_MAX_PHOTOS = 4;
export const AVATAR_VOICE_MIN_SEC = 3;
export const AVATAR_VOICE_MAX_SEC = 15;

/** Служебная метка в параметрах генерации: по ней сервер продолжает сборку аватара. */
export const AVATAR_JOB_PARAM = "_avatar_job";

export type AvatarCreationStatus =
  "starting" | "photo" | "video_starting" | "video" | "done" | "failed";
export const ACTIVE_AVATAR_STATUSES: readonly AvatarCreationStatus[] = [
  "starting",
  "photo",
  "video_starting",
  "video",
];

export type AvatarCreation = {
  id: string;
  avatarId: string | null;
  name: string;
  status: AvatarCreationStatus;
  error: string | null;
  cost: number;
  createdAt: string;
};

export type AvatarCreationQuote = {
  photo: number;
  video: number;
  total: number;
  seconds: number;
};

export function avatarCreationQuote(): AvatarCreationQuote {
  const photo = contentUnitCost(contentModel(AVATAR_PHOTO_MODEL), {
    ...AVATAR_PHOTO_PARAMS,
    aspect: AVATAR_PHOTO_ASPECT,
  });
  const video = contentUnitCost(contentModel(AVATAR_VIDEO_MODEL), {
    ...AVATAR_VIDEO_PARAMS,
    aspect: AVATAR_VIDEO_ASPECT,
  });
  return { photo, video, total: photo + video, seconds: AVATAR_VIDEO_SECONDS };
}

export function avatarPhotoPrompt(lang: "ru" | "en", traits: string): string {
  const extra = traits.trim();
  if (lang === "en") {
    return (
      "Create a photorealistic character reference sheet of the person from the attached photos. " +
      "Plain light neutral studio background. On the left: full-body front view and full-body back view. " +
      "On the right: a large close-up portrait of the face in three-quarter view. " +
      "Strictly preserve the exact face identity, natural facial geometry, symmetry, head shape, eye/nose/mouth/jaw proportions, hairstyle, skin tone, body proportions and outfit from the attached photos. " +
      "Natural 50mm-85mm portrait lens perspective, upright orientation, zero stretching, zero warping, zero facial distortion. " +
      "Soft even studio lighting. No text, no labels, no frames." +
      (extra ? " Details: " + extra : "")
    );
  }
  return (
    "Создай фотореалистичную карточку персонажа по прикреплённым фото. " +
    "Однотонный светлый нейтральный студийный фон. Слева: вид в полный рост спереди и вид в полный рост со спины. " +
    "Справа: крупный портрет лица в три четверти. " +
    "Строго сохрани точную узнаваемость лица, естественную геометрию, симметрию, форму головы, пропорции глаз, носа, губ и челюсти, причёску, тон кожи, пропорции тела и одежду с прикреплённых фото. " +
    "Естественная портретная оптика 50-85 мм, вертикальное положение без перекосов, растягивания и искажений лица. " +
    "Мягкий ровный студийный свет. Без текста, подписей и рамок." +
    (extra ? " Детали: " + extra : "")
  );
}

export function avatarVideoPrompt(lang: "ru" | "en"): string {
  if (lang === "en") {
    return (
      "Create an 8-second character video card on a neutral background. " +
      "Show the face in close-up, in profile, in three-quarter view and the full body. " +
      "The character naturally turns their head, smiles, looks surprised and says the line from the attached audio Audio1. " +
      "Keep the voice timbre, appearance, proportions and outfit. Sync lip movement with speech. No music and no subtitles."
    );
  }
  return (
    "Создай восьмисекундную видеокарточку персонажа на нейтральном фоне. " +
    "Покажи его лицо крупным планом, в профиль, в три четверти и в полный рост. " +
    "Персонаж естественно поворачивает голову, улыбается, удивляется и произносит реплику из прикреплённой аудиозаписи Audio1. " +
    "Сохрани тембр голоса, внешность, пропорции и одежду. Синхронизируй движение губ с речью. Без музыки и субтитров."
  );
}

export function isActiveAvatarCreation(status: string): boolean {
  return (ACTIVE_AVATAR_STATUSES as readonly string[]).includes(status);
}
