/**
 * Референсы для MCP generate_media: фото, видео и голос из «Моего контента», «Моих аватаров» или загрузкой.
 * Чистые правила: какой слот модели подходит, лимиты длины и подсказка в описании.
 */
import { z } from "zod";
import {
  hasFrameRefConflict,
  maxSlotItems,
  type ContentModel,
  type ContentSlot,
} from "./content-models";
import { mcpMediaModels, mcpModelName } from "./mcp-media";

export type RefType = "image" | "video" | "audio";
export type RefRole = "reference" | "passport" | "voice" | "firstFrame" | "lastFrame";

export const MCP_REFS_PARAM = "_mcp_refs";
export const MCP_REFS_MAX = 20;
/** Встроенный base64: до 8 МБ файла. Больше - через upload_media. */
export const MCP_INLINE_MAX_BYTES = 8 * 1024 * 1024;
export const MCP_INLINE_MAX_CHARS = Math.ceil((MCP_INLINE_MAX_BYTES * 4) / 3) + 200;
export const MCP_UPLOAD_MAX_BYTES = 100 * 1024 * 1024;
/** Загрузка по ссылке uploadUrl (upload_media): до 300 МБ, единый лимит готового видео (XR-MEDIA-016). */
export const MCP_LINK_UPLOAD_MAX_BYTES = 300 * 1024 * 1024;

export const mcpReferenceArg = z.union([
  z.string().trim().min(1).max(120),
  z
    .object({
      id: z.string().trim().min(1).max(120).optional(),
      fileBase64: z.string().min(16).max(MCP_INLINE_MAX_CHARS).optional(),
      fileName: z.string().max(200).optional(),
      role: z.enum(["reference", "passport", "voice", "firstFrame", "lastFrame"]).optional(),
      start: z.number().min(0).max(3600).optional(),
      seconds: z.number().min(2).max(600).optional(),
    })
    .strict()
    .refine((r) => Boolean(r.id) !== Boolean(r.fileBase64), "Передай либо id, либо fileBase64"),
]);
export type McpReferenceArg = z.infer<typeof mcpReferenceArg>;

export const mcpReferenceSchema = {
  type: "array",
  maxItems: MCP_REFS_MAX,
  description:
    "Референсы: фото, видео или аудио. Каждый элемент - id строкой или объект. id: материал из list_library, файл или весь паспорт из «Моих аватаров» (поле avatars) либо файл из upload_media. Вместо id можно передать fileBase64.",
  items: {
    anyOf: [
      { type: "string" },
      {
        type: "object",
        properties: {
          id: { type: "string", description: "id материала, файла аватара, аватара или загрузки" },
          fileBase64: { type: "string", description: "Файл в base64 до 8 МБ вместо id" },
          fileName: { type: "string", description: "Имя файла для fileBase64" },
          role: {
            type: "string",
            enum: ["reference", "passport", "voice", "firstFrame", "lastFrame"],
            description:
              "reference - как есть; passport - видеопаспорт: видео и голос из его аудиодорожки; voice - только голос (из видео извлекается аудиодорожка); firstFrame и lastFrame - первый и последний кадр",
          },
          start: { type: "number", description: "С какой секунды взять отрезок видео или аудио" },
          seconds: { type: "number", description: "Сколько секунд взять из видео или аудио" },
        },
        additionalProperties: false,
      },
    ],
  },
};

export type ResolvedRef = {
  id: string;
  type: RefType;
  source: "content" | "reel" | "avatar" | "upload";
  bucket: string;
  path: string;
  role: RefRole;
  start?: number | undefined;
  seconds?: number | undefined;
  avatar?: { id: string; name: string; description: string; traits: string } | undefined;
  /** Видео аватара без явной роли: если в нём есть звук, голос тоже уходит референсом. */
  autoVoice?: boolean | undefined;
};

export type PlannedRef = ResolvedRef & {
  slot: ContentSlot;
  extractAudio: boolean;
  optional?: boolean;
};

export type AcceptedRef = {
  id: string;
  type: RefType;
  slot: string;
  source: string;
  status: "accepted";
  tag?: string;
  extractedFrom?: string;
  seconds?: number;
  note?: string;
};

const TYPE_RU: Record<RefType, string> = { image: "фото", video: "видео", audio: "аудио" };

