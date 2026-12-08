import type { Screen } from "./cabinet-content";

/**
 * Показывать в кабинете CTA подписки (плашка «Оформить подписку», карточка оплаты, тизер цены).
 *
 * Раньше выбора хуков (шаг 3) не показываем: сначала человек загружает своё видео.
 * В текущей сессии достаточно экрана «hooks»; после перезагрузки — уже существующая
 * партия или подложка в базе. Лендинг и /pricing правило не трогает.
 * Активную подписку вызывающие места по-прежнему скрывают сами.
 * Во вкладке «Настройки профиля» тарифы видны всегда: туда человек приходит сам, плашка там не нужна.
 */
export function canShowSubscribeCta(args: { screen: Screen; hasBatch: boolean }): boolean {
  if (args.hasBatch) return true;
  switch (args.screen) {
    case "hooks":
    case "queued":
    case "magic":
    case "done":
      return true;
    default:
      return false;
  }
}

/** Есть ли у человека уже загруженная партия или подложка — чтобы правило пережило перезагрузку. */
export function hasUploadedBatch(args: {
  batch?: unknown;
  latest?: unknown;
  activeBatches?: unknown[];
}): boolean {
  return Boolean(
    args.batch || args.latest || (args.activeBatches && args.activeBatches.length > 0),
  );
}

/**
 * Экраны без липкой плашки «Оформить подписку»: «Чат», «Профиль», «Аккаунт» и «Подписка».
 * В «Чате» плашка закрывала поле ввода - подписка там кнопкой в самих итогах.
 * (на «Подписке» своя карточка оплаты - плашка её только перекрывает).
 */
export const SUBSCRIBE_BAR_HIDDEN_ON: readonly Screen[] = ["chat", "settings", "subscription", "socials", "zernio"];

export function subscribeBarAllowedOn(screen: Screen): boolean {
  return !SUBSCRIBE_BAR_HIDDEN_ON.includes(screen);
}
