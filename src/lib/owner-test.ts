/** Инструменты теста кабинета — только для владельца проекта.
 *
 *  Проверка владельца делается на сервере (owner-test.functions.ts) по пользователю,
 *  которого подтвердил Supabase Auth, а не по данным из браузера. В интерфейсе тот же
 *  помощник лишь решает, показывать ли панель: скрытая кнопка — не защита.
 */

/** Аккаунты, которым доступна панель теста. Сравнение без учёта регистра. */
export const OWNER_TEST_EMAILS: readonly string[] = ["iqsergeev@gmail.com"];

/** Срок тестовой подписки, как у месячной подписки lava.top. */
export const TEST_SUBSCRIPTION_DAYS = 30;

export type OwnerCandidate =
  | { email?: string | null | undefined; email_confirmed_at?: string | null | undefined }
  | null
  | undefined;

/** Владелец: почта из списка и подтверждена. */
export function isOwnerTestUser(user: OwnerCandidate): boolean {
  const email = user?.email?.trim().toLowerCase();
  if (!email || !user?.email_confirmed_at) return false;
  return OWNER_TEST_EMAILS.some((owner) => owner.toLowerCase() === email);
}

/** До какого момента действует тестовая подписка, включённая сейчас. */
export function testSubscriptionExpiresAt(now = Date.now()): string {
  return new Date(now + TEST_SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** Партии, которые прямо сейчас монтирует воркер: сброс о них предупреждает. */
export function processingBatchIds(batches: { id: string; status: string }[]): string[] {
  return batches.filter((b) => b.status === "processing").map((b) => b.id);
}
