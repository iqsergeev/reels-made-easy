/**
 * Единый источник правды для публичного прайса моделей xReels в кредитах на текущий день.
 * Читает модели из content-models.ts и актуальный расчёт из generation-pricing.ts,
 * не раскрывая внутренних названий провайдеров и закупочных цен.
 */
import { RUB_PER_CREDIT } from "./ai-pricing";
import { VIDEO_TEMPLATE_RENDER_CREDITS } from "./video-templates/catalog";
import {
  AVATAR_FALLBACK_SECONDS,
  CONTENT_MODELS,
  billsInputVideo,
  defaultSettings,
  estimateCost,
  videoQualities,
  type ContentModel,
} from "./content-models";
import {
  calculateClientCredits,
  calculateTotalClientCredits,
  generationUsdRubRate,
  resolveBestOffer,
} from "./providers/generation-pricing";
import { PROVIDER_PRICES_CHECKED_AT } from "./providers/provider-routes";
import type { ProviderId } from "./providers/types";

export type PublicPricingCategoryId = "video" | "image" | "avatar" | "assistant";
export type PublicPricingUnit = "image" | "second" | "speech_second" | "reply";

export type PublicPricingItem = {
  modelId: string;
  name: string;
  category: PublicPricingCategoryId;
  variant: string;
  unit: PublicPricingUnit;
  creditsPerUnit: number;
  exampleDurationSec?: number;
  exampleCredits?: number;
  billsInputVideo?: boolean;
  note?: { ru: string; en: string };
};

export type PublicPricingCategory = {
  id: PublicPricingCategoryId;
  title: { ru: string; en: string };
  subtitle: { ru: string; en: string };
  items: PublicPricingItem[];
};

export type PublicCreditsPricingPayload = {
  asOfDateMsk: string;
  asOfLabel: { ru: string; en: string };
  pricesCheckedAt: string;
  currency: "credits";
  rubPerCredit: number;
  categories: PublicPricingCategory[];
};

const RU_MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
] as const;

const EN_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** Возвращает текущую дату по Москве (YYYY-MM-DD) и человекочитаемые подписи на RU/EN. */
export function formatMskPricingDate(now: Date = new Date()): {
  iso: string;
  ru: string;
  en: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? "2026");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "1");
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "1");
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return {
    iso: `${year}-${mm}-${dd}`,
    ru: `${day} ${RU_MONTHS[month - 1] ?? ""} ${year}`,
    en: `${EN_MONTHS[month - 1] ?? ""} ${day}, ${year}`,
  };
}

