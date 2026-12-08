import { useEffect, useState } from "react";
import {
  REVIEWS_ENABLED,
  isReviewsPreviewSearch,
  reviewInitials,
  reviewsForArticle,
  shouldShowArticleReviews,
} from "@/lib/article-reviews";
import type { ArticleReview } from "@/data/article-reviews.sample";

/**
 * Блок отзывов для статей (только русские статьи).
 * По умолчанию выключен (REVIEWS_ENABLED = false): отзывы в данных - примеры.
 * Предпросмотр: ?reviews_preview=1 в адресе статьи. Параметр читаем на клиенте
 * после загрузки страницы, поэтому серверный HTML всегда без блока.
 */
export function ArticleReviews({ slug, enabled = REVIEWS_ENABLED }: { slug: string; enabled?: boolean }) {
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    if (enabled) return;
    setPreview(isReviewsPreviewSearch(window.location.search));
  }, [enabled]);

  if (!shouldShowArticleReviews(enabled, preview)) return null;
  return <ArticleReviewsBlock reviews={reviewsForArticle(slug)} previewOnly={!enabled} />;
}

export function ArticleReviewsBlock({
  reviews,
  previewOnly = false,
}: {
  reviews: ArticleReview[];
  previewOnly?: boolean;
}) {
  if (reviews.length === 0) return null;
  return (
    <section aria-labelledby="article-reviews-title" className="mt-12" data-article-reviews="">
      <h2 id="article-reviews-title" className="text-[22px] leading-tight">
        Отзывы
      </h2>
      {previewOnly ? (
        <p className="mt-2 text-sm text-muted-foreground">Предпросмотр - примеры отзывов, на сайте блок выключен</p>
      ) : null}
      <ul className="-mx-5 mt-4 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
        {reviews.map((r) => (
          <li
            key={r.id}
            className="flex w-[82%] shrink-0 snap-start flex-col rounded-2xl border border-border p-5 sm:w-auto"
          >
            <p className="leading-relaxed">{r.text}</p>
            <div className="mt-auto flex items-center gap-3 pt-5">
              <span
                aria-hidden
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-foreground"
              >
                {reviewInitials(r.name)}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-tight">{r.name}</span>
                <span className="block text-sm leading-snug text-muted-foreground">{r.role}</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