export function slotFor(model: ContentModel, type: RefType, role: RefRole): ContentSlot | null {
  const has = (s: ContentSlot) => model.slots.includes(s);
  if (role === "firstFrame" || role === "lastFrame")
    return type === "image" && has(role) ? role : null;
  if (type === "image") {
    if (model.group === "image") return has("refs") ? "refs" : null;
    return has("imageRefs") ? "imageRefs" : null;
  }
  if (type === "video") return has("videoRefs") ? "videoRefs" : null;
  return has("audioRefs") ? "audioRefs" : null;
}

export function modelsSupporting(type: RefType): string[] {
  return mcpMediaModels()
    .filter((m) => slotFor(m, type, "reference"))
    .map(mcpModelName);
}

const isHappy = (m: ContentModel) => m.id === "happywan" || m.id === "happywan-prime";

/** Суммарная длина видео- и аудиореференсов, которую принимает модель. */
export function refBudget(model: ContentModel): { video: number; audio: number; min: number } {
  if (isHappy(model)) return { video: 45, audio: 45, min: 2 };
  if (model.id === "muse-video-2" || model.id === "seedance-2-5" || model.id === "seedance-2-6")
    return { video: 30, audio: 30, min: 2 };
  return { video: 15, audio: 15, min: 2 };
}

export function refTag(model: ContentModel, type: RefType, n: number): string {
  const base = type === "image" ? "Image" : type === "video" ? "Video" : "Audio";
  return (isHappy(model) ? "" : "@") + base + n;
}

/** Раскладывает референсы по слотам. Любой неподдерживаемый - ошибка до списания. */
export function planReferences(
  model: ContentModel,
  refs: readonly ResolvedRef[],
): { ok: true; plan: PlannedRef[] } | { ok: false; error: string } {
  const name = mcpModelName(model);
  const plan: PlannedRef[] = [];
  const unsupported = (r: ResolvedRef, type: RefType) => {
    if (r.role === "firstFrame" || r.role === "lastFrame")
      return `Модель «${name}» не принимает такой ${r.role === "firstFrame" ? "первый" : "последний"} кадр (${r.id}). Кредиты не списаны.`;
    return `Модель «${name}» не поддерживает референс типа «${TYPE_RU[type]}» (${r.id}). Кредиты не списаны. Поддерживают: ${modelsSupporting(type).join(", ")}.`;
  };
  for (const r of refs) {
    if (r.role === "passport" || r.role === "voice") {
      if (r.type === "image")
        return {
          ok: false,
          error: `Роль ${r.role} нужна для видео или аудио, а ${r.id} - фото. Кредиты не списаны.`,
        };
      if (r.role === "passport" && r.type === "video") {
        const v = slotFor(model, "video", "reference");
        if (!v) return { ok: false, error: unsupported(r, "video") };
        plan.push({ ...r, slot: v, extractAudio: false });
      }
      const a = slotFor(model, "audio", "reference");
      if (!a) return { ok: false, error: unsupported(r, "audio") };
      plan.push({ ...r, type: "audio", slot: a, extractAudio: r.type === "video" });
      continue;
    }
    const slot = slotFor(model, r.type, r.role);
    if (!slot) return { ok: false, error: unsupported(r, r.type) };
    plan.push({ ...r, slot, extractAudio: false });
    if (
      r.autoVoice &&
      r.type === "video" &&
      slotFor(model, "audio", "reference") &&
      !refs.some((o) => o.type === "audio" || o.role === "passport" || o.role === "voice") &&
      !plan.some((o) => o.optional)
    )
      plan.push({ ...r, type: "audio", slot: "audioRefs", extractAudio: true, optional: true });
  }
  const bySlot: Partial<Record<ContentSlot, PlannedRef[]>> = {};
  for (const p of plan) (bySlot[p.slot] ??= []).push(p);
  for (const [slot, list] of Object.entries(bySlot) as [ContentSlot, PlannedRef[]][]) {
    const max = maxSlotItems(model, slot);
    if (list.length > max)
      return {
        ok: false,
        error: `Модель «${name}» принимает не больше ${max} референсов типа «${TYPE_RU[list[0]!.type]}», передано ${list.length}. Кредиты не списаны.`,
      };
  }
  if (
    model.id === "muse-video-2" &&
    bySlot.firstFrame &&
    (bySlot.imageRefs?.length ?? 0) + 1 > maxSlotItems(model, "imageRefs")
  )
    return {
      ok: false,
      error: `Модель «${name}» принимает не больше ${maxSlotItems(model, "imageRefs")} изображений вместе с первым кадром. Кредиты не списаны.`,
    };
  if (hasFrameRefConflict(model, bySlot) || (bySlot.lastFrame && !bySlot.firstFrame))
    return {
      ok: false,
      error: `У модели «${name}» первый и последний кадр нельзя совмещать с другими референсами, а последний кадр нужен вместе с первым. Кредиты не списаны.`,
    };
  if (
    ["seedance-2-mini", "seedance-2-fast", "seedance-2-pro"].includes(model.id) &&
    bySlot.audioRefs &&
    !bySlot.imageRefs &&
    !bySlot.videoRefs
  )
    return {
      ok: false,
      error: `Модель «${name}» принимает аудиореференс только вместе с фото или видео. Кредиты не списаны.`,
    };
  return { ok: true, plan };
}

