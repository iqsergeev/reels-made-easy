import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Clapperboard, Menu, Mic2, Send } from "lucide-react";
import { Wordmark } from "@/components/Wordmark";
import { AppUpdateNotice } from "@/components/AppUpdateNotice";
import { ProductionKindLineArt } from "@/components/cabinet/ProductionKindLineArt";
import { persistLang, useLang, type Lang } from "@/lib/i18n";
import { CONTENT } from "@/lib/landing-content";
import { SELLER, SELLER_LINE } from "@/lib/legal";
import { ThemeToggle, TELEGRAM_CHANNEL_URL } from "../PageControls";
import { formatIds, siteCopy, type FormatId } from "./copy";
import "./site.css";

export function Site({
  children,
  localeLink,
  footerDisclaimer,
}: {
  children: ReactNode;
  /** Articles and FAQ live at language-specific URLs, so their language control is a real link. */
  localeLink?: { lang: Lang; href: string; title: string };
  footerDisclaimer?: string | null;
}) {
  const { lang: preferredLang, setLang } = useLang();
  const lang = localeLink?.lang ?? preferredLang;
  const en = lang === "en";
  const otherLang = en ? "ru" : "en";
  const localeMark = (
    <>
      {en ? "EN" : "RU"} <span>/</span> <span>{en ? "RU" : "EN"}</span>
    </>
  );
  const c = CONTENT[lang];
  const disclaimer = footerDisclaimer === undefined ? c.disclaimer : footerDisclaimer;
  const { system } = siteCopy[lang];
  const mobile = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const el = mobile.current;
    if (!el) return;
    const dismiss = (event: Event) => {
      if (el.open && !el.contains(event.target as Node)) el.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (el.open && event.key === "Escape") {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const pricingLink = (
    <a
      href="/credits-pricing"
      onClick={
        localeLink
          ? (event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                persistLang(lang);
              }
            }
          : undefined
      }
    >
      {en ? "Pricing" : "Цены"}
    </a>
  );
  const nav = (
    <>
      <a href="/products/oki">OKI</a>
      <a href="/#formats">{en ? "Formats" : "Форматы"}</a>
      <a href="/products/plan">{system.plan.label}</a>
      <a href="/products/connections">{system.connections.label}</a>
      <a href="/products/articles">{system.articles.label}</a>
      {pricingLink}
    </>
  );
  return (
    <div className="xr-site min-h-svh">
      <header>
        <div className="wrap bar">
          <Link to="/" className="brand">
            <Wordmark />
          </Link>
          <nav aria-label={en ? "Main" : "Главное меню"}>{nav}</nav>
          <aside>
            <ThemeToggle lang={lang} />
            {localeLink ? (
              <a
                className="lang"
                id="language"
                href={localeLink.href}
                hrefLang={otherLang}
                aria-label={localeLink.title}
                title={localeLink.title}
                onClick={(event) => {
                  if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                    persistLang(otherLang);
                  }
                }}
              >
                {localeMark}
              </a>
            ) : (
              <button
                className="lang"
                id="language"
                type="button"
                aria-label={en ? "Переключить на русский" : "Switch to English"}
                onClick={() => setLang(otherLang)}
              >
                {localeMark}
              </button>
            )}
            <Link className="login" to="/login">
              {c.signIn}
            </Link>
            <details className="navmobile" ref={mobile}>
              <summary aria-label={en ? "Menu" : "Меню"}>
                <Menu size={22} />
              </summary>
              <div
                onClick={(e) => {
                  if ((e.target as Element).closest("a") && mobile.current)
                    mobile.current.open = false;
                }}
              >
                <Link to="/">{en ? "Home" : "Главная"}</Link>
                {nav}
              </div>
            </details>
          </aside>
        </div>
        <AppUpdateNotice />
      </header>
      {children}
      <footer>
        <div className="wrap">
          <Link to="/" className="brand">
            <Wordmark />
          </Link>
          {pricingLink}
          <a href={en ? "/en/guides" : "/guides"}>{en ? "Guides" : "Статьи"}</a>
          <a href={en ? "/en/faq" : "/faq"}>{en ? "FAQ" : "Вопросы и ответы"}</a>
          <a href={en ? "/en/about" : "/about"}>{en ? "About" : "О сервисе"}</a>
          <a href={en ? "/en/ai" : "/ai"}>{en ? "For AI agents" : "Для ИИ-агентов"}</a>
          <a href={TELEGRAM_CHANNEL_URL} target="_blank" rel="noopener noreferrer">
            {c.telegramChannel}
          </a>
          <Link to="/oferta">{en ? "Terms" : "Оферта"}</Link>
          <Link to="/privacy">{en ? "Privacy policy" : "Политика конфиденциальности"}</Link>
        </div>
        <div className="wrap legal">
          {disclaimer && <small>{disclaimer}</small>}
          <small>
            {c.sellerLabel}: {SELLER_LINE} · <a href={"mailto:" + SELLER.email}>{SELLER.email}</a>
          </small>
        </div>
      </footer>
    </div>
  );
}

