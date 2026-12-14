import type { ReactNode } from "react";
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
    ctaText: "Загрузи видео из галереи - xReels напишет хуки под твою нишу и соберёт готовые Reels. Карта не нужна.",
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
    ctaText: "Upload videos from your camera roll - xReels writes hooks for your niche and builds ready Reels. No card needed.",
    ctaButton: "Start free",
    otherLang: "Русский",
    allGuides: "All guides",
  },
};

function Brand() {
  return (
    <span className="font-display text-lg font-bold tracking-tight">
      xReels<span className="text-brand">.</span>
    </span>
  );
}

function Shell({
  lang,
  otherLangHref,
  jsonLd,
  children,
}: {
  lang: GuideLang;
  otherLangHref?: string;
  jsonLd: unknown;
  children: ReactNode;
}) {
  const t = UI[lang];
  return (
    <div lang={lang} className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(jsonLd) }} />
      <header className="border-b border-border px-5 py-4">
        <div className="mx-auto flex max-w-[760px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <a href="/" aria-label="xReels">
            <Brand />
          </a>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <a className="underline-offset-2 hover:text-foreground hover:underline" href={guidePath(lang)}>
              {t.hub}
            </a>
            <a className="underline-offset-2 hover:text-foreground hover:underline" href={faqPath(lang)}>
              {t.faq}
            </a>
            {otherLangHref ? (
              <a
                className="underline-offset-2 hover:text-foreground hover:underline"
                href={otherLangHref}
                hrefLang={lang === "en" ? "ru" : "en"}
              >
                {t.otherLang}
              </a>
            ) : null}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[760px] break-words px-5 pb-16 pt-8">{children}</main>
      <footer className="border-t border-border px-5 py-6 text-xs text-muted-foreground">
        <div className="mx-auto max-w-[760px] space-y-2">
          <p>
            <a className="underline underline-offset-2" href="/">
              xreels.fun
            </a>
            {" · "}
            <a className="underline underline-offset-2" href={guidePath(lang)}>
              {t.allGuides}
            </a>
            {" · "}
            <a className="underline underline-offset-2" href={faqPath(lang)}>
              {t.faq}
            </a>
          </p>
          {lang === "ru" ? <p>{RU_DISCLAIMER}</p> : null}
        </div>
      </footer>
    </div>
  );
}

function Crumbs({ lang, items }: { lang: GuideLang; items: Array<{ name: string; href?: string }> }) {
  return (
    <nav aria-label={lang === "en" ? "Breadcrumbs" : "Навигация"} className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((it, i) => (
          <li key={it.name} className="flex min-w-0 items-center gap-2">
            {i > 0 ? <span aria-hidden>/</span> : null}
            {it.href ? (
              <a className="underline-offset-2 hover:text-foreground hover:underline" href={it.href}>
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
    <section className="mt-10">
      {title ? <h2 className="text-[22px] leading-tight">{title}</h2> : null}
      <div className="mt-2">
        {faq.map((f) => (
          <div key={f.q} className="mt-5">
            <h3 className="text-[17px] font-semibold leading-snug">{f.q}</h3>
            <p className="mt-2 leading-relaxed">{f.a}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Cta({ lang }: { lang: GuideLang }) {
  const t = UI[lang];
  return (
    <aside className="mt-12 rounded-2xl border border-border p-5 sm:p-6">
      <p className="text-[20px] font-semibold leading-tight">{t.ctaTitle}</p>
      <p className="mt-2 leading-relaxed text-muted-foreground">{t.ctaText}</p>
      <a
        href="/register"
        className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        {t.ctaButton}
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
      <article>
        <Crumbs
          lang={lang}
          items={[
            { name: t.home, href: "/" },
            { name: t.hub, href: guidePath(lang) },
            { name: guide.h1 },
          ]}
        />
        <h1 className="mt-4 text-[28px] leading-tight sm:text-[34px]">{guide.h1}</h1>
        <p className="mt-5 text-[17px] leading-relaxed">{guide.lead}</p>

        {guide.sections.map((s) => (
          <section key={s.h} className="mt-9">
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
          <section className="mt-9">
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
          <section className="mt-12">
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
    <Shell lang={lang} otherLangHref={guidePath(other)} jsonLd={hubJsonLd(lang)}>
      <Crumbs lang={lang} items={[{ name: t.home, href: "/" }, { name: t.hub }]} />
      <h1 className="mt-4 text-[28px] leading-tight sm:text-[34px]">{c.h1}</h1>
      <p className="mt-5 text-[17px] leading-relaxed">{c.lead}</p>
      <ul className="mt-8 space-y-6">
        {GUIDES[lang].map((g) => (
          <li key={g.slug}>
            <h2 className="text-[20px] leading-tight">
              <a className="underline underline-offset-2" href={guidePath(lang, g.slug)}>
                {g.h1}
              </a>
            </h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">{g.description}</p>
          </li>
        ))}
        <li>
          <h2 className="text-[20px] leading-tight">
            <a className="underline underline-offset-2" href={faqPath(lang)}>
              {FAQ_COPY[lang].h1}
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
    <Shell lang={lang} otherLangHref={faqPath(other)} jsonLd={faqJsonLd(lang)}>
      <Crumbs lang={lang} items={[{ name: t.home, href: "/" }, { name: t.faq }]} />
      <h1 className="mt-4 text-[28px] leading-tight sm:text-[34px]">{c.h1}</h1>
      <p className="mt-5 text-[17px] leading-relaxed">{c.lead}</p>
      <FaqList faq={PRODUCT_FAQ[lang]} />
      <Cta lang={lang} />
      <section className="mt-12">
        <h2 className="text-[20px] leading-tight">{t.allGuides}</h2>
        <ul className="mt-3 space-y-2">
          {GUIDES[lang].map((g) => (
            <li key={g.slug}>
              <a className="underline underline-offset-2" href={guidePath(lang, g.slug)}>
                {g.h1}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}
