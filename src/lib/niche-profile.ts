/**
 * «Ниша» - свободный профиль человека вместо выбора из готового списка.
 * Хранится в тех же колонках profiles, что и раньше (имя, фамилия, сайт, соцсети - 0056,
 * что продаёшь, аудитория, о себе, заметки - 0013), отдельной миграции не нужно.
 * Здесь только чистые функции: краткое описание для промптов генерации, значение по умолчанию
 * для людей со старым готовым направлением и перенос ответов распаковки в поля «Ниши».
 */
import { sanitizeDashes } from "./hook-text";
import { cleanSubtype, knownSubtype, nicheById, nichePrompt, normalizeNicheId } from "./cabinet-content";
import type { UnpackAnswers, UnpackProfile } from "./unpack";

/** Сколько знаков в кратком описании ниши для промпта. */
export const NICHE_DESC_MAX = 220;

export type NicheProfileFields = {
  product?: string | null;
  audience?: string | null;
  about?: string | null;
};

function oneLine(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return sanitizeDashes(raw).replace(/\s+/g, " ").trim();
}

function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const part = text.slice(0, max);
  const space = part.lastIndexOf(" ");
  return (space > max * 0.6 ? part.slice(0, space) : part).replace(/[\s,;:.\-]+$/, "");
}

function firstSentence(text: string, max: number): string {
  const first = text.split(/(?<=[.!?])\s/)[0] ?? text;
  return cut(first.replace(/[.!?]+$/, ""), max);
}

/**
 * Краткое описание ниши по свободным полям: «подбор квартир в новостройках, для семей с детьми».
 * Нет «Что продаёшь» - берём первую фразу «О себе»; нет и её - аудиторию. Пусто - "".
 */
export function nicheDescription(fields: NicheProfileFields | null | undefined): string {
  const product = cut(oneLine(fields?.product), 110);
  const audience = cut(oneLine(fields?.audience), 90);
  const about = firstSentence(oneLine(fields?.about), 120);
  let out = "";
  if (product) out = audience ? `${product}, для ${audience}` : product;
  else if (about) out = audience ? `${about}, для ${audience}` : about;
  else if (audience) out = `для ${audience}`;
  return cut(out, NICHE_DESC_MAX);
}

/** Есть ли в свободных полях хоть что-то, из чего складывается ниша. */
export function hasNicheContent(fields: NicheProfileFields | null | undefined): boolean {
  return Boolean(
    oneLine(fields?.product) || oneLine(fields?.about) || oneLine(fields?.audience),
  );
}

/**
 * Ниша для промптов генерации: описание из свободных полей, а если они пустые -
 * подпись старого готового направления (люди, которые выбрали его раньше, продолжают работать).
 * id и personal нужны для примеров стиля и «личной» подачи.
 */
export function nicheForPrompt(
  niche: unknown,
  subtype: string | null | undefined,
  fields: NicheProfileFields | null | undefined,
): { id: ReturnType<typeof nichePrompt>["id"]; label: string; personal: boolean; free: boolean } {
  const preset = nichePrompt(niche, subtype);
  const desc = nicheDescription(fields);
  return desc ? { ...preset, label: desc, free: true } : { ...preset, free: false };
}

/**
 * Старое готовое направление -> значение для «Что продаёшь», пока человек его не заполнил:
 * «Недвижимость (риелтор)», «МЛМ / сетевой бизнес», «психолог». Личный блог без подтипа - пусто.
 */
export function legacyProductDefault(niche: unknown, subtype: string | null | undefined): string {
  const id = normalizeNicheId(niche);
  if (!id) return "";
  const sub = cleanSubtype(id, subtype);
  const known = knownSubtype(id, sub);
  const detail = known ? known.prompt : sub;
  if (id === "blog") return detail && !known?.personal ? detail.charAt(0).toUpperCase() + detail.slice(1) : "";
  const base = nicheById(id).label;
  return detail ? `${base} (${detail})` : base;
}

/** Ответ распаковки в строку заметки: «Боли аудитории: …», до 300 знаков. */
const NOTE_LABELS = {
  pains: "Боли аудитории",
  desires: "Желания аудитории",
  difference: "Чем отличаюсь",
  objections: "Сомнения аудитории",
  voice: "Голос и стиль",
} as const;
const NOTE_ORDER = ["pains", "desires", "difference", "objections", "voice"] as const;
export const NICHE_NOTES_MAX = 5;
const NOTE_MAX = 300;

/** Строки заметок, которые мы сами положили из распаковки (при повторной распаковке заменяем). */
export function isUnpackNote(line: string): boolean {
  return Object.values(NOTE_LABELS).some((l) => line.startsWith(`${l}: `));
}

export type NicheFieldsFromUnpack = {
  about: string;
  audience: string;
  product: string;
  tone: "ty" | "vy";
  notes: string[];
  /** Направление ещё не было задано - ставим общее, чтобы кабинет считал нишу заполненной. */
  needsNiche: boolean;
};

/**
 * Что записать в поля «Ниши» после завершённой распаковки. Ответы анкеты главнее прежнего текста
 * («О себе», «Кому это нужно», тон), «Что продаёшь» не затираем. Заметки из распаковки
 * идут после ваших собственных, всего не больше пяти.
 */
export function nicheFieldsFromUnpack(
  answers: UnpackAnswers,
  profile: UnpackProfile | null,
  current: {
    about?: string | null;
    audience?: string | null;
    product?: string | null;
    notes?: readonly string[] | null;
    niche?: string | null;
  },
): NicheFieldsFromUnpack {
  const product = oneLine(current.product);
  // В анкету «О себе» подставляется «Продаю: …» из поля «Что продаёшь» - обратно не дублируем.
  let about = oneLine(answers.about);
  if (product) about = about.replace(`Продаю: ${product}`, "").replace(/^[\s.]+|[\s.]+$/g, "").trim();
  if (!about) about = oneLine(current.about);
  const audience = cut(oneLine(answers.audience) || oneLine(current.audience), 200);
  const own = (current.notes ?? []).map((n) => oneLine(n)).filter((n) => n && !isUnpackNote(n));
  const derived: string[] = [];
  for (const k of NOTE_ORDER) {
    const text = oneLine(answers[k]);
    if (text) derived.push(cut(`${NOTE_LABELS[k]}: ${text}`, NOTE_MAX));
  }
  const keepOwn = own.slice(0, Math.max(1, NICHE_NOTES_MAX - Math.min(derived.length, 3)));
  const notes = [...keepOwn, ...derived].slice(0, NICHE_NOTES_MAX);
  return {
    about: cut(about, 600),
    audience,
    product: product || cut(oneLine(profile?.direction), 160),
    tone: answers.tone === "vy" ? "vy" : "ty",
    notes,
    needsNiche: !normalizeNicheId(current.niche),
  };
}