/** Делит бюджет длины между референсами: короткие остаются целиком, длинные ужимаются. */
export function splitBudget(durations: readonly number[], budget: number): number[] {
  const total = durations.reduce((a, b) => a + b, 0);
  if (total <= budget) return [...durations];
  const out = durations.map(() => 0);
  let left = budget;
  const order = durations.map((d, i) => [d, i] as const).sort((a, b) => a[0] - b[0]);
  order.forEach(([d, i], k) => {
    const share = left / (order.length - k);
    out[i] = Math.floor(Math.min(d, share) * 10) / 10;
    left -= out[i]!;
  });
  return out;
}

/** Подсказка модели, как использовать референсы, если в описании их не назвали. */
export function withReferenceHint(
  model: ContentModel,
  prompt: string,
  accepted: readonly AcceptedRef[],
  plan: readonly PlannedRef[],
): string {
  const parts: string[] = [];
  if (model.group === "video") {
    for (const type of ["image", "video", "audio"] as const) {
      const tags = accepted.filter((a) => a.type === type && a.tag).map((a) => a.tag!);
      const word = type === "image" ? "Image" : type === "video" ? "Video" : "Audio";
      if (!tags.length || new RegExp(word + "\\d", "i").test(prompt)) continue;
      if (type === "audio") parts.push(`Use ${tags.join(", ")} for the voice and audio.`);
      else
        parts.push(
          `Keep the character identity, face and appearance exactly as in ${tags.join(", ")}.`,
        );
    }
  }
  const avatars = new Map<string, NonNullable<ResolvedRef["avatar"]>>();
  for (const p of plan) if (p.avatar) avatars.set(p.avatar.id, p.avatar);
  for (const a of avatars.values()) {
    const text = [a.name, a.description, a.traits].filter(Boolean).join(". ");
    if (text) parts.push(`Character: ${text}`);
  }
  if (!parts.length) return prompt;
  const room = model.promptMaxChars - prompt.length - 1;
  return room > 20 ? `${parts.join(" ").slice(0, room)} ${prompt}` : prompt;
}

export function readAcceptedRefs(params: unknown): AcceptedRef[] {
  const raw =
    params && typeof params === "object"
      ? (params as Record<string, unknown>)[MCP_REFS_PARAM]
      : null;
  if (typeof raw !== "string") return [];
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? (list as AcceptedRef[]) : [];
  } catch {
    return [];
  }
}

/** Тип файла по первым байтам. */
export function sniffMedia(b: Uint8Array): { type: RefType; mime: string; ext: string } | null {
  const s = (o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return { type: "image", mime: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && s(1, 3) === "PNG") return { type: "image", mime: "image/png", ext: "png" };
  if (s(0, 4) === "RIFF" && s(8, 4) === "WEBP")
    return { type: "image", mime: "image/webp", ext: "webp" };
  if (s(0, 4) === "RIFF" && s(8, 4) === "WAVE")
    return { type: "audio", mime: "audio/wav", ext: "wav" };
  if (s(0, 3) === "ID3") return { type: "audio", mime: "audio/mpeg", ext: "mp3" };
  if (s(0, 4) === "OggS") return { type: "audio", mime: "audio/ogg", ext: "ogg" };
  if (s(4, 4) === "ftyp") {
    const brand = s(8, 4);
    if (["heic", "heix", "hevc", "mif1", "msf1", "avif", "avis"].includes(brand)) return null;
    if (brand === "M4A " || brand === "M4B ")
      return { type: "audio", mime: "audio/mp4", ext: "m4a" };
    if (brand === "qt  ") return { type: "video", mime: "video/quicktime", ext: "mov" };
    return { type: "video", mime: "video/mp4", ext: "mp4" };
  }
  if (b[0] === 0xff && (b[1]! & 0xf6) === 0xf0)
    return { type: "audio", mime: "audio/aac", ext: "aac" };
  if (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)
    return { type: "audio", mime: "audio/mpeg", ext: "mp3" };
  return null;
}
