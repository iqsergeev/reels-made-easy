/**
 * Заглушка OKI без подписки (как в Virale): без подписки OKI не обращается к ИИ, а в чате отвечает карточкой
 * «это на подписке» с кнопками. Решение принимает сервер ДО любого вызова модели (oki-gate.server.ts),
 * клиент только рисует карточку. Выключается флагом OKI_PAYWALL_ENABLED.
 * В xReels нет «тарифов» - только одна подписка.
 */

/** Главный выключатель. false - OKI отвечает всем, как раньше. */
export const OKI_PAYWALL_ENABLED = true;

/** subscription - нет активной подписки; not_configured - на сервере не настроен ключ ИИ. */
export type OkiBlock = "subscription" | "not_configured";

export const OKI_BLOCK_TEXT: Record<OkiBlock, { ru: string; en: string }> = {
  subscription: {
    ru: "Я бы с радостью, но это доступно на подписке. Подключи подписку - и я сразу возьмусь.",
    en: "I'd love to, but this is part of the subscription. Get the subscription and I'll jump right in.",
  },
  not_configured: {
    ru: "Настройка OKI не завершена. Как только её закончат, я отвечу.",
    en: "OKI setup is not finished yet. As soon as it is, I'll answer.",
  },
};

/** Тексты карточки совпадают с тем, что сервер кладёт в историю: после перезагрузки карточка снова с кнопками. */
export function okiBlockFromText(text: string): OkiBlock | null {
  for (const kind of ["subscription", "not_configured"] as const) {
    const t = OKI_BLOCK_TEXT[kind];
    if (text === t.ru || text === t.en) return kind;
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
}): OkiBlock | null {
  if (!p.enabled) return null;
  if (!p.configured) return "not_configured";
  if (p.admin) return null;
  if (!p.paid) return "subscription";
  return null;
}