export function Formats({ except }: { except?: FormatId }) {
  const { lang } = useLang();
  const { formats } = siteCopy[lang];
  return (
    <section className="block" id="formats" tabIndex={-1} data-landing-slide="formats">
      <h2>
        {except
          ? lang === "en"
            ? "More formats"
            : "Другие форматы"
          : lang === "en"
            ? "What would you like to make?"
            : "Что хочешь создать?"}
      </h2>
      <div className="tiles six">
        {formatIds
          .filter((id) => id !== except)
          .map((id) => (
            <a className="tile studio-tile" key={id} href={"/products/" + id}>
              <div>
                {formats[id].label}
                <ArrowUpRight size={20} />
              </div>
              <ProductionKindLineArt kind={id} className={"art " + id} />
              <small>{formats[id].teaser}</small>
            </a>
          ))}
      </div>
    </section>
  );
}

export function Steps({
  steps,
  lastExtra,
}: {
  steps: readonly (readonly [string, string])[];
  lastExtra?: ReactNode;
}) {
  return (
    <div className="steps">
      {steps.map(([title, body], i) => (
        <div key={title} className="step">
          <div className="number">{String(i + 1).padStart(2, "0")}</div>
          <b>{title}</b>
          <small>{body}</small>
          {i === steps.length - 1 ? lastExtra : null}
        </div>
      ))}
    </div>
  );
}

export function How() {
  const { lang } = useLang();
  const en = lang === "en";
  return (
    <section className="block" id="how" data-landing-slide="workflow">
      <h2>{en ? "From an idea to a finished post" : "От идеи до готовой публикации"}</h2>
      <div className="steps-copy">
        <p className="lead">
          {en
            ? "Start with a clip, a topic or a single line. You can make your first Reel without connecting social accounts."
            : "Начни с видео, темы или одной фразы. Первый ролик можно собрать без подключения соцсетей."}
        </p>
        <a className="localcta" href="/products/oki">
          {en ? "Meet OKI" : "Как помогает OKI"}
          <ArrowRight size={19} />
        </a>
      </div>
      <Steps steps={siteCopy[lang].steps} />
    </section>
  );
}

export function Guides({ full = false }: { full?: boolean }) {
  const { lang } = useLang(),
    en = lang === "en";
  const { guides } = siteCopy[lang];
  return (
    <section className="block" id={full ? "read" : "guides"} data-landing-slide="articles">
      <div className="sectionhead">
        <h2>{en ? "Before your first Reel" : "Что почитать перед первым роликом"}</h2>
        <a href={full ? (en ? "/en/guides" : "/guides") : "/products/articles"}>
          {en ? "All guides" : "Все статьи"}
          <ArrowRight size={19} />
        </a>
      </div>
      <div className="guides">
        {guides.slice(0, full ? guides.length : 3).map(([label, href], i) => (
          <a key={href} href={href}>
            <div>
              <span>0{i + 1}</span>
              <b>{label}</b>
            </div>
            <ArrowUpRight size={20} />
          </a>
        ))}
      </div>
    </section>
  );
}

const moduleIcons = [Send, Clapperboard, Mic2];
export function Modules({
  details = false,
  named = false,
}: {
  details?: boolean;
  named?: boolean;
}) {
  const { lang } = useLang();
  const { modules } = siteCopy[lang];
  return (
    <div className="conncards">
      {modules.map(([name, role, description], i) => {
        const Icon = moduleIcons[i] ?? Send;
        return (
          <div key={name} className="conncard">
            <div className="connhead">
              <span className="connicon">
                <Icon size={21} />
              </span>
              <div>
                <b>{named ? name : role}</b>
                {named && <small>{role}</small>}
              </div>
            </div>
            {details && <p>{description}</p>}
          </div>
        );
      })}
    </div>
  );
}
