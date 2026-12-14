/**
 * Печатная машинка в чате (1.479): печатаем только свежий ответ, который пришёл прямо сейчас.
 * История, повторный показ ленты, переход между разделами и смена вкладки - текст сразу целиком.
 *
 * Уже напечатанные ответы помним в localStorage (последние 400 id), поэтому перезагрузка
 * или возврат в чат не печатают их заново. Отметку ставим в момент старта печати, а не в конце:
 * если человек ушёл посреди печати, при возврате ответ сразу целиком.
 */

export const TYPED_KEY = "xreels-chat-typed";
export const TYPED_MAX = 400;

type Store = { has: (id: string) => boolean; add: (id: string) => void };

let cache: string[] | null = null;

function load(): string[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(window.localStorage.getItem(TYPED_KEY) ?? "[]") as unknown;
    cache = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(-TYPED_MAX) : [];
  } catch {
    cache = [];
  }
  return cache;
}

export function wasTyped(id: string): boolean {
  return load().includes(id);
}

export function markTyped(id: string): void {
  const list = load();
  if (list.includes(id)) return;
  list.push(id);
  if (list.length > TYPED_MAX) list.splice(0, list.length - TYPED_MAX);
  try {
    window.localStorage.setItem(TYPED_KEY, JSON.stringify(list));
  } catch {
    // Приватный режим: помним только до перезагрузки (cache).
  }
}

/** Только для тестов: сбросить память в модуле. */
export function resetTypedCache(): void {
  cache = null;
}

export const typedStore: Store = { has: wasTyped, add: markTyped };

/**
 * Какие ответы печатать машинкой. live - id ходов, которые на этом показе ленты были «в ожидании»
 * (ответ ещё писался), anim - ответы, печать которых уже началась на этом показе.
 * Ход печатается, только если ответ пришёл на этом показе (был в live) и раньше не печатался нигде.
 * Функция дополняет live и anim (это ref-ы компонента) и возвращает anim.
 */
export function collectTypedIds(
  turns: readonly { id: string; pending?: boolean | undefined; answer?: unknown }[],
  live: Set<string>,
  anim: Set<string>,
  store: Store = typedStore,
): Set<string> {
  for (const t of turns) {
    if (t.pending) {
      live.add(t.id);
      continue;
    }
    if (!t.answer || anim.has(t.id) || !live.has(t.id)) continue;
    if (store.has(t.id)) continue;
    anim.add(t.id);
    store.add(t.id);
  }
  return anim;
}
