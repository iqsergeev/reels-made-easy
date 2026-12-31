import { ArrowRight } from "lucide-react";
import { Site } from "@/components/landing/site/Site";
import "@/components/landing/site/reading.css";
import { RU_DISCLAIMER, faqPath, guidePath, type GuideLang } from "@/lib/guides-content";
import { ldScript } from "@/lib/guides-meta";
import { MCP_ENDPOINT, MCP_TOOLS, PRODUCT_FACTS_UPDATED, SUBSCRIPTIONS } from "@/lib/product-facts";

const ORG_ID = "https://xreels.one/#organization";
const APP_ID = "https://xreels.one/#app";

function formatDate(iso: string, lang: GuideLang) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString(lang === "en" ? "en-US" : "ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function Crumbs({ lang, name }: { lang: GuideLang; name: string }) {
  return (
    <nav aria-label={lang === "en" ? "Breadcrumbs" : "Навигация"} className="reading-crumbs">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <li className="flex items-center gap-2">
          <a className="underline-offset-2 hover:underline" href="/">
            {lang === "en" ? "Home" : "Главная"}
          </a>
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden>/</span>
          <span>{name}</span>
        </li>
      </ol>
    </nav>
  );
}

function breadcrumb(lang: GuideLang, name: string, path: string) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: lang === "en" ? "Home" : "Главная",
        item: "https://xreels.one/",
      },
      { "@type": "ListItem", position: 2, name, item: "https://xreels.one" + path },
    ],
  };
}

