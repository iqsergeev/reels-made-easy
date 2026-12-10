/** Код входа из письма: длина, очистка ввода и пауза перед повторной отправкой. Без сети. */

/**
 * Длину кода задаёт настройка бэкенда (от 6 до 8 цифр), поэтому принимаем любую в этих пределах.
 * Сейчас на проекте код из 8 цифр.
 */
export const EMAIL_CODE_MIN_LENGTH = 6;
export const EMAIL_CODE_MAX_LENGTH = 8;
/** Через сколько секунд после отправки можно запросить код снова (так же отвечает сервер). */
export const CODE_RESEND_SECONDS = 60;

/** Оставляем только цифры (в том числе из вставки «1234 5678») и режем по максимальной длине. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, EMAIL_CODE_MAX_LENGTH);
}

export function isCompleteCode(code: string): boolean {
  return new RegExp(`^\\d{${EMAIL_CODE_MIN_LENGTH},${EMAIL_CODE_MAX_LENGTH}}$`).test(code);
}

/** Сколько секунд осталось ждать до повторной отправки. */
export function resendSecondsLeft(sentAt: number, now: number): number {
  const left = CODE_RESEND_SECONDS - Math.floor((now - sentAt) / 1000);
  return Math.min(CODE_RESEND_SECONDS, Math.max(0, left));
}
