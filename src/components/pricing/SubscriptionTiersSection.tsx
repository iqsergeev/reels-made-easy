import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { DEMO_VIDEOS, FREE_EXPRESS_QUESTIONS, FREE_YAPPING_SCENARIOS } from "@/lib/demo-limit";
import { OVERLAY_AUTOGEN_PER_DAY, OVERLAY_DEMO_UPLOAD_LIMIT } from "@/lib/plan-limit";
import { PLAN_MONTHLY_CREDITS } from "@/lib/credits";
import { FULL_MONTHLY_CREDITS, LAUNCH_SUBSCRIPTION_RUB } from "@/lib/production-launch";
import { FREE_ACCOUNTS_PER_PLATFORM } from "@/lib/social-accounts";

type Lang = "ru" | "en";

export type SubscriptionTierId = "free" | "basic" | "full";

export type SubscriptionTierCard = {
  id: SubscriptionTierId;
  name: Record<Lang, string>;
  price: Record<Lang, string>;
  period: Record<Lang, string>;
  tagline: Record<Lang, string>;
  includesTitle: Record<Lang, string>;
  includes: Record<Lang, string[]>;
  locked?: Record<Lang, string[]>;
  cta: Record<Lang, string>;
  ctaTo: "/register";
  highlighted?: boolean;
};

const fmt = (n: number, lang: Lang) => n.toLocaleString(lang === "en" ? "en-US" : "ru-RU");

/**
 * Состав трёх уровней подписки для публичной страницы /credits-pricing.
 * Все числа берутся из тех же констант, по которым сервер проверяет лимиты:
 * demo-limit.ts, plan-limit.ts, credits.ts, production-launch.ts, social-accounts.ts.
 */
