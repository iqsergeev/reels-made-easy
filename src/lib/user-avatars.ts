/**
 * «Мои аватары»: паспорта персонажей в «Моём контенте».
 * Чистые правила без сети: типы, лимиты и подстановка паспорта в форму генерации.
 */
import {
  CONTENT_MODELS,
  DEFAULT_MODEL_ID,
  contentModel,
  maxSlotItems,
  type ContentModel,
  type ContentSlot,
} from "./content-models";

export type UserAvatarFileKind = "image" | "video" | "audio";

export type UserAvatarFile = {
  /** Постоянный ID файла: по нему файл можно передать как референс, в том числе через MCP. */
  id: string;
  kind: UserAvatarFileKind;
  name: string;
  /** Стабильный адрес storage://chat-attachments/<uid>/... для формы генерации. */
  ref: string;
  /** Временная подписанная ссылка для просмотра. */
  url: string | null;
};

export type UserAvatar = {
  id: string;
  name: string;
  description: string;
  traits: string;
  files: UserAvatarFile[];
  createdAt: string;
  updatedAt: string;
};

export const USER_AVATAR_LIMITS = {
  avatars: 50,
  name: 80,
  description: 1500,
  traits: 1500,
  image: 10,
  video: 3,
  audio: 2,
} as const;

export const USER_AVATAR_MAX_FILES =
  USER_AVATAR_LIMITS.image + USER_AVATAR_LIMITS.video + USER_AVATAR_LIMITS.audio;

export function cleanAvatarText(raw: string | null | undefined, max: number): string {
  return (raw ?? "")
    .replace(/[\u2014\u2013]/g, "-")
    .trim()
    .slice(0, max);
}

/** Свой файл в хранилище вложений: только внутри папки пользователя. */
export function isOwnAvatarPath(path: string, userId: string): boolean {
  return (
    typeof path === "string" &&
    path.length <= 500 &&
    path.startsWith(userId + "/") &&
    !path.includes("..") &&
    !path.includes("\\")
  );
}

export type AvatarRefEntry = { name: string; ref: string; url?: string | null };

export type AvatarReferencePlan = {
  model: ContentModel;
  refs: Partial<Record<ContentSlot, AvatarRefEntry[]>>;
  prompt: string;
};

/** Модель для паспорта: текущая, если она принимает нужные файлы, иначе подходящая по умолчанию. */
export function pickAvatarModel(
  files: readonly Pick<UserAvatarFile, "kind">[],
  target: "image" | "video",
  current?: ContentModel | null,
): ContentModel {
  if (target === "image") {
    if (current && current.group === "image" && !current.later && current.slots.includes("refs"))
      return current;
    return contentModel("nano-banana-pro");
  }
  const need: ContentSlot[] = [];
  if (files.some((f) => f.kind === "image")) need.push("imageRefs");
  if (files.some((f) => f.kind === "video")) need.push("videoRefs");
  if (files.some((f) => f.kind === "audio")) need.push("audioRefs");
  const fits = (m: ContentModel) =>
    m.group === "video" && !m.later && need.every((s) => m.slots.includes(s));
  if (current && fits(current)) return current;
  const def = contentModel(DEFAULT_MODEL_ID);
  if (fits(def)) return def;
  return CONTENT_MODELS.find(fits) ?? def;
}

/** Текст паспорта для описания генерации. */
export function avatarPromptText(
  avatar: Pick<UserAvatar, "name" | "description" | "traits">,
  refs: Partial<Record<ContentSlot, readonly unknown[]>>,
  lang: "ru" | "en" = "ru",
): string {
  const tokens: string[] = [];
  const add = (slot: ContentSlot, prefix: string) => {
    (refs[slot] ?? []).forEach((_, i) => tokens.push(prefix + (i + 1)));
  };
  add("refs", "@Image");
  add("imageRefs", "@Image");
  add("videoRefs", "@Video");
  add("audioRefs", "@Audio");
  const en = lang === "en";
  const lines: string[] = [];
  const head =
    (en ? "Character: " : "Персонаж: ") +
    avatar.name +
    (tokens.length ? " (" + tokens.join(", ") + ")" : "") +
    ".";
  lines.push(head);
  if (avatar.description) lines.push(avatar.description);
  if (avatar.traits) lines.push((en ? "Traits: " : "Характеристики: ") + avatar.traits);
  if (tokens.length) {
    lines.push(
      en
        ? "Keep the face, appearance and proportions exactly as in the attached references."
        : "Сохрани лицо, внешность и пропорции точно как на прикреплённых референсах.",
    );
  }
  return lines.join("\n");
}

/** Раскладывает файлы паспорта по слотам выбранной модели. */
export function planAvatarReference(
  avatar: Pick<UserAvatar, "name" | "description" | "traits" | "files">,
  target: "image" | "video",
  current?: ContentModel | null,
  lang: "ru" | "en" = "ru",
): AvatarReferencePlan {
  const model = pickAvatarModel(avatar.files, target, current);
  const refs: Partial<Record<ContentSlot, AvatarRefEntry[]>> = {};
  const fill = (slot: ContentSlot, kind: UserAvatarFileKind) => {
    if (!model.slots.includes(slot)) return;
    const list = avatar.files
      .filter((f) => f.kind === kind)
      .slice(0, maxSlotItems(model, slot))
      .map((f, i) => ({ name: avatar.name + " " + (i + 1), ref: f.ref, url: f.url }));
    if (list.length) refs[slot] = list;
  };
  if (model.group === "image") fill("refs", "image");
  else {
    fill("imageRefs", "image");
    fill("videoRefs", "video");
    fill("audioRefs", "audio");
  }
  const prompt = avatarPromptText(avatar, refs, lang).slice(0, model.promptMaxChars);
  return { model, refs, prompt };
}
