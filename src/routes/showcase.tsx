import { useContent } from "@/lib/landing-content";
import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { AppUpdateNotice } from "@/components/AppUpdateNotice";
import { DeferredMosaic, DeferredVideo, LandingMedia } from "@/components/landing/LandingMedia";
import { ProductLineTicker } from "@/components/landing/ProductLineTicker";
import { useLang } from "@/lib/i18n";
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
import { ThemeToggle, StickyPaymentButton } from "@/components/landing/PageControls";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";
export const Route = createFileRoute("/showcase")({
  head: ({ matches }) => {
    const lang = langFromHeadMatches(matches);
    return pageHead("home", lang, {
      path: "/showcase",
      title: lang === "en" ? "Reels examples | xReels" : "Примеры Reels | xReels",
      description:
        lang === "en"
          ? "Examples of finished Reels and the results of a single account."
          : "Готовые ролики и результаты одного аккаунта xReels.",
    });
  },
  component: Showcase,
});
function Showcase() {
  const { lang } = useLang(),
    c = useContent();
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
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-background">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2">
          <Link to="/" className="mr-auto">
            <Wordmark className="text-lg" />
          </Link>
          <Link to="/login" className="text-sm">
            {c.signIn}
          </Link>
          <ThemeToggle />
        </div>
        <AppUpdateNotice />
      </header>
      <h1 className="mx-auto max-w-4xl px-5 pt-24 text-center text-4xl font-bold">
        {lang === "en" ? "Reels examples" : "Примеры Reels"}
      </h1>
      <Button asChild className="mx-auto mt-6 flex w-fit" id="hero-start-button">
        <Link to="/register">{c.grabMagic}</Link>
      </Button>
      <a
        href="/#demo"
        className="mx-auto mt-4 block w-fit pb-8 text-sm text-muted-foreground underline underline-offset-4"
      >
        {lang === "en" ? "See how clips and hooks fit together" : "Как соединяются видео и хуки"}
      </a>

      {/* Gallery */}
      <section
        className="gallery-wall relative isolate overflow-hidden px-5 py-16 text-center"
        data-landing-slide="gallery"
      >
        <DeferredMosaic src={mosaic.url} />
        <div
          aria-hidden="true"
          data-landing-loan="bg"
          className="absolute inset-0 -z-10 bg-ink/70"
        />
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
            <DeferredVideo src={reel1.url} poster={reelPoster1.url} width={540} height={960} />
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
              <DeferredVideo src={v.url} poster={p.url} width={540} height={960} />
            </LandingMedia>
          ))}
        </div>
        {/* Бегущая строка продуктовой линейки xReels (список - src/lib/product-line.ts) */}
        <ProductLineTicker lang={lang === "en" ? "en" : "ru"} />
      </section>
      {/* Activity */}
      <section
        className="mx-auto grid max-w-5xl items-center gap-10 px-5 py-16 md:grid-cols-2"
        data-landing-slide="activity"
      >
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
          <DeferredVideo
            src={activityVideo.url}
            poster={activityPoster.url}
            width={432}
            height={884}
          />
        </LandingMedia>
      </section>

      {/* 10-day stats */}
      <section
        className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2"
        data-landing-slide="stats"
      >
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
              <DeferredVideo src={v.url} poster={p.url} width={720} height={1280} />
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
      <div className="mx-auto flex flex-wrap items-center justify-center gap-6 px-4 py-10">
        <Link to="/">{lang === "en" ? "Home" : "На главную"}</Link>
        <Button asChild id="form-payment-button">
          <Link to="/register">{c.grabMagic}</Link>
        </Button>
      </div>
      <StickyPaymentButton />
      <LandingSlides />
    </div>
  );
}
