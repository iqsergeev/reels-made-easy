/**
 * Блок отзывов в статьях (/guides/:slug).
 *
 * Отзывы в src/data/article-reviews.sample.ts ВЫДУМАНЫ для макета, поэтому блок
 * выключен на сайте: REVIEWS_ENABLED = false. Посмотреть его можно только в режиме
 * предпросмотра - открыть статью с параметром ?reviews_preview=1 (нигде не ссылается).
 * Когда будут настоящие отзывы: замени данные и поставь REVIEWS_ENABLED = true.
 */
import { SAMPLE_ARTICLE_REVIEWS, type ArticleReview, type ReviewTopic } from "@/data/article-reviews.sample";

/** Главный выключатель блока отзывов на сайте. false - блок не показывается посетителям. */
export const REVIEWS_ENABLED = false;

/** Параметр адреса для предпросмотра блока: /guides/<slug>?reviews_preview=1 */
export const REVIEWS_PREVIEW_PARAM = "reviews_preview";

/** Сколько карточек в блоке. */
export const REVIEWS_PER_ARTICLE = 3;

export function isReviewsPreviewSearch(search: string): boolean {
  const value = new URLSearchParams(search).get(REVIEWS_PREVIEW_PARAM);
  return value === "1" || value === "true";
}

export function shouldShowArticleReviews(enabled: boolean, preview: boolean): boolean {
  return enabled || preview;
}

const TOPIC_RULES: Array<[ReviewTopic, RegExp]> = [
  ["hooks", /huk|hook/],
  ["ideas", /ide[iy]|scenari|script/],
  ["editing", /montazh|subtitry|tekst-na-ekrane|iz-foto|edit|caption/],
  ["autopost", /avtoposting|krossposting|kalendar|vremya-dlya-publikacii|chasto-vykladyvat|schedul|posting|calendar/],
  ["growth", /ohvat|prosmotr|podpischik|uderzhan|analitika|zahodit|reach|view|follower|analytic|retention/],
  ["business", /biznes|prodazhi|monetizaciya|business|sales|monetiz/],
  ["expert", /psiholog|nutriciolog|rieltor|manikyur|kosmetolog|yurist|restoran|fitnes|ekspert|expert/],
  ["faceless", /bez-lica|faceless/],
  ["formats", /format|trend|zvuk|probnye|seriyu|dlina|format|sound/],
];

/** Темы статьи по её slug (русские и английские статьи). */
export function topicsForArticle(slug: string): ReviewTopic[] {
  const s = slug.toLowerCase();
  return TOPIC_RULES.filter(([, re]) => re.test(s)).map(([topic]) => topic);
}

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Отзывы для статьи: сначала подходящие по теме, внутри одной «похожести» -
 * сдвиг по хэшу slug, чтобы соседние статьи показывали разные наборы.
 */
export function reviewsForArticle(
  slug: string,
  count = REVIEWS_PER_ARTICLE,
  all: readonly ArticleReview[] = SAMPLE_ARTICLE_REVIEWS,
): ArticleReview[] {
  if (all.length === 0) return [];
  const topics = topicsForArticle(slug);
  const offset = hashString(slug) % all.length;
  const rotated = all.map((_, i) => all[(i + offset) % all.length]!);
  const score = (r: ArticleReview) =>
    r.topics.filter((t) => topics.includes(t)).length +
    // Автор той же ниши, что и статья (статья про психолога - отзыв психолога), идёт первым.
    (r.niches?.some((n) => new RegExp(n).test(slug.toLowerCase())) ? 10 : 0);
  return rotated
    .map((review, i) => ({ review, i, score: score(review) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, Math.min(count, all.length))
    .map((x) => x.review);
}

/** Инициалы для кружка-заглушки вместо фото: «Дмитрий К.» -> «ДК». */
export function reviewInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}
