/** Длинное (em), среднее (en) и родственные тире заменяем на короткое. Дефис в словах вроде «прайс-лист» не трогаем. */
const LONG_DASHES = /[\u2012\u2013\u2014\u2015]/g;

export function sanitizeDashes(text) {
  return String(text ?? "")
    .replace(LONG_DASHES, " - ")
    .replace(/[ \t]+-[ \t]+/g, " - ")
    .replace(/[ \t]{2,}/g, " ");
}
