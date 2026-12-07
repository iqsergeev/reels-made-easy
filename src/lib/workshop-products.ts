/**
 * Продукты «Цеха»: при входе сразу открыт «Видео с подложкой» (прежние шаги 1-2-3),
 * вверху экрана - строка вкладок «Возможности xReels». Остальные продукты под замком «Скоро».
 * Промежуточной сетки продуктов нет (1.275): старое значение «grid» в localStorage просто игнорируем.
 */
export const WORKSHOP_PRODUCTS = ["backing", "expert", "cuts", "trend", "neural"] as const;
export type WorkshopProduct = (typeof WORKSHOP_PRODUCTS)[number];

/** Продукты, которые уже можно открыть. Новый продукт открываем, добавив его сюда. */
export const ACTIVE_WORKSHOP_PRODUCTS: readonly WorkshopProduct[] = ["backing"];

export function isWorkshopProduct(value: unknown): value is WorkshopProduct {
  return typeof value === "string" && (WORKSHOP_PRODUCTS as readonly string[]).includes(value);
}

export function isWorkshopProductActive(product: WorkshopProduct): boolean {
  return ACTIVE_WORKSHOP_PRODUCTS.includes(product);
}
