import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ReelsDemo } from "@/components/landing/ReelsDemo";
import shareImage from "@/assets/reels-share.jpg.asset.json";
import { ThemeToggle, StickyPaymentButton } from "@/components/landing/PageControls";
import { LangProvider, useLang } from "@/lib/i18n";
import { useContent } from "@/lib/landing-content";
import { SELLER, SELLER_LINE } from "@/lib/legal";
import { Wordmark } from "@/components/Wordmark";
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
  head: () => ({
    meta: [
      { title: "Хитрые Reels — рилс пачками без говорящей головы" },
      {
        name: "description",
        content:
          "Сервис сам разбирает твои видео, пишет хуки под нишу и собирает партию Reels. Снимать и монтировать не нужно.",
      },
      { property: "og:title", content: "Хитрые Reels — рилс пачками" },
      {
        property: "og:description",
        content: "Из 5 видео — 25 готовых Reels за пару минут. Без говорящей головы и CapCut.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: new URL(shareImage.url, "https://trygrowig.com").href },
      { name: "twitter:image", content: new URL(shareImage.url, "https://trygrowig.com").href },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <LangProvider>
      <Landing />
    </LangProvider>
  );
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
  const { forWho, steps, results, getItems, faq } = c;
  return (
    <div className="cinematic-site min-h-screen overflow-x-hidden">
      {/* Header */}
      {/* На телефоне всё умещается в одну низкую строку: логотип слева, справа
          вход, регистрация и переключатели. На десктопе к ним добавляется
          ссылка «Как это работает». */}
      {/* Меню закреплено сверху на всех экранах: fixed, потому что sticky
          ломается из-за overflow-x-hidden на обёртке страницы. */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-4 py-2 sm:flex sm:flex-wrap sm:justify-between sm:gap-x-3 sm:px-5 sm:py-3">
          <Wordmark className="min-w-0 truncate text-sm sm:text-lg" />
          <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">
            <a href="#how" className="hidden border-b border-foreground text-sm sm:inline">
              {c.howLink}
            </a>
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

      {/* Hero (отступ сверху увеличен на высоту закреплённого меню) */}
      <section className="cinematic-hero px-5 pb-16 pt-24 text-center sm:pb-20 sm:pt-28">
        <div className="mx-auto max-w-6xl">
          <p className="eyebrow">{c.eyebrow}</p>
          <h1 className="mt-5">
            <Wordmark className="text-[2.6rem] leading-[1.1] sm:text-7xl" />
          </h1>
          <p className="mt-6 text-2xl font-medium sm:text-3xl">{c.subtitle}</p>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {c.heroText[0]}
            <b className="text-foreground">{c.heroText[1]}</b>
            {c.heroText[2]}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm sm:text-base">
            {c.heroStats.map(([a, b, d], i) => (
              <span key={i} className="contents">
                {i > 0 && <span className="text-border">|</span>}
                <span>
                  {a}
                  {b && <b>{b}</b>}
                  {d}
                </span>
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-12">
        <ReelsDemo />
        <div className="mt-8 text-center">
          <Button asChild variant="hero" size="xl">
            <Link to="/register">{c.grabMagic}</Link>
          </Button>
        </div>
      </section>

      {/* Marquee */}
      <div className="overflow-hidden border-y border-peach/40 bg-ink py-4 text-ink-foreground">
        <div className="flex w-max animate-marquee gap-10 whitespace-nowrap font-display text-sm">
          {Array.from({ length: 16 }).map((_, i) => (
            <span key={i}>
              {c.codeWord} <b className="text-brand">{c.codeValue}</b>
            </span>
          ))}
        </div>
      </div>

      {/* Gallery */}
      <section className="gallery-wall relative isolate overflow-hidden px-5 py-16 text-center">
        <div
          aria-hidden="true"
          className="gallery-wall-bg absolute inset-0 -z-20"
          style={{ backgroundImage: `url(${mosaic.url})` }}
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-ink/70" />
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
          <video
            src={reel1.url}
            poster={reelPoster1.url}
            autoPlay
            muted
            loop
            playsInline
            className="gallery-phone relative z-10 mx-auto h-full w-auto rounded-[1.6rem] border-4 border-ink-foreground object-cover shadow-soft"
          />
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
            <video
              key={i}
              src={v.url}
              poster={p.url}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              className={`aspect-[9/16] w-full rounded-3xl bg-muted object-cover shadow-soft ${i === 2 ? "hidden sm:block" : ""}`}
            />
          ))}
        </div>
      </section>

      {/* For who */}
      <section className="mx-auto max-w-4xl px-5 py-16">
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
      <section id="how" className="mx-auto max-w-6xl scroll-mt-10 px-5 py-16">
        <p className="eyebrow">{c.stepsEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.stepsTitle}</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <div key={s.t} className="rounded-3xl border border-border bg-card p-7 shadow-card">
              <span className="font-display text-4xl font-extrabold text-brand">0{i + 1}</span>
              <h3 className="mt-4 text-lg font-bold uppercase">{s.t}</h3>
              <p className="mt-3 text-muted-foreground">{s.d}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 text-sm text-muted-foreground">{c.needPc}</p>
        <div className="mt-8 rounded-3xl bg-secondary p-7">
          <p className="eyebrow">{c.afterEyebrow}</p>
          <p className="mt-3 text-lg font-bold uppercase">{c.afterTitle}</p>
          <p className="mt-2 text-muted-foreground">{c.afterText}</p>
        </div>
      </section>

      {/* Math */}
      <section className="mx-auto max-w-6xl px-5 py-16 text-center">
        <p className="eyebrow">{c.mathEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-5xl">{c.mathTitle}</h2>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3 font-display sm:gap-8">
          {[
            [c.mathNumbers[0], c.mathLabels[0]],
            ["×"],
            [c.mathNumbers[1], c.mathLabels[1]],
          ].map(([n, l], i) =>
            l ? (
              <div key={i} className="rounded-3xl bg-card px-4 py-4 shadow-card sm:px-6 sm:py-5">
                <div className="text-4xl font-extrabold sm:text-6xl">{n}</div>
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
              <div className="text-4xl font-extrabold sm:text-6xl">{c.mathNumbers[2]}</div>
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
      <section className="mx-auto grid max-w-5xl items-center gap-10 px-5 py-16 md:grid-cols-2">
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
        <video
          src={activityVideo.url}
          poster={activityPoster.url}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="mx-auto aspect-[9/18.4] w-full max-w-xs rounded-[2rem] border-4 border-border bg-muted object-cover shadow-soft"
        />
      </section>

      {/* 10-day stats */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2">
        <img
          src={accountStats.url}
          alt={c.statsAlt}
          loading="lazy"
          width={886}
          height={1920}
          className="order-2 mx-auto w-full max-w-xs rounded-[2rem] border-4 border-border bg-muted shadow-soft md:order-1"
        />
        <div className="order-1 md:order-2">
          <p className="eyebrow">{c.statsEyebrow}</p>
          <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.statsTitle}</h2>
          <p className="mt-4 text-lg text-muted-foreground">{c.statsText}</p>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="rounded-3xl border border-border bg-card p-5 shadow-card">
              <div className="font-display text-xl font-extrabold sm:text-2xl">{c.statViews[0]}</div>
              <p className="mt-1 text-sm text-muted-foreground">{c.statViews[1]}</p>
            </div>
            <div className="rounded-3xl border border-border bg-card p-5 shadow-card">
              <div className="font-display text-xl font-extrabold sm:text-2xl">{c.statReach[0]}</div>
              <p className="mt-1 text-sm text-muted-foreground">{c.statReach[1]}</p>
            </div>
          </div>
          <p className="mt-4 text-muted-foreground">{c.statsBest}</p>
        </div>
      </section>

      {/* Results */}
      <section className="mx-auto max-w-6xl px-5 py-16">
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
      <section className="mx-auto max-w-6xl px-5 py-16">
        <p className="eyebrow">{c.getEyebrow}</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.getTitle}</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">{c.getText}</p>
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {getItems.map((g, i) => (
            <li key={g.t} className="rounded-3xl border border-border bg-card p-7 shadow-card">
              <span className="font-display text-sm font-bold text-muted-foreground">0{i + 1}</span>
              <h3 className="mt-3 text-lg font-bold uppercase">{g.t}</h3>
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
      <section className="mx-auto max-w-6xl px-5 py-16">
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
            <video
              key={i}
              src={v.url}
              poster={p.url}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              className="aspect-[9/16] w-full rounded-2xl bg-muted object-cover shadow-soft sm:rounded-3xl"
            />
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
      <section className="mx-auto max-w-3xl px-5 py-16">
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

      {/* Buy */}
      <section id="buy" className="mx-auto max-w-5xl scroll-mt-10 px-5 py-16">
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

      <footer className="border-t border-border px-5 py-8 text-center text-sm text-muted-foreground">
        <p className="mx-auto max-w-3xl text-xs leading-relaxed sm:text-sm">{c.disclaimer}</p>
        <p className="mx-auto mt-6 max-w-3xl text-xs leading-relaxed">
          {c.sellerLabel}: {SELLER_LINE} ·{" "}
          <a href={`mailto:${SELLER.email}`} className="underline underline-offset-2">
            {SELLER.email}
          </a>
        </p>
        <p className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1">
          <Link to="/oferta" className="underline underline-offset-2">
            Публичная оферта
          </Link>
          <Link to="/privacy" className="underline underline-offset-2">
            Политика конфиденциальности
          </Link>
        </p>
        <p className="mt-4">
          © {new Date().getFullYear()} by Sergeev · {c.brand}
        </p>
      </footer>
      <StickyPaymentButton />
    </div>
  );
}
