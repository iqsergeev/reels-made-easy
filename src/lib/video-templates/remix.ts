/** Чистые правила ремикса шаблона: описание объекта и текст озвучки. */
export const TEMPLATE_SCRIPT_MAX = 900;
export const TEMPLATE_PHOTOS_MAX = 6;
export const TEMPLATE_DESCRIPTION_MAX = 3000;

const clean = (s: string) =>
  s
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

/** Запасной текст озвучки из описания объекта: первые законченные фразы. */
export function fallbackScriptFromDescription(
  description: string,
  lang: "ru" | "en" = "ru",
  property = true,
): string {
  const text = stripListMarkers(description);
  if (!text) return "";
  const parts = text.split(/(?<=[.!?])\s+/);
  let out = "";
  for (const p of parts) {
    if ((out + " " + p).trim().length > 420) break;
    out = (out + " " + p).trim();
  }
  if (!out) out = text.slice(0, 420).replace(/\s+\S*$/, "");
  if (!/[.!?]$/.test(out)) out += ".";
  if (!property) return out;
  return (
    out +
    (lang === "en" ? " Message me to book a viewing." : " Напиши мне, и договоримся о просмотре.")
  );
}

export function cleanTemplateScript(s: string): string {
  return clean(s).slice(0, TEMPLATE_SCRIPT_MAX);
}

/** Убирает маркеры списка в начале строк и лишний дефис в начале текста. */
export function stripListMarkers(s: string): string {
  const lines = s
    .replace(/[\u2014\u2013]/g, "-")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•·▪●◦]+|\d{1,2}[.)])\s+/, "").trim())
    .filter(Boolean);
  return clean(lines.join(" "))
    .replace(/^(?:[-*•·▪●◦]+\s*)+/, "")
    .trim();
}

/** Текст озвучки, собранный из описания: без маркеров, заголовков и кавычек вокруг. */
export function cleanGeneratedScript(s: string): string {
  let out = stripListMarkers(s.replace(/\*\*/g, ""));
  out = out.replace(/^(?:текст(?: озвучки)?|озвучка|диктор|voiceover|script)\s*:\s*/i, "");
  if (/^["«“].*["»”]$/.test(out) && !/["«»“”]/.test(out.slice(1, -1))) out = out.slice(1, -1);
  return cleanTemplateScript(stripListMarkers(out));
}

/** Инструкция модели для озвучки по описанию: только факты из описания. */
export function descriptionScriptInstructions(title: string, lang: "ru" | "en"): string {
  if (lang === "en")
    return [
      `Write a spoken voiceover of up to 25 seconds for a vertical reel. The format name "${title}" is only a hint for tone: do not take any facts from it and do not mention it.`,
      "Use only facts explicitly stated in the user's description.",
      "Do not add any properties, features, numbers, locations, amenities or qualities that are not in the description.",
      "Do not add descriptive or evaluative adjectives (big, cozy, spacious, modern, bright, beautiful, premium and similar) unless the description itself uses them.",
      "Keep the description's own wording for every property. If there are few facts, write a shorter text instead of padding it. Keep numbers as digits and spell out units and currency for speech (150 square meters).",
      "Return one plain paragraph of spoken text only: no title, no list markers, no quotes, no stage directions.",
    ].join(" ");
  return [
    `Напиши текст озвучки до 25 секунд (не больше 60 слов) для вертикального ролика. Название формата «${title}» задаёт только тон: не бери из него фактов и не упоминай его.`,
    "Используй только факты, которые прямо написаны в описании пользователя.",
    "Не добавляй свойств, характеристик, цифр, мест, удобств и качеств, которых нет в описании.",
    "Не добавляй описательных и оценочных прилагательных (большой, уютный, просторный, современный, светлый, красивый, премиальный и подобных), если их нет в самом описании.",
    "Каждое свойство передавай словами из описания. Если фактов мало, сделай текст короче и не растягивай его. Числа оставляй цифрами, а единицы и валюту пиши словами для озвучки: 180 квадратных метров, 24 миллиона рублей.",
    "Обращение на «ты», только короткий дефис.",
    "Верни один сплошной абзац текста для озвучки: без заголовка, без маркеров списка, без кавычек и ремарок.",
  ].join(" ");
}
