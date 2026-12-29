import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { hasSession } from "@/lib/auth";
import { LINK_EXPIRED_HREF, parseAuthReturn } from "@/lib/auth-return";
import { leaveToCabinet } from "@/lib/credentials";
import { OKI_CHAT_PATH, hasStoredSessionHint, shouldRedirectHomeToOkiChat } from "@/lib/home-redirect";
import { HOME_OG_IMAGE, homeJsonLdScript, langFromHeadMatches, pageHead } from "@/lib/page-meta";
import { useLang } from "@/lib/i18n";
import { useContent } from "@/lib/landing-content";
import { StickyPaymentButton } from "@/components/landing/PageControls";
import { Site, Formats, How, Modules, Guides } from "@/components/landing/site/Site";
import { CabinetSample } from "@/components/landing/site/CabinetSample";
import { ReelDemo, ReelMatrix } from "@/components/landing/site/ReelDemo";
import { VideoTemplates } from "@/components/landing/site/VideoTemplates";
import { siteCopy } from "@/components/landing/site/copy";

export const Route = createFileRoute("/")({
  head: ({ matches }) => pageHead("home", langFromHeadMatches(matches), { ogImage: HOME_OG_IMAGE }),
  component: Landing,
});
function Landing() {
  const { lang } = useLang(),
    en = lang === "en";
  const c = useContent();
  const { faq } = siteCopy[lang];
  // Вошедший пользователь сразу попадает в чат OKI (кроме ?landing=1, входа и возвратов оплаты).
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const { search, hash } = window.location;
    if (!shouldRedirectHomeToOkiChat(search, hash, true)) return;
    if (!hasStoredSessionHint(window.localStorage)) return;
    setLeaving(true);
    let alive = true;
    void hasSession().then((signedIn) => {
      if (!alive) return;
      if (signedIn) window.location.replace(OKI_CHAT_PATH);
      else setLeaving(false);
    });
    return () => {
      alive = false;
    };
  }, []);
  // Preserve magic links that land on / with auth tokens rather than the callback route.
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

  if (leaving) return <div style={{ minHeight: "100vh", background: "#0b0b0b" }} aria-busy="true" />;

  return (
    <>
      <Site>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: homeJsonLdScript(lang) }}
        />
        <main className="wrap home">
          <section className="hero sysh" data-landing-slide="hero">
            <article>
              <span className="eyebrow">
                {en ? "OKI · CONTENT ASSISTANT" : "OKI · КОНТЕНТ-АССИСТЕНТ"}
              </span>
              <h1>{c.heroTitle}</h1>
              <p>{c.heroSub}</p>
              <Link to="/register" className="cta" id="hero-start-button">
                {c.grabMagic}
                <ArrowRight size={22} />
              </Link>
              <small>
                {en
                  ? "Start free. No card or Instagram account needed."
                  : "Начни бесплатно, без карты и подключения Instagram."}
              </small>
            </article>
            <ReelDemo />
          </section>
          <ReelMatrix />
          <How />
          <Formats />
          <VideoTemplates en={en} />
          <section className="block split syswide" data-landing-slide="calendar">
            <div>
              <div className="sectioncopy">
                <span className="eyebrow">{en ? "MEDIA PLAN" : "МЕДИАПЛАН"}</span>
                <h2>{en ? "Decide what goes out and when" : "Реши, что и когда выйдет"}</h2>
                <p className="lead">
                  {en
                    ? "Put finished Reels on your calendar. Automatic publishing is optional. It requires a supported account and a plan with publishing access."
                    : "Поставь готовые ролики в календарь. Автопубликацию подключи отдельно: для неё нужна подходящая подписка и аккаунт поддерживаемой соцсети."}
                </p>
              </div>
              <a className="localcta" href="/products/plan">
                {en ? "Explore the media plan" : "Как работает медиаплан"} <ArrowRight size={20} />
              </a>
            </div>
            <CabinetSample planning />
          </section>
          <section className="block" data-landing-slide="integrations">
            <div className="sectioncopy">
              <span className="eyebrow">{en ? "MODULES & MCP" : "МОДУЛИ И MCP"}</span>
              <h2>{en ? "Connect what you need" : "Подключай то, что нужно"}</h2>
              <p className="lead">
                {en
                  ? "Modules connect other services to xReels. MCP lets your own AI assistant work with xReels using permissions you choose."
                  : "Через модули xReels работает с другими сервисами. А через MCP ты можешь дать своему ИИ-ассистенту доступ к выбранным разделам xReels."}
              </p>
            </div>
            <Modules />
            <a className="localcta" href="/products/connections">
              {en ? "Explore integrations" : "Смотреть интеграции"} <ArrowRight size={20} />
            </a>
          </section>
          <section className="case" data-landing-slide="case">
            <div className="metric">
              {en ? "1.3M" : "1,3 млн"}{" "}
              <span>{en ? "views in 10 days" : "просмотров за 10 дней"}</span>
            </div>
            <div>
              <div className="eyebrow">{en ? "OUR CASE STUDY" : "КЕЙС КОМАНДЫ"}</div>
              <p>
                {en
                  ? "We turned existing clips into a series of Reels. A new account reached 1.3 million views in ten days without ads."
                  : "Мы сделали серию Reels из уже снятых видео. За 10 дней новый аккаунт набрал 1,3 млн просмотров без рекламы."}
              </p>
              <small>
                {en
                  ? "One account’s results, not a forecast."
                  : "Результат одного аккаунта, а не прогноз для твоего."}
              </small>
              <a href="/showcase" className="localcta">
                {en ? "See examples and results" : "Смотреть примеры и статистику"}{" "}
                <ArrowRight size={20} />
              </a>
            </div>
          </section>
          <Guides />
          <section className="block split faq" data-landing-slide="questions">
            <h2>{en ? "Frequently asked questions" : "Частые вопросы"}</h2>
            <div>
              {faq.map(([q, a]) => (
                <details key={q}>
                  <summary>
                    {q}
                    <span aria-hidden="true">+</span>
                  </summary>
                  <p>{a}</p>
                  {(q === "Где посмотреть стоимость генерации?" ||
                    q === "Where can I check the cost of generation?") && (
                    <a className="localcta faq-pricing" href="/credits-pricing">
                      {en ? "Open pricing" : "Открыть цены"}
                      <ArrowRight size={19} />
                    </a>
                  )}
                </details>
              ))}
            </div>
          </section>
          <section id="buy" className="close" data-landing-slide="start">
            <h2>
              {en
                ? "Your first Reel is already on your phone"
                : "Первый ролик уже в твоём телефоне"}
            </h2>
            <p className="lead" id="order-form">
              {c.freeNote} {c.freeAfter.charAt(0).toUpperCase() + c.freeAfter.slice(1)}.{" "}
              <a className="inline-pricing" href="/credits-pricing">
                {en ? "All subscriptions and prices" : "Все подписки и цены"}
              </a>
            </p>
            <Link id="form-payment-button" className="cta" to="/register">
              {c.grabMagic}
              <ArrowRight size={22} />
            </Link>
            <small className="consent">
              {c.freeConsent[0]}
              <Link to="/oferta">{c.freeConsent[1]}</Link>
              {c.freeConsent[2]}
              <Link to="/privacy">{c.freeConsent[3]}</Link>
              {c.freeConsent[4]}
            </small>
          </section>
        </main>
      </Site>
      <StickyPaymentButton />
    </>
  );
}
