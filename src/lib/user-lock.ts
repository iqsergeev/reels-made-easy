/**
 * Очередь по ключу (обычно - по человеку): операции с одним ключом идут строго друг за другом,
 * с разными - независимо. Нужна там, где «прочитать - решить - записать» не атомарно:
 * два одновременных «Новый чат» иначе оба видят «активный диалог не пуст» и создают по диалогу.
 * Работает в одном процессе сервера (у нас он один); сбой одной операции очередь не ломает.
 */
const tails = new Map<string, Promise<unknown>>();

export function withKeyLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = tails.get(key) ?? Promise.resolve();
  const run = prev.then(() => fn());
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
}
