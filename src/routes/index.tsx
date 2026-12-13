import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { AssemblyDemo } from "@/components/landing/AssemblyDemo";
import { LandingMedia } from "@/components/landing/LandingMedia";
import { CabinetTour } from "@/components/landing/CabinetTour";
import { OkiSection } from "@/components/landing/OkiSection";
import { HeroAutopilot } from "@/components/landing/HeroAutopilot";
import { ProductLineTicker } from "@/components/landing/ProductLineTicker";
import {
  ThemeToggle,
  TELEGRAM_CHANNEL_URL,
  StickyPaymentButton,
} from "@/components/landing/PageControls";
import { useLang } from "@/lib/i18n";
import { hasSession } from "@/lib/auth";
import { LINK_EXPIRED_HREF, parseAuthReturn } from "@/lib/auth-return";
import { leaveToCabinet } from "@/lib/credentials";
import { HOME_OG_IMAGE, homeJsonLdScript, langFromHeadMatches, pageHead } from "@/lib/page-meta";
import { useContent } from "@/lib/landing-content";
import { SELLER, SELLER_LINE } from "@/lib/legal";
import { Wordmark } from "@/components/Wordmark";
import { LandingSlides } from "@/components/landing/LandingSlides";
import activityVideo from "@/assets/account-activity.mp4.asset.json";
import activityPoster from "@/assets/account-activity.jpg.asset.json";
import accountStats from "@/assets/account-stats-10-days.png.asset.json";
import mosaic from "@/assets/gallery-mosaic.jpg.asset.json";
import reel1 from "@/assets/ready-reel-1.mp4.asset.json";
import reelPoster1 from "@/assets/ready-reel-1.jpg.asset.json";
import reel2 from "@/assets/ready-reel-2.mp4.asset.json";
import reelPoster2 from "@/assets/ready-reel-2.jpg.asset.json";
import reel3 from "@/assets/ready-reel-3.mp4.asset.json";
import reelPoster3 from "@/assets/ready-reel-3.jpg.asset.json";
import meme1 from "@/assets/meme-example-1.mp4.asset.json";
import memePoster1 from "@/assets/meme-example-1.jpg.asset.json";
import meme2 from "@/assets/meme-example-2.mp4.asset.json";
import memePoster2 from "@/assets/meme-example-2.jpg.asset.json";
import meme3 from "@/assets/meme-example-3.mp4.asset.json";
import memePoster3 from "@/assets/meme-example-3.jpg.asset.json";

export const Route = createFileRoute("/")({
  head: ({ matches }) =>
    pageHead("home", langFromHeadMatches(matches), {
      ogImage: HOME_OG_IMAGE,
    }),
  component: Index,
});

function Index() {
  return <Landing />;
}

function LangToggle() {
  const { lang, setLang } = useLang();
  const next = lang === "ru" ? "en" : "ru";
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="size-8 shrink-0 min-w-0 px-0 text-xs"
      aria-label={next === "en" ? "Switch to English" : "Переключить на русский"}
      onClick={() => setLang(next)}
    >
      {next.toUpperCase()}
    </Button>
  );
}

