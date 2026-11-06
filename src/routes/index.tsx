import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ReelsDemo } from "@/components/landing/ReelsDemo";
import { Countdown } from "@/components/landing/Countdown";
import { OrderForm } from "@/components/landing/OrderForm";
import shareImage from "@/assets/reels-share.jpg.asset.json";
import studioImage from "@/assets/magic-studio.jpg";
import studioLightImage from "@/assets/magic-studio-light.jpg";
import { ThemeToggle, StickyPaymentButton } from "@/components/landing/PageControls";
import { PurchaseNotice } from "@/components/landing/PurchaseNotice";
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

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Хитрые Reels — рилс пачками без говорящей головы" },
      {
        name: "description",
        content:
          "ИИ-агенты пишут хуки и описания, а Магия монтирует партию Reels из твоих видео. 0 ₽ и 0 токенов на монтаж.",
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

const forWho = [
  ["Устал снимать", "говорящую голову."],
  ["Устал тратить вечера на", "монтаж и CapCut."],
  ["Устал нанимать монтажёра и", "платить за каждый Reels."],
  ["Устал вместо работы с клиентами", "плясать вокруг Instagram."],
  ["Но хочет регулярно выпускать Reels из кадров, которые", "уже есть на телефоне."],
];

const steps = [
  {
    t: "Берёшь видео из галереи",
    d: "Прогулки, путешествия, рабочие моменты — всё, что уже лежит в телефоне, становится подложкой.",
  },
  {
    t: "Агент пишет хуки и описания",
    d: "Берёт механики хуков из роликов-миллионников и адаптирует их под твою нишу.",
  },
  {
    t: "Магия монтирует",
    d: "Комбинирует видео и хуки, накладывает заголовки и собирает партию готовых Reels.",
  },
];

const results = [
  { t: "Новые подписки", d: "Пробные Reels приводят новых людей в профиль." },
  { t: "Кодовые слова в комментариях", d: "Зрители пишут кодовое слово и попадают в воронку." },
  { t: "Запросы в директ", d: "После публикаций приходят вопросы о цене и записи." },
];

const getItems = [
  { t: "ИИ-агент для хуков", d: "Адаптирует под твою нишу механики уже проверенных хуков." },
  {
    t: "ИИ-агент для продающих описаний",
    d: "Готовит тексты к Reels с твоими смыслами и призывом к действию.",
  },
  {
    t: "Пакетный монтаж Reels",
    d: "Магия комбинирует подложки и хуки и собирает ролики сразу пачкой.",
  },
];

const faq = [
  [
    "Нужно показывать лицо или записывать голос?",
    "Нет. Достаточно видео из галереи. Хук появляется текстом на экране — без говорящей головы и озвучки.",
  ],
  [
    "У меня нет красивых видео. Что делать?",
    "Загляни в галерею: поездки, закаты, дорога, кофе, природа. Если ничего нет — выйди на прогулку и сними пару коротких видео.",
  ],
  [
    "Будут ли скрытые платежи?",
    "За продукт платишь один раз. Для ИИ-агентов понадобится своя подписка на Claude или ChatGPT. Монтаж работает на компьютере без подписок и токенов.",
  ],
  [
    "Можно установить на телефон?",
    "В этой версии Магия ставится на ноутбук или компьютер.",
  ],
  [
    "Это просто промпты?",
    "Нет. Ты получаешь настроенных ИИ-агентов и инструмент пакетного монтажа — с готовым порядком действий.",
  ],
];

function Index() {
  return (
    <div className="cinematic-site min-h-screen overflow-x-hidden">
      {/* Header */}
      <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-border px-5 py-5">
        <div className="text-sm">
          <b>by Sergeev</b> <span className="hidden text-muted-foreground sm:inline">/ контент на автомате</span>
        </div>
        <div className="flex items-center gap-3">
        <a href="#how" className="border-b border-foreground text-sm">
          Как это работает ↓
        </a>
        <ThemeToggle />
        </div>
      </header>

      {/* Hero */}
      <section className="cinematic-hero relative isolate overflow-hidden px-5 pt-10 text-center sm:pt-14">
        <img src={studioImage} alt="Магия превращает видео из галереи в готовые Reels" width={1920} height={1024} fetchPriority="high" className="cinematic-hero-image cinematic-hero-image-dark" />
        <img src={studioLightImage} alt="Магия превращает видео из галереи в готовые Reels" width={1920} height={1024} className="cinematic-hero-image cinematic-hero-image-light" />
        <div className="cinematic-hero-copy mx-auto max-w-6xl">
        <p className="eyebrow">Твоя личная фабрика контента</p>
        <h1 className="cinematic-title mt-5 text-5xl font-extrabold leading-[1.15] sm:text-7xl">
          Хитрые <span>Reels</span>
        </h1>
        <p className="mt-6 text-2xl font-medium sm:text-3xl">Рилс пачками. Без говорящей головы.</p>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          ИИ-агент напишет{" "}
          <b className="text-foreground">хуки на базе проверенных хуков из роликов-миллионников</b>,
          подготовит продающие описания и смонтирует партию из твоих подложек.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm sm:text-base">
          <span>
            Монтаж — <b>0 ₽</b>
          </span>
          <span className="text-border">|</span>
          <span>
            <b>0 токенов</b> на монтаж
          </span>
          <span className="text-border">|</span>
          <span>Твои кадры → готовые рилс</span>
        </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-12">
        <ReelsDemo />
        <div className="mt-8 text-center">
          <Button asChild variant="hero" size="xl">
            <a href="#buy">Забрать Магию</a>
          </Button>
        </div>
      </section>

      {/* Marquee */}
      <div className="overflow-hidden border-y border-peach/40 bg-ink py-4 text-ink-foreground">
        <div className="flex w-max animate-marquee gap-10 whitespace-nowrap font-display text-sm">
          {Array.from({ length: 16 }).map((_, i) => (
            <span key={i}>
              Кодовое слово: <b className="text-peach">РИЛС</b>
            </span>
          ))}
        </div>
      </div>

      {/* Gallery */}
      <section className="gallery-wall relative isolate overflow-hidden px-5 py-16 text-center">
        <div aria-hidden="true" className="gallery-wall-bg absolute inset-0 -z-20" style={{ backgroundImage: `url(${mosaic.url})` }} />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-ink/70" />
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink-foreground/80">Смотри на свои кадры по-новому</p>
        <div className="relative mx-auto mt-6 h-[380px] max-w-md">
          {[
            "left-0 top-[42%] -rotate-6 [animation-delay:0s]",
            "left-[-4%] top-[56%] -rotate-3 [animation-delay:1.2s]",
            "right-[-4%] top-[18%] rotate-6 [animation-delay:0.6s]",
            "right-0 top-[48%] rotate-3 [animation-delay:1.8s]",
          ].map((c) => (
            <span key={c} className={`gallery-bubble absolute whitespace-nowrap rounded-full border border-ink-foreground/20 bg-ink/60 px-4 py-2 text-sm text-ink-foreground backdrop-blur-sm ${c}`}>
              💬 Кодовое слово: <b>РИЛС</b>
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
        <h2 className="mx-auto mt-10 max-w-3xl text-3xl font-bold text-ink-foreground sm:text-5xl">Твои старые кадры и есть новый контент.</h2>
        <p className="mx-auto mt-4 max-w-xl text-ink-foreground/80">Кадры из твоей галереи становятся подложками для новых рилс.</p>
        <div className="mx-auto mt-12 grid max-w-3xl grid-cols-2 gap-4 sm:grid-cols-3">
          {([[reel2, reelPoster2], [reel3, reelPoster3], [reel1, reelPoster1]] as const).map(([v, p], i) => (
            <video key={i} src={v.url} poster={p.url} autoPlay muted loop playsInline preload="metadata"
              className={`aspect-[9/16] w-full rounded-3xl bg-muted object-cover shadow-soft ${i === 2 ? "hidden sm:block" : ""}`} />
          ))}
        </div>
      </section>

      {/* For who */}
      <section className="mx-auto max-w-4xl px-5 py-16">
        <p className="eyebrow">Для кого это</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">Идеально для тех, кто…</h2>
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
        <p className="eyebrow">Всего три шага</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">Как работает Магия?</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <div key={s.t} className="rounded-3xl border border-border bg-card p-7 shadow-card">
              <span className="font-display text-4xl font-extrabold text-peach">0{i + 1}</span>
              <h3 className="mt-4 text-lg font-bold uppercase">{s.t}</h3>
              <p className="mt-3 text-muted-foreground">{s.d}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 text-sm text-muted-foreground">Для работы нужен ноутбук или ПК.</p>
        <div className="mt-8 rounded-3xl bg-secondary p-7">
          <p className="eyebrow">После сборки</p>
          <p className="mt-3 text-lg font-bold uppercase">Загружаешь ролики в пробные Reels</p>
          <p className="mt-2 text-muted-foreground">
            Тестируешь хуки: смотришь просмотры, подписки и комментарии, находишь лучшие и используешь их дальше.
          </p>
        </div>
      </section>

      {/* Math */}
      <section className="mx-auto max-w-6xl px-5 py-16 text-center">
        <p className="eyebrow">Математика Магии</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-5xl">Из пяти видео — 25 готовых Reels.</h2>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-4 font-display sm:gap-8">
          {[
            ["5", "подложек"],
            ["×"],
            ["5", "хуков"],
            ["="],
            ["25", "готовых Reels"],
          ].map(([n, l], i) =>
            l ? (
              <div
                key={i}
                className={`rounded-3xl px-6 py-5 shadow-card ${
                  n === "25" ? "bg-peach-gradient text-peach-foreground" : "bg-card"
                }`}
              >
                <div className="text-5xl font-extrabold sm:text-6xl">{n}</div>
                <div className="mt-1 font-sans text-sm">{l}</div>
              </div>
            ) : (
              <span key={i} className="text-4xl text-muted-foreground">
                {n}
              </span>
            ),
          )}
        </div>
        <p className="mx-auto mt-8 max-w-xl text-muted-foreground">
          Партия из 25 Reels <b className="text-foreground">за 1–2 минуты</b>. Больше подложек и хуков — больше
          вариантов для тестов.
        </p>
      </section>

      {/* Activity */}
      <section className="mx-auto grid max-w-5xl items-center gap-10 px-5 py-16 md:grid-cols-2">
        <div>
          <p className="eyebrow">Живой аккаунт</p>
          <h2 className="mt-4 text-3xl font-bold sm:text-4xl">Активность на аккаунте — каждую минуту.</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Пачка Reels выходит регулярно, поэтому лайки, репосты и новые подписчики приходят{" "}
            <b className="text-foreground">постоянно</b> — а не раз в месяц после удачного ролика.
          </p>
          <p className="mt-4 text-muted-foreground">Это реальная лента уведомлений после запуска пробных Reels.</p>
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
          alt="Статистика Instagram за 10 дней: 1 305 058 просмотров Reels"
          loading="lazy"
          width={886}
          height={1920}
          className="order-2 mx-auto w-full max-w-xs rounded-[2rem] border-4 border-border bg-muted shadow-soft md:order-1"
        />
        <div className="order-1 md:order-2">
          <p className="eyebrow">Результат за 10 дней</p>
          <h2 className="mt-4 text-3xl font-bold sm:text-4xl">1,3 млн просмотров с нулевого аккаунта.</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Никакой рекламы и говорящей головы — только пачки Reels из старых кадров.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="rounded-3xl border border-border bg-card p-5 shadow-card">
              <div className="font-display text-2xl font-extrabold">1 305 058</div>
              <p className="mt-1 text-sm text-muted-foreground">просмотров Reels</p>
            </div>
            <div className="rounded-3xl border border-border bg-card p-5 shadow-card">
              <div className="font-display text-2xl font-extrabold">889 837</div>
              <p className="mt-1 text-sm text-muted-foreground">охваченных аккаунтов</p>
            </div>
          </div>
          <p className="mt-4 text-muted-foreground">Лучший ролик — 361 тыс. просмотров.</p>
        </div>
      </section>

      {/* Results */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <p className="eyebrow">Что происходит после публикации</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">Пробные Reels работают на тебя.</h2>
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
            <div className="font-display text-4xl font-extrabold">0 ₽</div>
            <p className="mt-1 opacity-80">дополнительных расходов на монтаж</p>
          </div>
          <div>
            <div className="font-display text-4xl font-extrabold">0</div>
            <p className="mt-1 opacity-80">токенов ИИ на сборку роликов</p>
          </div>
        </div>
      </section>

      {/* What you get */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <p className="eyebrow">Что ты забираешь?</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">Свою Магию.</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Двух ИИ-агентов и инструмент, который собирает готовые Reels сразу пачкой.
        </p>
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
          <p className="eyebrow text-peach">Бонус за оплату</p>
          <h3 className="mt-3 text-2xl font-bold">Агент для транскрибации</h3>
          <p className="mt-2 text-muted-foreground">
            Переводит речь в текст <b className="text-foreground">за 0 ₽ и 0 токенов</b> — созвоны, планёрки,
            обучающие видео. Больше никаких подписок на боты.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 py-16">
        <p className="eyebrow">Перед тем как забрать</p>
        <h2 className="mt-4 text-3xl font-bold sm:text-4xl">Остались вопросы?</h2>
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
          <div>
            <h2 className="text-3xl font-bold sm:text-4xl">Забирай доступ прямо сейчас</h2>
            <p className="mt-3 text-muted-foreground">
              Разовая оплата — твоя Магия и два настроенных ИИ-агента.
            </p>
            <p className="eyebrow mt-8">Цена в первые 24 часа</p>
            <div className="mt-2 flex items-baseline gap-4">
              <span className="whitespace-nowrap text-xl text-muted-foreground line-through">3 590 ₽</span>
              <span className="whitespace-nowrap font-display text-4xl font-extrabold sm:text-5xl">1 590 ₽</span>
            </div>
            <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm text-ink-foreground">
              Скидка сгорит через <Countdown />
            </div>
            <ul className="mt-6 space-y-2">
              {getItems.map((g) => (
                <li key={g.t} className="flex gap-2">
                  <span className="font-bold text-peach">✓</span> {g.t}
                </li>
              ))}
              <li className="flex gap-2">
                <span className="font-bold text-peach">✓</span> Бонус: агент для транскрибации
              </li>
            </ul>
          </div>
          <div id="order-form" className="scroll-mt-6 rounded-3xl bg-card p-6 shadow-card">
            <OrderForm />
          </div>
        </div>
      </section>

      <footer className="border-t border-border px-5 py-8 text-center text-sm text-muted-foreground">
        <p className="mx-auto max-w-3xl text-xs leading-relaxed sm:text-sm">
          Instagram — продукт компании Meta, деятельность которой признана экстремистской и запрещена
          на территории РФ. Доступ к Instagram на территории России ограничен.
        </p>
        <p className="mt-4">
          © {new Date().getFullYear()} by Sergeev · Хитрые Reels
        </p>
      </footer>
      <StickyPaymentButton />
      <PurchaseNotice />
    </div>
  );
}
