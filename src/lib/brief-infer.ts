/** Бриф из пары слов о себе и сайта — без вопросов про нишу.
 *
 *  Онбординг больше не спрашивает нишу, продукт и аудиторию: их выводит модель
 *  из скриншота профиля или из текста «о себе» (+ сайт). Здесь — чистые
 *  функции: проверка ссылки на сайт, вытаскивание текста из HTML и запасной
 *  разбор по ключевым словам, если модель недоступна.
 */
import type { NicheId } from "./cabinet-content";

export const ABOUT_MAX = 600;
export const SITE_MAX = 300;
/** Сколько текста с сайта отдаём модели. */
export const SITE_TEXT_MAX = 2000;

export type InferredBrief = {
  niche: NicheId;
  product: string;
  audience: string;
  tone: "ty" | "vy";
  notes: string[];
};

/**
 * Ссылка на сайт: только http(s), обычное доменное имя и стандартный порт.
 * IP-адреса, localhost и внутренние имена не принимаем — сервер не должен
 * ходить во внутреннюю сеть по ссылке от пользователя. Пусто → null.
 */
export function normalizeSiteUrl(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "80" && url.port !== "443") return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".")) return null;
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  if (/(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(host)) return null;
  if (url.toString().length > SITE_MAX) return null;
  url.hash = "";
  return url.toString();
}

/** Instagram-ссылка вместо сайта: читать её без входа нельзя, поэтому просим скриншот. */
export function isInstagramUrl(url: string | null): boolean {
  if (!url) return false;
  try {
    return /(^|\.)(instagram\.com|instagr\.am)$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z#\d]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m);
}

/** Заголовок, описание и видимый текст страницы — коротко, для модели. */
export function extractSiteText(html: string, max = SITE_TEXT_MAX): string {
  const meta = (name: string) =>
    new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*>`, "i")
      .exec(html)?.[0]
      .match(/content=["']([^"']*)["']/i)?.[1] ?? "";
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const body = html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ");
  const parts = [title, meta("description"), meta("og:description"), body]
    .map((p) => decode(p).replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const unique = parts.filter((p, i) => parts.indexOf(p) === i);
  return unique.join("\n").slice(0, max);
}

/** Ключевые слова ниш (основы слов, ru + en). Порядок важен при равенстве. */
const NICHE_WORDS: Record<NicheId, string[]> = {
  beauty: ["бьюти", "маникюр", "ногт", "ресниц", "бров", "визаж", "макияж", "косметолог", "космет", "уход за кож", "парикмах", "стрижк", "окрашиван", "салон красоты", "spa", "спа", "beauty", "nail", "lash", "brow", "makeup", "skincare", "hair"],
  realty: ["недвижим", "риелтор", "риэлтор", "квартир", "новостро", "ипотек", "аренд", "жиль", "застройщ", "realty", "real estate", "realtor", "apartment", "mortgage", "property"],
  auto: ["авто", "машин", "автомобил", "шиномонтаж", "детейлинг", "автосервис", "тюнинг", "car ", "cars", "auto", "detailing", "garage", "vehicle"],
  fitness: ["фитнес", "тренер", "тренировк", "спортзал", "похуд", "питани", "нутрициолог", "йог", "пилатес", "зож", "fitness", "trainer", "workout", "gym", "yoga", "pilates", "nutrition", "weight loss"],
  food: ["кафе", "кофейн", "ресторан", "пекарн", "кондитер", "торт", "доставк еды", "бургер", "пицц", "шаурм", "бар ", "кухн", "cafe", "coffee", "restaurant", "bakery", "pizza", "burger", "food"],
  expert: ["эксперт", "консульт", "коуч", "психолог", "наставни", "курс", "обучени", "юрист", "бухгалтер", "маркетолог", "smm", "таролог", "expert", "consult", "coach", "mentor", "course", "lawyer", "marketing"],
};

/** Ниша по ключевым словам; null — ничего не нашлось. */
export function guessNiche(text: string): NicheId | null {
  const hay = ` ${text.toLowerCase().replace(/ё/g, "е")} `;
  let best: NicheId | null = null;
  let score = 0;
  for (const [id, words] of Object.entries(NICHE_WORDS) as [NicheId, string[]][]) {
    const s = words.reduce((n, w) => (hay.includes(w) ? n + 1 : n), 0);
    if (s > score) {
      best = id;
      score = s;
    }
  }
  return best;
}

/** Бриф без модели: ниша по словам (иначе «эксперт»), продукт — первая фраза о себе. */
export function fallbackBrief(about: string, siteText = ""): InferredBrief {
  const clean = about.replace(/\s+/g, " ").trim();
  const first = clean.split(/(?<=[.!?])\s/)[0] ?? clean;
  return {
    niche: guessNiche(`${clean} ${siteText}`) ?? "expert",
    product: first.slice(0, 120),
    audience: "",
    tone: /(^|[^а-яё])(вы|вас|вам|ваш[а-я]*)(?=[^а-яё]|$)/i.test(clean) ? "vy" : "ty",
    notes: [],
  };
}
