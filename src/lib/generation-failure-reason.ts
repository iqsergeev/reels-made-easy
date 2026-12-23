export type FailureLang = "ru" | "en";

const MSG = {
  moderation: { ru: "Не прошло модерацию - попробуй переформулировать запрос", en: "Blocked by safety filter - try rephrasing the prompt" },
  busy: { ru: "Сервер был перегружен - попробуй запустить ещё раз", en: "Server was busy - try running it again" },
  file: { ru: "Не подошёл файл - попробуй другую картинку или видео", en: "File wasn't accepted - try another image or video" },
  other: { ru: "Не получилось создать - попробуй ещё раз", en: "Couldn't generate - try again" },
} as const;

const MODERATION = /sensitive|safety|policy|nsfw|moderat|flagged|content_filter|prohibited|violat/i;
const BUSY = /timeout|timed out|\b429\b|rate limit|\b50[234]\b|overload|busy/i;
const FILE = /image|video|format|resolution|size|url|download|corrupt|unsupported/i;

/** Короткая понятная причина неудачной генерации без технических кодов и названий провайдеров. */
export function formatGenerationFailureReason(error: string | null | undefined, lang: FailureLang): string {
  const e = String(error ?? "");
  if (MODERATION.test(e)) return MSG.moderation[lang];
  if (BUSY.test(e)) return MSG.busy[lang];
  if (FILE.test(e)) return MSG.file[lang];
  return MSG.other[lang];
}