export function subscriptionTierCards(): SubscriptionTierCard[] {
  const freeCredits = PLAN_MONTHLY_CREDITS.free;
  return [
    {
      id: "free",
      name: { ru: "Бесплатная версия", en: "Free version" },
      price: { ru: "0 ₽", en: "0 ₽" },
      period: { ru: "без оплаты", en: "no payment" },
      tagline: {
        ru: "Попробуй xReels и собери первые ролики без карты",
        en: "Try xReels and make your first videos without a card",
      },
      includesTitle: { ru: "Что входит", en: "What is included" },
      includes: {
        ru: [
          `До ${DEMO_VIDEOS} роликов с подложкой из своих видео, на каждую подложку - один заголовок или один сценарный ролик`,
          `До ${OVERLAY_DEMO_UPLOAD_LIMIT} загруженных подложек в библиотеке`,
          `До ${FREE_YAPPING_SCENARIOS} сценариев Яппинга с телесуфлёром`,
          `Экспресс-распаковка и быстрая база знаний о тебе - до ${FREE_EXPRESS_QUESTIONS} вопросов`,
          "Текстовый чат с помощником OKI: идеи, сценарии и правки текстов",
          `${fmt(freeCredits, "ru")} кредитов в месяц на генерации и ответы OKI`,
          `По ${FREE_ACCOUNTS_PER_PLATFORM} подключённому аккаунту Instagram и TikTok`,
        ],
        en: [
          `Up to ${DEMO_VIDEOS} backing videos from your own footage, one headline or one scenario reel per backing`,
          `Up to ${OVERLAY_DEMO_UPLOAD_LIMIT} uploaded backings in the library`,
          `Up to ${FREE_YAPPING_SCENARIOS} Yapping scenarios with a teleprompter`,
          `Express unpacking and a quick knowledge base about you - up to ${FREE_EXPRESS_QUESTIONS} questions`,
          "Text chat with the OKI assistant: ideas, scripts and copy edits",
          `${fmt(freeCredits, "en")} credits per month for generations and OKI replies`,
          `${FREE_ACCOUNTS_PER_PLATFORM} connected Instagram account and ${FREE_ACCOUNTS_PER_PLATFORM} TikTok account`,
        ],
      },
      locked: {
        ru: [
          "Автосоздание роликов и автопилот публикации",
          "Публикация в соцсети",
          "Разбор аккаунта",
          "Консилиум в чате OKI и голосовые сообщения OKI",
          "Картинки, карусели, видео с нейросетями и экспертные ролики",
        ],
        en: [
          "Automatic video creation and publishing autopilot",
          "Publishing to social networks",
          "Account analysis",
          "Consilium in the OKI chat and OKI voice messages",
          "Images, carousels, AI videos and expert videos",
        ],
      },
      cta: { ru: "Начать бесплатно", en: "Start for free" },
      ctaTo: "/register",
    },
    {
      id: "basic",
      name: { ru: "«Базовый»", en: "Basic" },
      price: {
        ru: `${LAUNCH_SUBSCRIPTION_RUB.backings}/мес`,
        en: `${LAUNCH_SUBSCRIPTION_RUB.backings}/mo`,
      },
      period: { ru: "подписка на месяц", en: "monthly subscription" },
      tagline: {
        ru: "Регулярные ролики с твоим лицом и голосом без долгого монтажа",
        en: "Regular videos with your face and voice, without long editing",
      },
      includesTitle: { ru: "Что входит", en: "What is included" },
      includes: {
        ru: [
          "Ролики с подложкой без лимита в 5 штук, хранение подложек без лимита",
          `Автосоздание роликов с подложкой - до ${OVERLAY_AUTOGEN_PER_DAY.basic} в день`,
          "Полный автопилот: OKI сам собирает ролики и ставит их в «Медиаплан» для автовыкладки в соцсети",
          "Публикация роликов сразу или по расписанию в «Медиаплане»",
          "Яппинг с телесуфлёром без лимита сценариев",
          "Разбор аккаунта и персональная база знаний о тебе: темы и сценарии под твою аудиторию",
          "Консилиум в чате OKI, включён по умолчанию",
          "Голосовые сообщения помощнику OKI",
          "Подключение нескольких аккаунтов соцсетей",
          `${fmt(freeCredits, "ru")} кредитов в месяц`,
        ],
        en: [
          "Backing videos without the 5-video limit, backing storage without a limit",
          `Automatic backing video creation - up to ${OVERLAY_AUTOGEN_PER_DAY.basic} per day`,
          "Full autopilot: OKI builds videos and puts them into the Media Plan for auto-posting to social networks",
          "Publish videos right away or on schedule in the Media Plan",
          "Yapping with a teleprompter, no scenario limit",
          "Account analysis and a personal knowledge base about you: topics and scripts for your audience",
          "Consilium in the OKI chat, on by default",
          "Voice messages to the OKI assistant",
          "Connect several social network accounts",
          `${fmt(freeCredits, "en")} credits per month`,
        ],
      },
      cta: { ru: "Выбрать «Базовый»", en: "Choose Basic" },
      ctaTo: "/register",
      highlighted: true,
    },
    {
      id: "full",
      name: { ru: "«Полный доступ»", en: "Full access" },
      price: {
        ru: `${LAUNCH_SUBSCRIPTION_RUB.full}/мес`,
        en: `${LAUNCH_SUBSCRIPTION_RUB.full}/mo`,
      },
      period: { ru: "подписка на месяц", en: "monthly subscription" },
      tagline: {
        ru: "Всё из «Базового» плюс генерации нейросетями под ключ",
        en: "Everything in Basic plus AI generations done for you",
      },
      includesTitle: { ru: "Всё из «Базового», а ещё", en: "Everything in Basic, plus" },
      includes: {
        ru: [
          `Автосоздание роликов с подложкой - до ${OVERLAY_AUTOGEN_PER_DAY.full} в день (на «Базовом» - ${OVERLAY_AUTOGEN_PER_DAY.basic})`,
          `${fmt(FULL_MONTHLY_CREDITS, "ru")} кредитов каждый месяц`,
          "Видео с нейросетями: ролики с нуля по шаблонам или своему описанию",
          "Видео по сценарию с цифровым аватаром",
          "Экспертные ролики с монтажом из твоих видео и озвучкой",
          "Картинки и карусели по готовым шаблонам",
        ],
        en: [
          `Automatic backing video creation - up to ${OVERLAY_AUTOGEN_PER_DAY.full} per day (${OVERLAY_AUTOGEN_PER_DAY.basic} on Basic)`,
          `${fmt(FULL_MONTHLY_CREDITS, "en")} credits every month`,
          "AI videos: create from scratch with templates or your own description",
          "Script videos with a digital avatar",
          "Expert videos edited from your footage with voiceover",
          "Images and carousels from ready templates",
        ],
      },
      cta: { ru: "Выбрать «Полный доступ»", en: "Choose Full access" },
      ctaTo: "/register",
    },
  ];
}