function buildModelItems(
  model: ContentModel,
  activeProviders: readonly ProviderId[],
  fxRate: number,
): PublicPricingItem[] {
  const providers: readonly ProviderId[] = activeProviders.length > 0 ? activeProviders : ["kie"];

  if (model.group === "image") {
    const sizes = model.sizes ?? ["1K"];
    return sizes.map((size) => {
      const offer = resolveBestOffer(model.id, { variant: size }, providers);
      const creditsPerUnit = offer
        ? calculateClientCredits(offer, undefined, fxRate)
        : estimateCost(model, { ...defaultSettings(model), size, count: 1 });
      return {
        modelId: model.id,
        name: model.name,
        category: "image",
        variant: size,
        unit: "image",
        creditsPerUnit,
      };
    });
  }

  if (model.group === "avatar") {
    const variant = "720p";
    const offer = resolveBestOffer(model.id, { variant }, providers);
    const creditsPerUnit = offer
      ? calculateClientCredits(offer, undefined, fxRate)
      : Math.ceil(estimateCost(model, { ...defaultSettings(model), speechSeconds: 1 }));
    const exampleCredits = offer
      ? calculateTotalClientCredits(offer, { speechSeconds: AVATAR_FALLBACK_SECONDS }, undefined, fxRate)
      : estimateCost(model, { ...defaultSettings(model), speechSeconds: AVATAR_FALLBACK_SECONDS });
    return [
      {
        modelId: model.id,
        name: model.name,
        category: "avatar",
        variant,
        unit: "speech_second",
        creditsPerUnit,
        exampleDurationSec: AVATAR_FALLBACK_SECONDS,
        exampleCredits,
        note: {
          ru: "Длительность ролика равна длительности аудиодорожки с речью",
          en: "Video length matches the length of the speech audio track",
        },
      },
    ];
  }

  // Видео
  const qualities = videoQualities(model);
  const exampleDurationSec = model.duration?.def ?? 6;
  const chargesInput = billsInputVideo(model);
  return qualities.map((quality) => {
    const offer = resolveBestOffer(model.id, { variant: quality }, providers);
    const creditsPerUnit = offer
      ? calculateClientCredits(offer, undefined, fxRate)
      : estimateCost(model, { ...defaultSettings(model), videoQuality: quality, duration: 1 });
    const exampleCredits = offer
      ? calculateTotalClientCredits(offer, { duration: exampleDurationSec }, undefined, fxRate)
      : estimateCost(model, {
          ...defaultSettings(model),
          videoQuality: quality,
          duration: exampleDurationSec,
        });
    return {
      modelId: model.id,
      name: model.name,
      category: "video",
      variant: quality,
      unit: "second",
      creditsPerUnit,
      exampleDurationSec,
      exampleCredits,
      ...(chargesInput ? { billsInputVideo: true } : {}),
    };
  });
}

