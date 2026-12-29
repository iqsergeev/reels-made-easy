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
  const text = clean(description);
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
