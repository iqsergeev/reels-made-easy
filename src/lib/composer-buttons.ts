/** Кнопки в поле ввода (чат, стартовый экран, распаковка): один размер и один фон, чтобы ряд выглядел ровно. */
export const COMPOSER_BTN =
  "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-foreground transition-colors hover:bg-border disabled:cursor-not-allowed disabled:opacity-40";

/** Включённое состояние (озвучка ответов): тот же круг, но с тонким кольцом. */
export const COMPOSER_BTN_ON = "ring-1 ring-inset ring-foreground/40";

/** Кнопка «Отправить»: тот же размер, контрастный фон. */
export const COMPOSER_SEND =
  "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30";

/** Рамка поля: отступ 8 px со всех сторон, радиус = радиус кнопки (18) + отступ (8). */
export const COMPOSER_FRAME_PAD = "p-2 rounded-[26px]";