function Price({ lang }: { lang: GuideLang }) {
  const en = lang === "en";
  return (
    <div className="reading-faq-list">
      {SUBSCRIPTIONS.map((s) => (
        <div key={s.id} className="reading-faq-item">
          <h3 className="text-[17px] font-semibold leading-snug">
            {s.name[lang]} -{" "}
            {s.priceRub === 0
              ? en
                ? "0 RUB"
                : "0 ₽"
              : s.priceRub.toLocaleString("ru-RU") + (en ? " RUB per month" : " ₽ в месяц")}
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
            {s.includes[lang].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Cta({ lang }: { lang: GuideLang }) {
  const en = lang === "en";
  return (
    <aside className="reading-cta">
      <p className="text-[20px] font-semibold leading-tight">
        {en ? "Make your first reels free" : "Собери первые ролики бесплатно"}
      </p>
      <p className="mt-2 leading-relaxed text-muted-foreground">
        {en
          ? "Upload videos from your camera roll - xReels writes hooks for your niche and builds ready Reels. No card needed."
          : "Загрузи видео из галереи - xReels напишет хуки под твою нишу и соберёт готовые Reels. Карта не нужна."}
      </p>
      <a href="/register" className="cta">
        {en ? "Start free" : "Начать бесплатно"} <ArrowRight size={18} aria-hidden />
      </a>
    </aside>
  );
}

export function AboutPage({ lang }: { lang: GuideLang }) {
  const en = lang === "en";
  const path = en ? "/en/about" : "/about";
  const name = en ? "About xReels" : "О сервисе xReels";
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "AboutPage",
        "@id": "https://xreels.one" + path + "#page",
        name,
        url: "https://xreels.one" + path,
        inLanguage: lang,
        dateModified: PRODUCT_FACTS_UPDATED,
        about: { "@id": APP_ID },
        publisher: { "@id": ORG_ID },
      },
      {
        "@type": "Organization",
        "@id": ORG_ID,
        name: "xReels",
        alternateName: ["икс рилс"],
        url: "https://xreels.one",
        logo: "https://xreels.one/favicon-512.png?v=339",
        email: "sergeevmlm@gmail.com",
        sameAs: ["https://t.me/x_reels"],
      },
      breadcrumb(lang, name, path),
    ],
  };
  return (
    <Site
      localeLink={{ lang, href: en ? "/about" : "/en/about", title: en ? "Русский" : "English" }}
      footerDisclaimer={en ? null : RU_DISCLAIMER}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(ld) }} />
      <main lang={lang} className="wrap reading reading-page-article">
        <article className="reading-body">
          <Crumbs lang={lang} name={name} />
          <h1 className="reading-title">{en ? "What is xReels?" : "Что такое xReels?"}</h1>
          <p className="reading-meta reading-date">
            {en ? "xReels team" : "Команда xReels"} · {en ? "Updated " : "Обновлено "}
            <time dateTime={PRODUCT_FACTS_UPDATED}>{formatDate(PRODUCT_FACTS_UPDATED, lang)}</time>
          </p>
          <p className="reading-lead">
            {en
              ? "xReels is an online service at xreels.one that builds ready Reels and short vertical videos from videos already in your camera roll. It writes hooks for your niche, assembles 9:16 reels and can post them on a schedule to Instagram, TikTok and Facebook. It works in the browser on desktop and phone."
              : "xReels - онлайн-сервис на xreels.one, который собирает готовые Reels и короткие вертикальные видео из роликов, уже лежащих у тебя в галерее. Он пишет хуки под твою нишу, собирает ролики 9:16 и может публиковать их по расписанию в Instagram, TikTok и Facebook. Работает в браузере на компьютере и телефоне."}
          </p>

          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">
              {en ? "Who is xReels for?" : "Для кого подходит xReels?"}
            </h2>
            <p className="mt-3 leading-relaxed">
              {en
                ? "For experts, creators, small businesses and specialists who need regular short videos but have no time to film themselves, write hooks and edit every day."
                : "Для экспертов, авторов, малого бизнеса и специалистов, которым нужны регулярные короткие видео, но нет времени каждый день снимать себя, придумывать хуки и монтировать."}
            </p>
          </section>

          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">
              {en ? "What does xReels do?" : "Что умеет xReels?"}
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">
              {(en
                ? [
                    "Sorts uploaded clips by subject and removes duplicates, dark and blurry footage.",
                    "Learns once what your account is about and writes on-screen hooks for that niche.",
                    "Builds vertical 9:16 reels: text stays in the safe zone and away from faces.",
                    "OKI, a personal AI assistant: hooks, scripts, carousel copy and content ideas inside the cabinet.",
                    "Yapping: recording talking-head videos with a built-in teleprompter.",
                    "Carousels, images and AI video in the same cabinet.",
                    "Media plan and autopilot: scheduled posting to Instagram, TikTok and Facebook, trial reels, several accounts.",
                    "Statistics: views and comments for 7, 30 or 90 days.",
                    "MCP server: connect an AI assistant to your media plan, reel builds and voiceovers.",
                  ]
                : [
                    "Разбирает загруженные видео по сюжетам и убирает дубли, тёмные и размытые кадры.",
                    "Один раз узнаёт, про что твой аккаунт, и пишет хуки текстом на экране под эту нишу.",
                    "Собирает вертикальные ролики 9:16: текст в безопасной зоне и не поверх лица.",
                    "OKI - личный ИИ-ассистент: хуки, сценарии, тексты каруселей и идеи для контента прямо в кабинете.",
                    "Яппинг: запись видео с говорящей головой и встроенным телесуфлёром.",
                    "Карусели, картинки и видео с нейросетями в том же кабинете.",
                    "Медиаплан и автопилот: публикация по расписанию в Instagram, TikTok и Facebook, пробные Reels, несколько аккаунтов.",
                    "Статистика: просмотры и комментарии за 7, 30 или 90 дней.",
                    "MCP-сервер: подключи ИИ-ассистента к медиаплану, сборке роликов и озвучке.",
                  ]
              ).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>

          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">
              {en ? "How much does xReels cost?" : "Сколько стоит xReels?"}
            </h2>
            <p className="mt-3 leading-relaxed">
              {en
                ? "There is a free version with no card. Paid access comes as a monthly subscription that you can cancel anytime. Full details are on the "
                : "Есть бесплатная версия без карты. Платный доступ оформляется подпиской на месяц, её можно отменить в любой момент. Подробности на странице "}
              <a className="underline underline-offset-4" href="/credits-pricing">
                {en ? "pricing page" : "«Цены»"}
              </a>
              .
            </p>
            <div className="mt-4">
              <Price lang={lang} />
            </div>
          </section>

          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">
              {en ? "Who runs xReels?" : "Кто делает xReels?"}
            </h2>
            <p className="mt-3 leading-relaxed">
              {en
                ? "xReels is run by sole proprietor Sergeev Aleksandr Sergeevich (OGRNIP 318502900019482, INN 502908788792), Moscow region, Mytishchi. Contact: "
                : "Сервис xReels оказывает ИП Сергеев Александр Сергеевич (ОГРНИП 318502900019482, ИНН 502908788792), Московская область, г. Мытищи. Связь: "}
              <a className="underline underline-offset-4" href="mailto:sergeevmlm@gmail.com">
                sergeevmlm@gmail.com
              </a>
              {en ? ". News and updates are in the " : ". Новости и обновления - в "}
              <a
                className="underline underline-offset-4"
                href="https://t.me/x_reels"
                target="_blank"
                rel="noopener noreferrer"
              >
                {en ? "Telegram channel" : "Telegram-канале"}
              </a>
              .
            </p>
          </section>

          <Cta lang={lang} />

          <section className="reading-related">
            <h2 className="text-[20px] leading-tight">{en ? "Read next" : "Читай также"}</h2>
            <ul className="mt-3 space-y-2">
              <li>
                <a className="underline underline-offset-2" href={faqPath(lang)}>
                  {en ? "xReels FAQ" : "Вопросы и ответы про xReels"}
                </a>
              </li>
              <li>
                <a className="underline underline-offset-2" href={guidePath(lang)}>
                  {en ? "All guides" : "Все статьи"}
                </a>
              </li>
              <li>
                <a className="underline underline-offset-2" href={en ? "/en/ai" : "/ai"}>
                  {en ? "xReels for AI agents" : "xReels для ИИ-агентов"}
                </a>
              </li>
            </ul>
          </section>
        </article>
      </main>
    </Site>
  );
}

export function AgentsPage({ lang }: { lang: GuideLang }) {
  const en = lang === "en";
  const path = en ? "/en/ai" : "/ai";
  const name = en ? "xReels for AI agents" : "xReels для ИИ-агентов";
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        "@id": "https://xreels.one" + path + "#article",
        headline: name,
        url: "https://xreels.one" + path,
        inLanguage: lang,
        dateModified: PRODUCT_FACTS_UPDATED,
        about: { "@id": APP_ID },
        author: { "@id": ORG_ID },
        publisher: { "@id": ORG_ID },
      },
      breadcrumb(lang, name, path),
    ],
  };
  const resources: Array<[string, string, string]> = [
    [
      "/llms.txt",
      "llms.txt",
      en
        ? "short description of xReels for language models"
        : "краткое описание xReels для языковых моделей",
    ],
    [
      "/llms-full.txt",
      "llms-full.txt",
      en
        ? "full description and short answers from every guide"
        : "полное описание и краткие ответы всех статей",
    ],
    [
      "/api/public/product.json",
      "product.json",
      en ? "product, subscriptions and links in JSON" : "продукт, подписки и ссылки в JSON",
    ],
    [
      "/openapi.json",
      "openapi.json",
      en ? "OpenAPI description of public resources" : "OpenAPI-описание публичных ресурсов",
    ],
    ["/.well-known/mcp.json", "mcp.json", en ? "MCP server manifest" : "манифест MCP-сервера"],
    [
      "/.well-known/oauth-protected-resource",
      "OAuth",
      en ? "protected resource metadata" : "метаданные защищённого ресурса",
    ],
    ["/sitemap.xml", "sitemap.xml", en ? "site map" : "карта сайта"],
  ];
  return (
    <Site
      localeLink={{ lang, href: en ? "/ai" : "/en/ai", title: en ? "Русский" : "English" }}
      footerDisclaimer={en ? null : RU_DISCLAIMER}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(ld) }} />
      <main lang={lang} className="wrap reading reading-page-article">
        <article className="reading-body">
          <Crumbs lang={lang} name={name} />
          <h1 className="reading-title">{name}</h1>
          <p className="reading-meta reading-date">
            {en ? "xReels team" : "Команда xReels"} · {en ? "Updated " : "Обновлено "}
            <time dateTime={PRODUCT_FACTS_UPDATED}>{formatDate(PRODUCT_FACTS_UPDATED, lang)}</time>
          </p>
          <p className="reading-lead">
            {en
              ? "AI assistants and agents can read structured facts about xReels and, with the user's permission, work in the user's xReels account through the MCP server at " +
                MCP_ENDPOINT +
                "."
              : "ИИ-ассистенты и агенты могут читать структурированные факты о xReels и, с разрешения пользователя, работать в его аккаунте xReels через MCP-сервер " +
                MCP_ENDPOINT +
                "."}
          </p>

          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">
              {en
                ? "How do I connect an AI assistant to xReels?"
                : "Как подключить ИИ-ассистента к xReels?"}
            </h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 leading-relaxed">
              <li>
                {en
                  ? "Open the MCP section in the xReels cabinet and copy the connection details or create an access key."
                  : "Открой раздел MCP в кабинете xReels и скопируй данные подключения или создай ключ доступа."}
              </li>
              <li>
                {en
                  ? "Add the server address " +
                    MCP_ENDPOINT +
                    " to your assistant (Streamable HTTP)."
                  : "Добавь в ассистент адрес сервера " + MCP_ENDPOINT + " (Streamable HTTP)."}
              </li>
              <li>
                {en
                  ? "Sign in to xReels when the assistant asks, or pass the key in the Authorization: Bearer header."
                  : "Войди в xReels, когда ассистент попросит, или передай ключ в заголовке Authorization: Bearer."}
              </li>
            </ol>
            <p className="mt-3 leading-relaxed">
              {en
                ? "Actions that spend credits debit them as in the cabinet. The agent acts only within the access you granted."
                : "Действия, которые тратят кредиты, списывают их так же, как в кабинете. Агент работает только в рамках доступа, который ты выдал."}
            </p>
          </section>

          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">
              {en ? "Which MCP tools does xReels provide?" : "Какие инструменты MCP есть у xReels?"}
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">
              {MCP_TOOLS.map((t) => (
                <li key={t.name}>
                  <code>{t.name}</code> - {en ? t.en : t.ru}
                </li>
              ))}
            </ul>
          </section>

          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">
              {en
                ? "Where are the machine-readable descriptions?"
                : "Где лежат машиночитаемые описания?"}
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">
              {resources.map(([href, label, text]) => (
                <li key={href}>
                  <a className="underline underline-offset-2" href={href}>
                    {label}
                  </a>{" "}
                  - {text}
                </li>
              ))}
            </ul>
          </section>

          <section className="reading-section">
            <h2 className="text-[22px] leading-tight">
              {en
                ? "What is xReels and how much does it cost?"
                : "Что такое xReels и сколько он стоит?"}
            </h2>
            <p className="mt-3 leading-relaxed">
              {en
                ? "xReels builds ready Reels from videos in your camera roll and posts them on a schedule. There is a free version, then monthly subscriptions Basic (1 690 RUB) and Full access (4 990 RUB). "
                : "xReels собирает готовые Reels из видео в твоей галерее и публикует их по расписанию. Есть бесплатная версия, дальше подписки на месяц «Базовый» (1 690 ₽) и «Полный доступ» (4 990 ₽). "}
              <a className="underline underline-offset-4" href={en ? "/en/about" : "/about"}>
                {en ? "About xReels" : "Подробнее о сервисе"}
              </a>
            </p>
          </section>
        </article>
      </main>
    </Site>
  );
}
