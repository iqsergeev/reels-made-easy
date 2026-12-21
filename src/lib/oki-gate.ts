/**
 * Заглушка OKI без подписки (как в Virale): без подписки OKI не обращается к ИИ, а в чате отвечает карточкой
 * «это на подписке» с кнопками. Решение принимает сервер ДО любого вызова модели (oki-gate.server.ts),
 * клиент только рисует карточку. Выключается флагом OKI_PAYWALL_ENABLED.
 * В xReels нет «тарифов» - только одна подписка.
 */

/** Главный выключатель. false - OKI отвечает всем, как раньше. */
export const OKI_PAYWALL_ENABLED = true;

/** subscription - нет активной подписки; not_configured - на сервере не настроен ключ ИИ; no_credits - кредитов меньше 1 (1.482). */
export type OkiBlock = "subscription" | "not_configured" | "no_credits";
/** Что решает проверка доступа до модели (подписка и ключ); кредиты проверяет oki-billing.server.ts. */
export type OkiAccessBlock = Exclude<OkiBlock, "no_credits">;

export const OKI_BLOCK_TEXT: Record<OkiBlock, { ru: string; en: string }> = {
  subscription: {
    ru: "Чтобы OKI отвечал, оформи подписку. Чат и голос OKI работают по подписке - оформи её, и я сразу отвечу.",
    en: "To get OKI answers, get a subscription. OKI chat and voice work with a subscription - get one and I'll answer right away.",
  },
  not_configured: {
    ru: "Настройка OKI не завершена. Как только её закончат, я отвечу.",
    en: "OKI setup is not finished yet. As soon as it is, I'll answer.",
  },
  no_credits: {
    ru: "Кредиты на этот месяц закончились.",
    en: "Your credits for this month are used up.",
  },
};

/** Прежние тексты заглушки: уже лежат в истории чатов, карточка с кнопками должна узнаваться и по ним. */
const OKI_BLOCK_LEGACY_TEXT = [
  "Я бы с радостью, но это доступно на подписке. Подключи подписку - и я сразу возьмусь.",
  "I'd love to, but this is part of the subscription. Get the subscription and I'll jump right in.",
];

const OKI_BLOCK_LEGACY_NO_CREDITS_TEXT = [
  "Кредиты закончились - я снова отвечу, когда придёт новый пакет кредитов. Подписка и остаток - в разделе «Подписка».",
  "You're out of credits - I'll answer again when a new credit pack arrives. Your subscription and balance are in «Subscription».",
];

/** Тексты карточки совпадают с тем, что сервер кладёт в историю: после перезагрузки карточка снова с кнопками. */
export function okiBlockFromText(text: string): OkiBlock | null {
  for (const kind of ["subscription", "not_configured", "no_credits"] as const) {
    const t = OKI_BLOCK_TEXT[kind];
    if (text === t.ru || text === t.en) return kind;
    if (kind === "subscription" && OKI_BLOCK_LEGACY_TEXT.includes(text)) return kind;
    if (kind === "no_credits" && OKI_BLOCK_LEGACY_NO_CREDITS_TEXT.includes(text)) return kind;
  }
  return null;
}

export function okiBlockText(kind: OkiBlock, lang: "ru" | "en" = "ru"): string {
  return OKI_BLOCK_TEXT[kind][lang];
}

/** Чистое решение: что мешает OKI ответить. null - можно звать модель. */
export function decideOkiBlock(p: {
  enabled: boolean;
  paid: boolean;
  admin: boolean;
  configured: boolean;
  voice?: boolean;
}): OkiAccessBlock | null {
  if (!p.enabled) return null;
  if (!p.configured) return "not_configured";
  if (p.admin) return null;
  // Голос без подписки закрыт. Текст на бесплатной версии открыт.
  if (!p.paid && p.voice) return "subscription";
  return null;
}