export function SubscriptionTiersSection({ lang }: { lang: Lang }) {
  const en = lang === "en";
  const cards = subscriptionTierCards();
  return (
    <section
      data-testid="subscription-tiers"
      aria-labelledby="subscription-tiers-title"
      style={{ marginBottom: 40, minWidth: 0 }}
    >
      <style>{`
        .xr-tiers-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
        @media (max-width: 860px) { .xr-tiers-grid { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
      <h2
        id="subscription-tiers-title"
        style={{ fontSize: 26, fontWeight: 650, letterSpacing: "-0.03em", marginBottom: 8 }}
      >
        {en
          ? "xReels subscriptions: Free, 1 690 ₽ and 4 990 ₽"
          : "Подписки xReels: Бесплатно, 1 690 ₽ и 4 990 ₽"}
      </h2>
      <p style={{ fontSize: 15, color: "var(--xr-sub)", lineHeight: 1.6, marginBottom: 20 }}>
        {en
          ? "Three levels of access. Below you can see what each one includes, and further down - the credit cost of every generation."
          : "Три уровня доступа. Ниже видно, что входит в каждый, а дальше на странице - стоимость каждой генерации в кредитах."}
      </p>

      <div className="xr-tiers-grid">
        {cards.map((card) => (
          <article
            key={card.id}
            data-testid={`subscription-tier-${card.id}`}
            style={{
              display: "flex",
              flexDirection: "column",
              minWidth: 0,
              padding: "22px 20px",
              borderRadius: 20,
              border: card.highlighted ? "1px solid #f5f5f5" : "1px solid var(--xr-line)",
              background: "var(--xr-card)",
            }}
          >
            <h3 style={{ fontSize: 18, fontWeight: 650 }}>{card.name[lang]}</h3>
            <p style={{ marginTop: 10, fontSize: 28, fontWeight: 700, letterSpacing: "-0.03em" }}>
              {card.price[lang]}
            </p>
            <p style={{ marginTop: 2, fontSize: 13, color: "var(--xr-sub)" }}>
              {card.period[lang]}
            </p>
            <p style={{ marginTop: 12, fontSize: 14, lineHeight: 1.55, color: "var(--xr-sub)" }}>
              {card.tagline[lang]}
            </p>

            <p style={{ marginTop: 18, fontSize: 13, fontWeight: 600, color: "#f5f5f5" }}>
              {card.includesTitle[lang]}
            </p>
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: "8px 0 0",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              {card.includes[lang].map((item) => (
                <li key={item} style={{ display: "flex", gap: 8, fontSize: 14, lineHeight: 1.5 }}>
                  <Check className="size-4" aria-hidden style={{ flexShrink: 0, marginTop: 3 }} />
                  <span style={{ minWidth: 0 }}>{item}</span>
                </li>
              ))}
            </ul>

            {card.locked && (
              <>
                <p style={{ marginTop: 16, fontSize: 13, fontWeight: 600, color: "var(--xr-sub)" }}>
                  {en ? "Opens with a subscription" : "Открывается по подписке"}
                </p>
                <ul
                  data-testid="subscription-tier-free-locked"
                  style={{
                    listStyle: "none",
                    padding: 0,
                    margin: "8px 0 0",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  {card.locked[lang].map((item) => (
                    <li
                      key={item}
                      style={{ fontSize: 13, lineHeight: 1.5, color: "var(--xr-sub)" }}
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div style={{ marginTop: "auto", paddingTop: 20 }}>
              <Link
                to={card.ctaTo}
                data-testid={`subscription-tier-${card.id}-cta`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minHeight: 44,
                  borderRadius: 999,
                  padding: "10px 18px",
                  fontSize: 14,
                  fontWeight: 600,
                  textDecoration: "none",
                  border: card.highlighted ? "1px solid #f5f5f5" : "1px solid var(--xr-line)",
                  background: card.highlighted ? "#f5f5f5" : "transparent",
                  color: card.highlighted ? "#0a0a0a" : "#f5f5f5",
                }}
              >
                {card.cta[lang]}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