function Landing() {
  const c = useContent();
  const { lang } = useLang();
  const { forWho, steps, results, getItems, faq } = c;

  // Ссылка «Войти в xReels» из письма без адреса возврата приводит на корень сайта с токенами
  // в хэше: открываем кабинет, а при устаревшей ссылке - вход с подсказкой.
  useEffect(() => {
    const back = parseAuthReturn(window.location.hash);
    if (!back) return;
    if (back === "error") {
      window.location.replace(LINK_EXPIRED_HREF);
      return;
    }
    let alive = true;
    void hasSession().then((signedIn) => {
      if (!alive) return;
      if (signedIn) leaveToCabinet();
      else window.location.replace(LINK_EXPIRED_HREF);
    });
    return () => {
      alive = false;
    };
  }, []);

  // «Галерея»: фон, пузырьки, телефон и бегущая строка анимируются, только пока блок на экране.
  useEffect(() => {
    const gallery = document.querySelector<HTMLElement>('[data-landing-slide="gallery"]');
    if (!gallery || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) gallery.removeAttribute("data-offscreen");
        else gallery.setAttribute("data-offscreen", "");
      }
    });
    io.observe(gallery);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-landing", "");
    return () => root.removeAttribute("data-landing");
  }, []);

  return (
    <div className="cinematic-site landing-grid min-h-svh overflow-x-hidden">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: homeJsonLdScript(lang) }} />
      {/* Header */}
      {/* На телефоне всё умещается в одну низкую строку: логотип слева, справа
          вход, регистрация и переключатели. */}
      {/* Меню закреплено сверху на всех экранах: fixed, потому что sticky
          ломается из-за overflow-x-hidden на обёртке страницы. */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-background/95">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-4 py-2 sm:flex sm:flex-wrap sm:justify-between sm:gap-x-3 sm:px-5 sm:py-3">
          <Wordmark className="min-w-0 truncate text-sm sm:text-lg" />
          <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">
            <Link
              to="/login"
              className="truncate px-0.5 text-xs text-muted-foreground hover:text-foreground sm:text-sm"
            >
              {c.signIn}
            </Link>
            <Button asChild variant="outline" size="sm" className="px-2 sm:px-3">
              <Link to="/register">{c.signUp}</Link>
            </Button>
            <LangToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Герой - один экран: слева заголовок «OKI», подзаголовок, переключатель и кнопка, по центру мягкий серый
          градиент (без картинки). Сверху место под меню; снизу только безопасный отступ, потому что плавающая кнопка на первом
          экране скрыта. */}
      <section className="cinematic-hero px-5" data-landing-slide="hero">
        {/* Подложка как на стартовом экране «Чата»: свечение, точки (::before) и градиент снизу (::after). */}
        <div
          aria-hidden="true"
          data-testid="assistant-glow"
          className="cinematic-hero-glow pointer-events-none absolute inset-0 -z-10"
        />
        <div className="hero-inner mx-auto max-w-6xl">
          <div className="hero-copy">
            <p className="eyebrow">{c.eyebrow}</p>
            <h1 className="font-display font-bold tracking-tight">{c.heroTitle}</h1>
            <p className="hero-sub">{c.heroSub}</p>
            <HeroAutopilot />
            <div className="hero-cta">
              <Button asChild className="hero-start-btn" id="hero-start-button">
                <Link to="/register">{c.grabMagic}</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="assembly-screen" data-assembly-screen="1" data-landing-slide="assembly">
        <div className="assembly-intro">
          <h2>{c.demoHeading}</h2>
          <p className="assembly-lead">{c.demoLead}</p>
        </div>
        <AssemblyDemo />
      </section>

      {/* Gallery */}
      <section className="gallery-wall relative isolate overflow-hidden px-5 py-16 text-center" data-landing-slide="gallery">
        <div
          aria-hidden="true"
          data-landing-loan="bg"
          className="gallery-wall-bg absolute inset-0 -z-20"
          style={{ backgroundImage: `url(${mosaic.url})` }}
        />
        <div aria-hidden="true" data-landing-loan="bg" className="absolute inset-0 -z-10 bg-ink/70" />
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink-foreground/80">
          {c.galleryEyebrow}
        </p>
        <div className="relative mx-auto mt-6 h-[380px] max-w-md">
          {[
            "left-0 top-[42%] -rotate-6 [animation-delay:0s]",
            "left-[-4%] top-[56%] -rotate-3 [animation-delay:1.2s]",
            "right-[-4%] top-[18%] rotate-6 [animation-delay:0.6s]",
            "right-0 top-[48%] rotate-3 [animation-delay:1.8s]",
          ].map((pos) => (
            <span
              key={pos}
              className={`gallery-bubble absolute whitespace-nowrap rounded-full border border-ink-foreground/20 bg-ink/60 px-4 py-2 text-sm text-ink-foreground backdrop-blur-sm ${pos}`}
            >
              💬 {c.codeWord} <b>{c.codeValue}</b>
            </span>
          ))}
          <LandingMedia
            ratio="9/16"
            className="gallery-phone relative z-10 mx-auto h-full w-fit rounded-[1.6rem] border-4 border-ink-foreground shadow-soft"
          >
            <video
              src={reel1.url}
              poster={reelPoster1.url}
              width={540}
              height={960}
              autoPlay
              muted
              loop
              playsInline
            />
          </LandingMedia>
        </div>
        <h2 className="mx-auto mt-10 max-w-3xl text-3xl font-bold text-ink-foreground sm:text-5xl">
          {c.galleryTitle}
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-ink-foreground/80">{c.galleryText}</p>
        <div className="mx-auto mt-12 grid max-w-3xl grid-cols-2 gap-4 sm:grid-cols-3">
          {(
            [
              [reel2, reelPoster2],
              [reel3, reelPoster3],
              [reel1, reelPoster1],
            ] as const
          ).map(([v, p], i) => (
            <LandingMedia
              key={i}
              ratio="9/16"
              className={`w-full rounded-3xl shadow-soft ${i === 2 ? "hidden sm:block" : ""}`}
            >
              <video
                src={v.url}
                poster={p.url}
                width={540}
                height={960}
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
              />
            </LandingMedia>
          ))}
        </div>
        {/* Бегущая строка продуктовой линейки xReels (список - src/lib/product-line.ts) */}
        <ProductLineTicker lang={lang === "en" ? "en" : "ru"} />
      </section>

      {/* For who */}
      <section className="mx-auto max-w-4xl px-5 py-16" data-landing-slide="forwho">
        <p className="eyebrow">{c.forWhoEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.forWhoTitle}</h2>
        <ul className="mt-8 space-y-3">
          {forWho.map(([a, b], i) => (
            <li
              key={i}
              className={`rounded-2xl border border-border p-5 text-lg shadow-card ${
                i === forWho.length - 1 ? "bg-ink text-ink-foreground" : "bg-card"
              }`}
            >
              {a} <b>{b}</b>
            </li>
          ))}
        </ul>
      </section>

      {/* Steps */}
      <section id="how" className="mx-auto max-w-6xl scroll-mt-10 px-5 py-16" data-landing-slide="steps">
        <p className="eyebrow">{c.stepsEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.stepsTitle}</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <div key={s.t} className="rounded-3xl border border-border bg-card p-7 shadow-card">
              <span className="font-display text-4xl font-extrabold text-brand">0{i + 1}</span>
              <h3 className="mt-4 text-lg font-semibold tracking-tight">{s.t}</h3>
              <p className="mt-3 text-muted-foreground">{s.d}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 text-sm text-muted-foreground">{c.needPc}</p>
        <div className="mt-8 rounded-3xl bg-secondary p-7">
          <p className="eyebrow">{c.afterEyebrow}</p>
          <p className="mt-3 text-lg font-semibold tracking-tight">{c.afterTitle}</p>
          <p className="mt-2 text-muted-foreground">{c.afterText}</p>
        </div>
      </section>

      <CabinetTour />

      <OkiSection />

      {/* Math */}
      <section className="mx-auto max-w-6xl px-5 py-16 text-center" data-landing-slide="math">
        <p className="eyebrow">{c.mathEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-5xl">{c.mathTitle}</h2>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3 font-display sm:gap-8">
          {[[c.mathNumbers[0], c.mathLabels[0]], ["×"], [c.mathNumbers[1], c.mathLabels[1]]].map(
            ([n, l], i) =>
              l ? (
                <div key={i} className="rounded-3xl bg-card px-4 py-4 shadow-card sm:px-6 sm:py-5">
                  <div className="text-3xl font-extrabold tracking-tight sm:text-5xl">{n}</div>
                  <div className="mt-1 font-sans text-sm">{l}</div>
                </div>
              ) : (
                <span key={i} className="text-3xl text-muted-foreground sm:text-4xl">
                  {n}
                </span>
              ),
          )}
          {/* На телефоне знак «=» и результат держатся вместе на своей строке. */}
          <div className="flex basis-full items-center justify-center gap-3 sm:basis-auto sm:gap-8">
            <span className="text-3xl text-muted-foreground sm:text-4xl">=</span>
            <div className="bg-peach-gradient rounded-3xl px-4 py-4 text-peach-foreground shadow-card sm:px-6 sm:py-5">
              <div className="text-3xl font-extrabold tracking-tight sm:text-5xl">
                {c.mathNumbers[2]}
              </div>
              <div className="mt-1 font-sans text-sm">{c.mathLabels[2]}</div>
            </div>
          </div>
        </div>
        <p className="mx-auto mt-8 max-w-xl text-muted-foreground">
          {c.mathText[0]}
          <b className="text-foreground">{c.mathText[1]}</b>
          {c.mathText[2]}
        </p>
      </section>

      {/* Activity */}
      <section className="mx-auto grid max-w-5xl items-center gap-10 px-5 py-16 md:grid-cols-2" data-landing-slide="activity">
        <div>
          <p className="eyebrow">{c.activityEyebrow}</p>
          <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.activityTitle}</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {c.activityText[0]}
            <b className="text-foreground">{c.activityText[1]}</b>
            {c.activityText[2]}
          </p>
          <p className="mt-4 text-muted-foreground">{c.activityNote}</p>
        </div>
        <LandingMedia
          ratio="9/18.4"
          className="mx-auto w-full max-w-xs rounded-[2rem] border-4 border-border shadow-soft"
        >
          <video
            src={activityVideo.url}
            poster={activityPoster.url}
            width={432}
            height={884}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
          />
        </LandingMedia>
      </section>

      {/* 10-day stats */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2" data-landing-slide="stats">
        <LandingMedia
          ratio="886/1920"
          className="order-2 mx-auto w-full max-w-xs rounded-[2rem] border-4 border-border shadow-soft md:order-1"
        >
          <img
            src={accountStats.url}
            alt={c.statsAlt}
            loading="lazy"
            width={886}
            height={1920}
            decoding="async"
          />
        </LandingMedia>
        <div className="order-1 md:order-2">
          <p className="eyebrow">{c.statsEyebrow}</p>
          <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.statsTitle}</h2>
          <p className="mt-4 text-lg text-muted-foreground">{c.statsText}</p>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="rounded-3xl border border-border bg-card p-5 shadow-card">
              <div className="font-display text-xl font-extrabold sm:text-2xl">
                {c.statViews[0]}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{c.statViews[1]}</p>
            </div>
            <div className="rounded-3xl border border-border bg-card p-5 shadow-card">
              <div className="font-display text-xl font-extrabold sm:text-2xl">
                {c.statReach[0]}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{c.statReach[1]}</p>
            </div>
          </div>
          <p className="mt-4 text-muted-foreground">{c.statsBest}</p>
        </div>
      </section>

      {/* Results */}
      <section className="mx-auto max-w-6xl px-5 py-16" data-landing-slide="results">
        <p className="eyebrow">{c.resultsEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.resultsTitle}</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {results.map((r) => (
            <div key={r.t} className="rounded-3xl border border-border bg-card p-7 shadow-card">
              <span className="block size-3 rounded-full bg-peach" />
              <h3 className="mt-4 text-lg font-bold">{r.t}</h3>
              <p className="mt-2 text-muted-foreground">{r.d}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 grid gap-4 rounded-3xl bg-ink p-7 text-ink-foreground sm:grid-cols-2">
          <div>
            <div className="font-display text-4xl font-extrabold">{c.zeroCost[0]}</div>
            <p className="mt-1 opacity-80">{c.zeroCost[1]}</p>
          </div>
          <div>
            <div className="font-display text-4xl font-extrabold">{c.zeroTokens[0]}</div>
            <p className="mt-1 opacity-80">{c.zeroTokens[1]}</p>
          </div>
        </div>
      </section>

      {/* What you get */}
      <section className="mx-auto max-w-6xl px-5 py-16" data-landing-slide="get">
        <p className="eyebrow">{c.getEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.getTitle}</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">{c.getText}</p>
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {getItems.map((g, i) => (
            <li key={g.t} className="rounded-3xl border border-border bg-card p-7 shadow-card">
              <span className="font-display text-sm font-bold text-muted-foreground">0{i + 1}</span>
              <h3 className="mt-3 text-lg font-semibold tracking-tight">{g.t}</h3>
              <p className="mt-2 text-muted-foreground">{g.d}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6 rounded-3xl border-2 border-dashed border-peach p-7">
          <p className="eyebrow text-brand">{c.bonusEyebrow}</p>
          <h3 className="mt-3 text-2xl font-bold">{c.bonusTitle}</h3>
          <p className="mt-2 text-muted-foreground">
            {c.bonusText[0]}
            <b className="text-foreground">{c.bonusText[1]}</b>
            {c.bonusText[2]}
          </p>
        </div>
      </section>

      {/* Memes */}
      <section className="mx-auto max-w-6xl px-5 py-16" data-landing-slide="memes">
        <p className="eyebrow">{c.memesEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.memesTitle}</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          {c.memesText[0]}
          <b className="text-foreground">{c.memesText[1]}</b>
          {c.memesText[2]}
        </p>
        {/* Примеры мемов из нашей базы: те же ролики, что собираются в кабинете. */}
        <div className="mt-10 grid grid-cols-3 gap-3 sm:gap-4">
          {(
            [
              [meme1, memePoster1],
              [meme2, memePoster2],
              [meme3, memePoster3],
            ] as const
          ).map(([v, p], i) => (
            <LandingMedia
              key={i}
              ratio="9/16"
              className="w-full rounded-2xl shadow-soft sm:rounded-3xl"
            >
              <video
                src={v.url}
                poster={p.url}
                width={720}
                height={1280}
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
              />
            </LandingMedia>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted-foreground">{c.memesDemoNote}</p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {c.memesItems.map((m) => (
            <div key={m.t} className="rounded-3xl border border-border bg-card p-7 shadow-card">
              <span className="block size-3 rounded-full bg-peach" />
              <h3 className="mt-4 text-lg font-bold">{m.t}</h3>
              <p className="mt-2 text-muted-foreground">{m.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 py-16" data-landing-slide="faq">
        <p className="eyebrow">{c.faqEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.faqTitle}</h2>
        <Accordion type="single" collapsible className="mt-8">
          {faq.map(([q, a], i) => (
            <AccordionItem key={i} value={`q${i}`}>
              <AccordionTrigger className="text-left text-base font-semibold">{q}</AccordionTrigger>
              <AccordionContent className="text-base text-muted-foreground">{a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      {/* Финальный CTA прищёлкивается к началу экрана, подвал идёт следом без своего snap. */}
      <section id="buy" className="mx-auto max-w-5xl scroll-mt-10 px-5 py-16" data-landing-slide="buy">
        <div className="bg-stage grid gap-8 rounded-[2rem] border border-border p-6 shadow-soft sm:p-10 md:grid-cols-2">
          <div className="min-w-0">
            <h2 className="text-3xl font-bold sm:text-4xl">{c.buyTitle}</h2>
            <p className="mt-3 text-muted-foreground">{c.buyText}</p>
            <p className="eyebrow mt-8">{c.priceEyebrow}</p>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="whitespace-nowrap font-display text-4xl font-extrabold sm:text-5xl">
                {c.freePrice}
              </span>
              <span className="text-muted-foreground">{c.freeAfter}</span>
            </div>
            <ul className="mt-6 space-y-2">
              {getItems.map((g) => (
                <li key={g.t} className="flex gap-2">
                  <span className="font-bold text-brand">✓</span> {g.t}
                </li>
              ))}
              <li className="flex gap-2">
                <span className="font-bold text-brand">✓</span> {c.bonusItem}
              </li>
            </ul>
          </div>
          <div
            id="order-form"
            className="flex min-w-0 scroll-mt-6 flex-col justify-center rounded-3xl bg-card p-6 text-center shadow-card"
          >
            <p className="text-lg font-bold">{c.freeFormTitle}</p>
            <p className="mt-2 text-sm text-muted-foreground">{c.freeNote}</p>
            <Button
              asChild
              variant="hero"
              size="xl"
              className="mt-6 h-auto min-h-14 w-full whitespace-normal px-4 py-4 leading-tight"
              id="form-payment-button"
            >
              <Link to="/register">{c.freeCta}</Link>
            </Button>
            <p className="mt-4 text-sm text-muted-foreground">
              {c.haveAccount}{" "}
              <Link to="/login" className="underline underline-offset-2">
                {c.signInLink}
              </Link>
            </p>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              {c.freeConsent[0]}
              <Link to="/oferta" className="underline underline-offset-2">
                {c.freeConsent[1]}
              </Link>
              {c.freeConsent[2]}
              <Link to="/privacy" className="underline underline-offset-2">
                {c.freeConsent[3]}
              </Link>
              {c.freeConsent[4]}
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-border px-5 py-8 text-center text-sm text-muted-foreground" data-landing-slide-part="footer">
        <p className="mx-auto max-w-3xl text-xs leading-relaxed sm:text-sm">{c.disclaimer}</p>
        <p className="mx-auto mt-6 max-w-3xl text-xs leading-relaxed">
          {c.sellerLabel}: {SELLER_LINE} ·{" "}
          <a href={`mailto:${SELLER.email}`} className="underline underline-offset-2">
            {SELLER.email}
          </a>
        </p>
        <p className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1">
          <a
            href={TELEGRAM_CHANNEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            {c.telegramChannel}
          </a>
          <Link to="/oferta" className="underline underline-offset-2">
            Публичная оферта
          </Link>
          <Link to="/privacy" className="underline underline-offset-2">
            Политика конфиденциальности
          </Link>
          <a href={lang === "en" ? "/en/guides" : "/guides"} className="underline underline-offset-2">
            {lang === "en" ? "Guides" : "Статьи"}
          </a>
        </p>
        <p className="mt-4">
          © {new Date().getFullYear()} by Sergeev · {c.brand}
        </p>
      </footer>
      <StickyPaymentButton />
      <LandingSlides />
    </div>
  );
}
