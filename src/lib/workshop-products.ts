/**
 * Продукты «Цеха» (1.166): при входе - сетка карточек, внутри продукта свои шаги.
 * Сейчас открыт только «Ролик с подложкой» (прежние шаги 1-2-3), остальные - под замком «Скоро».
 * Выбор живёт в localStorage: открыл продукт - в следующий раз «Цех» откроется сразу в нём,
 * нажал «Все продукты» - снова сетка.
 */
export const WORKSHOP_PRODUCTS = ["backing", "expert", "cuts", "trend", "neural"] as const;
export type WorkshopProduct = (typeof WORKSHOP_PRODUCTS)[number];

/** Продукты, которые уже можно открыть. Новый продукт открываем, добавив его сюда. */
export const ACTIVE_WORKSHOP_PRODUCTS: readonly WorkshopProduct[] = ["backing"];

export const WORKSHOP_PRODUCT_KEY = "reels-workshop-product";
/** Значение в хранилище, когда пользователь сам вернулся к сетке продуктов. */
const GRID_VALUE = "grid";

export function isWorkshopProduct(value: unknown): value is WorkshopProduct {
  return typeof value === "string" && (WORKSHOP_PRODUCTS as readonly string[]).includes(value);
}

export function isWorkshopProductActive(product: WorkshopProduct): boolean {
  return ACTIVE_WORKSHOP_PRODUCTS.includes(product);
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Последний открытый продукт или null - показать сетку. Закрытые и неизвестные значения - сетка. */
export function readWorkshopProduct(store: Storage | null = storage()): WorkshopProduct | null {
  let raw: string | null = null;
  try {
    raw = store?.getItem(WORKSHOP_PRODUCT_KEY) ?? null;
  } catch {
    return null;
  }
  return isWorkshopProduct(raw) && isWorkshopProductActive(raw) ? raw : null;
}

/** null - пользователь вернулся к сетке «Все продукты». */
export function saveWorkshopProduct(product: WorkshopProduct | null, store: Storage | null = storage()): void {
  try {
    store?.setItem(WORKSHOP_PRODUCT_KEY, product ?? GRID_VALUE);
  } catch {
    /* приватный режим без хранилища - выбор живёт до перезагрузки */
  }
}
