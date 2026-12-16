import { getPayMethod } from "./lava-methods";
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
    free: "Хочешь сначала попробовать? Опиши продукт и аудиторию: три черновых хука доступны без подписки.",
    active: "Подписка уже активна. Её условия можно посмотреть в своём аккаунте.",
    unavailable:
      "Сейчас не могу подтвердить условия. Актуальная информация есть в разделе «Подписка».",
    legacy:
      "Если регулярно собираешь Reels из своих видео и хочешь публиковать по расписанию, посмотри условия текущей подписки.",
    current: "Подписка xReels",
    backings: "Подложки",
    backingsDetails: "Для роликов на основе твоих видео.",
    full: "Полный доступ",
    fullDetails: "Для работы с ИИ-инструментами.",
    perMonth: "в месяц",
    credits: (n: number) => `${n.toLocaleString("ru-RU")} кредитов в месяц.`,
  },
  en: {
    free: "Want to try it first? Describe your product and audience: three draft hooks are available without a subscription.",
    active: "Your subscription is already active. You can review its terms in your account.",
    unavailable: "I can’t confirm the terms right now. Check Subscription for current details.",
    legacy:
      "If you regularly make Reels from your own videos and want to schedule posts, review the current subscription.",
    current: "xReels subscription",
    backings: "Backing clips",
    backingsDetails: "For Reels made from your own clips.",
    full: "Full access",
    fullDetails: "For using AI tools.",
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
    // Same localized prices as the existing subscription page, not the staging packages.
    const method = lang === "en" ? "card_foreign" : "card_ru";
    return {
      intro: t.free,
      offers: [
        {
          id: "current_subscription",
          label: t.current,
          price: `${getPayMethod(method).price} ${t.perMonth}`,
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