export function buildPublicCreditsPricingCatalog(options?: {
  activeProviders?: readonly ProviderId[];
  fxRate?: number;
  now?: Date;
}): PublicCreditsPricingPayload {
  const activeProviders = options?.activeProviders ?? ["kie"];
  const fxRate = options?.fxRate ?? generationUsdRubRate();
  const dateInfo = formatMskPricingDate(options?.now ?? new Date());

  const videoItems: PublicPricingItem[] = [];
  const imageItems: PublicPricingItem[] = [];
  const avatarItems: PublicPricingItem[] = [];

  for (const model of CONTENT_MODELS) {
    if (model.later) continue;
    const rows = buildModelItems(model, activeProviders, fxRate);
    if (model.group === "video") videoItems.push(...rows);
    else if (model.group === "image") imageItems.push(...rows);
    else if (model.group === "avatar") avatarItems.push(...rows);
  }

  videoItems.push({
    modelId: "video-template-1click",
    name: "Монтаж по видео-шаблону в 1 клик",
    category: "video",
    variant: "9:16 (1080x1920)",
    unit: "second",
    creditsPerUnit: VIDEO_TEMPLATE_RENDER_CREDITS,
    exampleCredits: VIDEO_TEMPLATE_RENDER_CREDITS,
    note: {
      ru: "Фиксированная цена за готовый ролик с титрами, звуком и уникализацией; при ошибке кредиты возвращаются автоматически",
      en: "Flat price per finished reel with captions, audio mix and unique export; automatic credit refund on failure",
    },
  });

  const assistantItems: PublicPricingItem[] = [
    {
      modelId: "oki-chat",
      name: "OKI (чат, хуки, сценарии, яппинг)",
      category: "assistant",
      variant: "Диалог",
      unit: "reply",
      creditsPerUnit: 1,
      note: {
        ru: "От 1 кредита за ответ - точное списание зависит от объёма текста и показывается сразу под ответом",
        en: "From 1 credit per reply - exact charge depends on response size and appears right under each reply",
      },
    },
    {
      modelId: "oki-comment-autoreply",
      name: "OKI - Автоответы на комментарии",
      category: "assistant",
      variant: "Instagram",
      unit: "reply",
      creditsPerUnit: 1,
      note: {
        ru: "1 кредит за отправленный ответ под роликом или постом - при сбое отправки кредит возвращается, при нулевом балансе автоответы встают на паузу",
        en: "1 credit per sent comment reply - refunded automatically on send failure, paused automatically if balance runs out",
      },
    },
    {
      modelId: "oki-consilium",
      name: "OKI - Консилиум",
      category: "assistant",
      variant: "4 нейросети вместе",
      unit: "reply",
      creditsPerUnit: 8,
      note: {
        ru: "Обычно около 8-10 кредитов за ответ, списание по фактическому объёму всех участников и вердикта - точное списание видно под ответом",
        en: "Usually about 8-10 credits per answer, charged by the actual volume of all participants and the verdict - the exact charge is shown under the answer",
      },
    },
    {
      modelId: "oki-grok-4-7",
      name: "Grok 4.7",
      category: "assistant",
      variant: "Отдельно",
      unit: "reply",
      creditsPerUnit: 1,
      note: {
        ru: "От 1 кредита за ответ, списание по фактическому объёму текста - точное списание видно под ответом",
        en: "From 1 credit per answer, charged by actual text volume - the exact charge is shown under the answer",
      },
    },
    {
      modelId: "oki-gpt-6-3-astra",
      name: "GPT-6.3 Astra",
      category: "assistant",
      variant: "Отдельно",
      unit: "reply",
      creditsPerUnit: 1,
      note: {
        ru: "От 1 кредита за ответ, списание по фактическому объёму текста - точное списание видно под ответом",
        en: "From 1 credit per answer, charged by actual text volume - the exact charge is shown under the answer",
      },
    },
    {
      modelId: "oki-claude-opus-5-6",
      name: "Claude Opus 5.6",
      category: "assistant",
      variant: "Отдельно",
      unit: "reply",
      creditsPerUnit: 1,
      note: {
        ru: "От 1 кредита за ответ, списание по фактическому объёму текста - точное списание видно под ответом",
        en: "From 1 credit per answer, charged by actual text volume - the exact charge is shown under the answer",
      },
    },
    {
      modelId: "oki-gemini-3-1-pro",
      name: "Gemini 3.1 Pro",
      category: "assistant",
      variant: "Отдельно",
      unit: "reply",
      creditsPerUnit: 1,
      note: {
        ru: "От 1 кредита за ответ, списание по фактическому объёму текста - точное списание видно под ответом",
        en: "From 1 credit per answer, charged by actual text volume - the exact charge is shown under the answer",
      },
    },
  ];

  return {
    asOfDateMsk: dateInfo.iso,
    asOfLabel: { ru: dateInfo.ru, en: dateInfo.en },
    pricesCheckedAt: PROVIDER_PRICES_CHECKED_AT,
    currency: "credits",
    rubPerCredit: RUB_PER_CREDIT,
    categories: [
      {
        id: "video",
        title: { ru: "Видео", en: "Video" },
        subtitle: {
          ru: "Списание считается по длительности готового ролика в секундах",
          en: "Billed per second of generated video",
        },
        items: videoItems,
      },
      {
        id: "image",
        title: { ru: "Изображения", en: "Images" },
        subtitle: {
          ru: "Списание считается за 1 готовое изображение выбранного разрешения",
          en: "Billed per generated image at the chosen resolution",
        },
        items: imageItems,
      },
      {
        id: "avatar",
        title: { ru: "Аватары и голос", en: "Avatars & voice" },
        subtitle: {
          ru: "Озвученные ролики с говорящим аватаром считаются за секунду речи",
          en: "Talking avatar videos billed per second of speech",
        },
        items: avatarItems,
      },
      {
        id: "assistant",
        title: { ru: "OKI и тексты", en: "OKI & text" },
        subtitle: {
          ru: "Идеи, хуки, сценарии, описания и работа с медиапланом в чате OKI",
          en: "Ideas, hooks, scripts, captions and calendar work inside OKI chat",
        },
        items: assistantItems,
      },
    ],
  };
}
