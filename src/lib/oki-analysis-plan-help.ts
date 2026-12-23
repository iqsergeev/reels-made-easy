import { INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE, LAUNCH_SUBSCRIPTION_RUB } from "./production-launch";
import type { ChatAnalysisLang } from "./chat-account-analysis";

type PublishedOffer = {
  id: "backings" | "full";
  availability: "published" | "staging" | "disabled";
  monthlyPrice: Partial<Record<ChatAnalysisLang, string>>;
  monthlyCredits?: number;
};

/** A future server catalog must explicitly enable the mode and each offer. Staging data stays hidden. */
export type OkiAnalysisPlanCatalog =
  | { mode: "current_subscription" }
  | { mode: "unavailable" }
  | { mode: "two_packages"; offers: readonly PublishedOffer[] };

const CURRENT_CATALOG = { mode: "current_subscription" } as const;

const copy = {
  ru: {
    free: "Бесплатно можно собрать 5 подложек из своих видео с хуками и пройти 5 сценариев Яппинга.",
    active: "Подписка уже активна. Её условия можно посмотреть в своём аккаунте.",
    unavailable:
      "Сейчас не могу подтвердить условия. Актуальная информация есть в разделе «Подписка».",
    legacy:
      "«Базовый»: автоподложки, полный автопилот и безлимитный Яппинг. «Полный доступ»: нейросети, 10 автосозданий в день и авторазмещение.",
    current: "Базовый",
    backings: "Базовый",
    backingsDetails: "Автоподложки и безлимитный Яппинг.",
    full: "Полный доступ",
    fullDetails: "Нейросети, 10 автосозданий в день и авторазмещение.",
    perMonth: "в месяц",
    credits: (n: number) => `${n.toLocaleString("ru-RU")} кредитов в месяц.`,
  },
  en: {
    free: "Free: 5 backing clips from your own videos with hooks and 5 Yapping scenarios.",
    active: "Your subscription is already active. You can review its terms in your account.",
    unavailable: "I can’t confirm the terms right now. Check Subscription for current details.",
    legacy:
      "Basic: auto backings and unlimited Yapping. Full access: neural tools, autopilot and auto placement.",
    current: "Basic",
    backings: "Basic",
    backingsDetails: "Auto backings and unlimited Yapping.",
    full: "Full access",
    fullDetails: "Neural tools, autopilot and auto placement.",
    perMonth: "per month",
    credits: (n: number) => `${n.toLocaleString("en-US")} credits per month.`,
  },
} as const;

export function okiAnalysisPlanHelp(
  lang: ChatAnalysisLang,
  active: boolean,
  catalog: OkiAnalysisPlanCatalog = CURRENT_CATALOG,
): { intro: string; offers: { id: string; label: string; price?: string; details: string }[] } {
  const t = copy[lang];
  if (active) return { intro: t.active, offers: [] };
  if (catalog.mode === "current_subscription") {
    return {
      intro: t.free,
      offers: [
        {
          id: "current_subscription",
          label: t.current,
          price: lang === "en"
            ? INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE
            : `${LAUNCH_SUBSCRIPTION_RUB.backings} ${t.perMonth}`,
          details: t.legacy,
        },
      ],
    };
  }
  if (catalog.mode === "two_packages") {
    const offers = (["backings", "full"] as const).flatMap((id) => {
      const offer = catalog.offers.find(
        (item) => item.id === id && item.availability === "published",
      );
      if (!offer) return [];
      const price = offer.monthlyPrice[lang]?.trim();
      const credits = offer.monthlyCredits;
      const details =
        id === "backings"
          ? t.backingsDetails
          : t.fullDetails +
            (typeof credits === "number" && Number.isSafeInteger(credits) && credits > 0
              ? ` ${t.credits(credits)}`
              : "");
      return [{ id, label: t[id], ...(price ? { price: `${price} ${t.perMonth}` } : {}), details }];
    });
    if (offers.length > 0) return { intro: t.free, offers };
  }
  return { intro: t.unavailable, offers: [] };
}
