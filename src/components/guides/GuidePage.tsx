import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Site } from "@/components/landing/site/Site";
import "@/components/landing/site/reading.css";
import {
  GUIDES,
  PRODUCT_FAQ,
  RU_DISCLAIMER,
  faqPath,
  findGuide,
  guidePath,
  type Guide,
  type GuideFaq,
  type GuideLang,
} from "@/lib/guides-content";
import { FAQ_COPY, HUB_COPY, faqJsonLd, guideJsonLd, hubJsonLd, ldScript } from "@/lib/guides-meta";
import { ArticleReviews } from "@/components/guides/ArticleReviews";
import { formatGuideDate, guideUpdated } from "@/lib/guide-dates";
import { persistLang } from "@/lib/i18n";

const UI: Record<
  GuideLang,
  {
    home: string;
    hub: string;
    faq: string;
    faqTitle: string;
    howTo: string;
    related: string;
    ctaTitle: string;
    ctaText: string;
    ctaButton: string;
    otherLang: string;
    allGuides: string;
  }
> = {
  ru: {
    home: "Главная",
    hub: "Статьи",
    faq: "Вопросы и ответы",
    faqTitle: "Частые вопросы",
    howTo: "Пошагово",
    related: "Читай также",
    ctaTitle: "Собери первые ролики бесплатно",
    ctaText:
      "Загрузи видео из галереи - xReels напишет хуки под твою нишу и соберёт готовые Reels. Карта не нужна.",
    ctaButton: "Начать бесплатно",
    otherLang: "English",
    allGuides: "Все статьи",
  },
  en: {
    home: "Home",
    hub: "Guides",
    faq: "FAQ",
    faqTitle: "Frequently asked questions",
    howTo: "Step by step",
    related: "Read next",
    ctaTitle: "Make your first reels free",
    ctaText:
      "Upload videos from your camera roll - xReels writes hooks for your niche and builds ready Reels. No card needed.",
    ctaButton: "Start free",
    otherLang: "Русский",
    allGuides: "All guides",
  },
};

function Shell({
  lang,
  otherLangHref,
  jsonLd,
  kind = "article",
  children,
}: {
  lang: GuideLang;
  otherLangHref: string;
  jsonLd: unknown;
  kind?: "article" | "hub" | "faq";
  children: ReactNode;
}) {
  return (
    <Site
      localeLink={{ lang, href: otherLangHref, title: UI[lang].otherLang }}
      footerDisclaimer={lang === "ru" ? RU_DISCLAIMER : null}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(jsonLd) }} />
      <main lang={lang} className={"wrap reading reading-page-" + kind}>
        {children}
      </main>
    </Site>
  );
}

