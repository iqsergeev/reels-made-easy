import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SAMPLE_ARTICLE_REVIEWS } from "@/data/article-reviews.sample";
import {
  REVIEWS_ENABLED,
  isReviewsPreviewSearch,
  reviewInitials,
  reviewsForArticle,
  shouldShowArticleReviews,
  topicsForArticle,
} from "@/lib/article-reviews";
import { ArticleReviews } from "@/components/guides/ArticleReviews";
import { GUIDES } from "@/lib/guides-content";

describe("блок отзывов в статьях", () => {
  it("выключен на сайте, включается только флагом или предпросмотром", () => {
    expect(REVIEWS_ENABLED).toBe(false);
    expect(shouldShowArticleReviews(false, false)).toBe(false);
    expect(shouldShowArticleReviews(false, true)).toBe(true);
    expect(shouldShowArticleReviews(true, false)).toBe(true);
  });

  it("предпросмотр только по ?reviews_preview=1", () => {
    expect(isReviewsPreviewSearch("")).toBe(false);
    expect(isReviewsPreviewSearch("?utm_source=x")).toBe(false);
    expect(isReviewsPreviewSearch("?reviews_preview=0")).toBe(false);
    expect(isReviewsPreviewSearch("?reviews_preview=1")).toBe(true);
    expect(isReviewsPreviewSearch("?a=1&reviews_preview=true")).toBe(true);
  });

  it("серверный HTML статьи без блока, пока флаг выключен", () => {
    const html = renderToStaticMarkup(<ArticleReviews slug="huki-dlya-rils" />);
    expect(html).toBe("");
    const forced = renderToStaticMarkup(<ArticleReviews slug="huki-dlya-rils" enabled />);
    expect(forced).toContain("data-article-reviews");
    expect(forced).not.toContain("Предпросмотр");
  });

  it("10-12 разных примеров отзывов, текст по правилам", () => {
    expect(SAMPLE_ARTICLE_REVIEWS.length).toBeGreaterThanOrEqual(10);
    expect(SAMPLE_ARTICLE_REVIEWS.length).toBeLessThanOrEqual(12);
    expect(new Set(SAMPLE_ARTICLE_REVIEWS.map((r) => r.name)).size).toBe(SAMPLE_ARTICLE_REVIEWS.length);
    const all = JSON.stringify(SAMPLE_ARTICLE_REVIEWS);
    expect(all).not.toMatch(/[\u2013\u2014]/);
    expect(all).not.toMatch(/Zernio|Lovable|Supabase|lava|OpenAI|ElevenLabs|HeyGen|ChatPlace|Virale/i);
    expect(all).not.toMatch(/\d+\s*(тыс|подписчик|просмотр|%)/i);
  });

  it("для каждой русской статьи 3 отзыва, набор стабилен", () => {
    for (const g of GUIDES.ru) {
      const a = reviewsForArticle(g.slug);
      expect(a).toHaveLength(3);
      expect(new Set(a.map((r) => r.id)).size).toBe(3);
      expect(reviewsForArticle(g.slug).map((r) => r.id)).toEqual(a.map((r) => r.id));
    }
  });

  it("подбирает отзывы по теме статьи", () => {
    expect(topicsForArticle("huki-dlya-rils")).toContain("hooks");
    expect(topicsForArticle("idei-rils-dlya-psihologa")).toContain("expert");
    const hooks = reviewsForArticle("huki-dlya-rils");
    expect(hooks.some((r) => r.topics.includes("hooks"))).toBe(true);
    const autopost = reviewsForArticle("avtoposting-rils");
    expect(autopost.some((r) => r.topics.includes("autopost"))).toBe(true);
  });

  it("инициалы для заглушки аватара", () => {
    expect(reviewInitials("Марина")).toBe("М");
    expect(reviewInitials("Дмитрий К.")).toBe("ДК");
  });

  it("блок стоит в шаблоне статьи после FAQ и перед CTA, только для русских статей", () => {
    const src = readFileSync(resolve(__dirname, "../components/guides/GuidePage.tsx"), "utf8");
    const article = src.slice(src.indexOf("export function GuideArticle"));
    const faq = article.indexOf("<FaqList");
    const reviews = article.indexOf('<ArticleReviews slug={guide.slug} />');
    const cta = article.indexOf("<Cta");
    expect(faq).toBeGreaterThan(-1);
    expect(reviews).toBeGreaterThan(faq);
    expect(cta).toBeGreaterThan(reviews);
    expect(article).toContain('lang === "ru" ? <ArticleReviews');
  });
});