function Crumbs({
  lang,
  items,
}: {
  lang: GuideLang;
  items: Array<{ name: string; href?: string }>;
}) {
  return (
    <nav aria-label={lang === "en" ? "Breadcrumbs" : "Навигация"} className="reading-crumbs">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((it, i) => (
          <li key={it.name} className="flex min-w-0 items-center gap-2">
            {i > 0 ? <span aria-hidden>/</span> : null}
            {it.href ? (
              <a
                className="underline-offset-2 hover:text-foreground hover:underline"
                href={it.href}
              >
                {it.name}
              </a>
            ) : (
              <span className="min-w-0">{it.name}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function FaqList({ faq, title }: { faq: GuideFaq[]; title?: string }) {
  return (
    <section id="faq" className="reading-faq">
      {title ? <h2 className="text-[22px] leading-tight">{title}</h2> : null}
      <div className="reading-faq-list">
        {faq.map((f) => (
          <div key={f.q} className="reading-faq-item">
            <h3 className="text-[17px] font-semibold leading-snug">{f.q}</h3>
            <p className="mt-2 leading-relaxed">{f.a}</p>
            {(f.q === "Сколько стоит xReels?" || f.q === "How much does xReels cost?") && (
              <a
                className="mt-2 inline-block underline underline-offset-4"
                href="/credits-pricing"
                onClick={() => persistLang(f.q.startsWith("How") ? "en" : "ru")}
              >
                {f.q.startsWith("How") ? "Open pricing" : "Открыть цены"}
              </a>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function Cta({ lang }: { lang: GuideLang }) {
  const t = UI[lang];
  return (
    <aside className="reading-cta">
      <p className="text-[20px] font-semibold leading-tight">{t.ctaTitle}</p>
      <p className="mt-2 leading-relaxed text-muted-foreground">{t.ctaText}</p>
      <a href="/register" className="cta">
        {t.ctaButton} <ArrowRight size={18} aria-hidden />
      </a>
    </aside>
  );
}

export function GuideArticle({ guide }: { guide: Guide }) {
  const lang = guide.lang;
  const t = UI[lang];
  const other: GuideLang = lang === "en" ? "ru" : "en";
  const related = guide.related
    .map((slug) => findGuide(lang, slug))
    .filter((g): g is Guide => Boolean(g));
  return (
    <Shell
      lang={lang}
      otherLangHref={guide.alternate ? guidePath(other, guide.alternate) : guidePath(other)}
      jsonLd={guideJsonLd(guide)}
    >
      <article className="reading-body">
        <Crumbs
          lang={lang}
          items={[
            { name: t.home, href: "/" },
            { name: t.hub, href: guidePath(lang) },
            { name: guide.h1 },
          ]}
        />
        <h1 className="reading-title">{guide.h1}</h1>
        <p className="reading-meta reading-date">
          <a
            className="underline-offset-2 hover:underline"
            href={lang === "en" ? "/en/about" : "/about"}
          >
            {lang === "en" ? "xReels team" : "Команда xReels"}
          </a>{" "}
          · {lang === "en" ? "Updated " : "Обновлено "}
          <time dateTime={guideUpdated(guide.slug)}>
            {formatGuideDate(guideUpdated(guide.slug), lang)}
          </time>
        </p>
        <p className="reading-answer-label">{lang === "en" ? "Short answer" : "Короткий ответ"}</p>
        <p className="reading-lead">{guide.lead}</p>

        {guide.sections.length >= 3 ? (
          <nav className="reading-toc" aria-label={lang === "en" ? "Contents" : "Содержание"}>
            <p className="reading-toc-title">{lang === "en" ? "Contents" : "Содержание"}</p>
            <ol>
              {guide.sections.map((s, i) => (
                <li key={s.h}>
                  <a href={"#section-" + (i + 1)}>{s.h}</a>
                </li>
              ))}
              {guide.faq.length ? (
                <li>
                  <a href="#faq">{t.faqTitle}</a>
                </li>
              ) : null}
            </ol>
          </nav>
        ) : null}

        {guide.sections.map((s) => (
          <section
            key={s.h}
            id={"section-" + (guide.sections.indexOf(s) + 1)}
            className="reading-section"
          >
            <h2 className="text-[22px] leading-tight">{s.h}</h2>
            {s.p?.map((text, i) => (
              <p key={i} className="mt-3 leading-relaxed">
                {text}
              </p>
            ))}
            {s.list ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">
                {s.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}

        {guide.howTo ? (
          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">{guide.howTo.name}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{t.howTo}</p>
            <ol className="mt-3 list-decimal space-y-3 pl-5 leading-relaxed">
              {guide.howTo.steps.map((s, i) => (
                <li key={s.name} id={`step-${i + 1}`}>
                  <strong>{s.name}.</strong> {s.text}
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <FaqList faq={guide.faq} title={t.faqTitle} />
        {lang === "ru" ? <ArticleReviews slug={guide.slug} /> : null}
        <Cta lang={lang} />

        {related.length ? (
          <section className="reading-related">
            <h2 className="text-[20px] leading-tight">{t.related}</h2>
            <ul className="mt-3 space-y-2">
              {related.map((g) => (
                <li key={g.slug}>
                  <a className="underline underline-offset-2" href={guidePath(lang, g.slug)}>
                    {g.h1}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </article>
    </Shell>
  );
}

export function GuidesHub({ lang }: { lang: GuideLang }) {
  const t = UI[lang];
  const c = HUB_COPY[lang];
  const other: GuideLang = lang === "en" ? "ru" : "en";
  return (
    <Shell lang={lang} otherLangHref={guidePath(other)} jsonLd={hubJsonLd(lang)} kind="hub">
      <Crumbs lang={lang} items={[{ name: t.home, href: "/" }, { name: t.hub }]} />
      <h1 className="reading-title">{c.h1}</h1>
      <p className="reading-lead">{c.lead}</p>
      <ul className="reading-cards">
        {GUIDES[lang].map((g) => (
          <li key={g.slug} className="reading-card">
            <h2 className="text-[20px] leading-tight">
              <a href={guidePath(lang, g.slug)}>
                {g.h1} <ArrowUpRight size={20} aria-hidden />
              </a>
            </h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">{g.description}</p>
          </li>
        ))}
        <li className="reading-card">
          <h2 className="text-[20px] leading-tight">
            <a href={faqPath(lang)}>
              {FAQ_COPY[lang].h1} <ArrowUpRight size={20} aria-hidden />
            </a>
          </h2>
          <p className="mt-2 leading-relaxed text-muted-foreground">{FAQ_COPY[lang].description}</p>
        </li>
      </ul>
      <Cta lang={lang} />
    </Shell>
  );
}

export function ProductFaq({ lang }: { lang: GuideLang }) {
  const t = UI[lang];
  const c = FAQ_COPY[lang];
  const other: GuideLang = lang === "en" ? "ru" : "en";
  return (
    <Shell lang={lang} otherLangHref={faqPath(other)} jsonLd={faqJsonLd(lang)} kind="faq">
      <Crumbs lang={lang} items={[{ name: t.home, href: "/" }, { name: t.faq }]} />
      <h1 className="reading-title">{c.h1}</h1>
      <p className="reading-lead">{c.lead}</p>
      <div className="reading-body">
        <FaqList faq={PRODUCT_FAQ[lang]} />
        <Cta lang={lang} />
        <section className="reading-related">
          <h2 className="text-[20px] leading-tight">{t.allGuides}</h2>
          <ul className="mt-3 space-y-2">
            {GUIDES[lang].map((g) => (
              <li key={g.slug}>
                <a href={guidePath(lang, g.slug)}>
                  {g.h1} <ArrowUpRight size={20} aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Shell>
  );
}
