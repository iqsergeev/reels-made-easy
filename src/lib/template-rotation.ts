import { useState } from "react";

/**
 * Чередование шаблонов в витринах: при каждом заходе пользователя (монтировании витрины)
 * порядок карточек новый, а первая карточка всегда отличается от прошлого захода.
 * Внутри одного захода порядок стабилен: фильтры, клики и ре-рендеры его не меняют.
 */

const STORAGE_PREFIX = "xreels.template-rotation.";

type StoredVisit = { visit: number; lastFirstId: string | null };

/** Фоллбэк, если localStorage и sessionStorage недоступны (приватный режим, SSR). */
const memoryStore = new Map<string, StoredVisit>();

function parseStored(raw: string | null): StoredVisit | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredVisit> | number;
    if (typeof value === "number" && Number.isFinite(value))
      return { visit: value, lastFirstId: null };
    if (
      value &&
      typeof value === "object" &&
      typeof value.visit === "number" &&
      Number.isFinite(value.visit)
    ) {
      return {
        visit: value.visit,
        lastFirstId: typeof value.lastFirstId === "string" ? value.lastFirstId : null,
      };
    }
  } catch {
    const n = Number(raw);
    if (Number.isFinite(n)) return { visit: n, lastFirstId: null };
  }
  return null;
}

function readStored(key: string): StoredVisit {
  const mem = memoryStore.get(key);
  if (mem) return mem;
  const storageKey = STORAGE_PREFIX + key;
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = (globalThis as Record<string, unknown>)[name] as Storage | undefined;
      const parsed = parseStored(storage?.getItem(storageKey) ?? null);
      if (parsed) {
        memoryStore.set(key, parsed);
        return parsed;
      }
    } catch {
      // storage недоступен - пробуем следующий
    }
  }
  return { visit: 0, lastFirstId: null };
}

function writeStored(key: string, value: StoredVisit): void {
  memoryStore.set(key, value);
  const storageKey = STORAGE_PREFIX + key;
  const raw = JSON.stringify(value);
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = (globalThis as Record<string, unknown>)[name] as Storage | undefined;
      storage?.setItem(storageKey, raw);
    } catch {
      // storage недоступен - остаётся память
    }
  }
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Детерминированное перемешивание Фишера-Йетса от числового seed. Исходный массив не меняется. */
export function shuffleWithSeed<T>(items: readonly T[], seed: number): T[] {
  const out = items.slice();
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

export type TemplateVisit = {
  key: string;
  seed: number;
  /** Первая карточка прошлого захода - её не ставим первой снова. */
  avoidFirstId: string | null;
  /** Порядок id, зафиксированный для этого захода (чтобы повторный расчёт не менял его). */
  orders: Map<string, string[]>;
  /** Подсписки, для которых уже записана первая карточка этого захода. */
  recorded: Set<string>;
};

/**
 * Начинает новый заход для витрины key: увеличивает счётчик визитов и запоминает,
 * какая карточка была первой в прошлый раз. Вызывать один раз на маунт витрины.
 */
export function beginTemplateVisit(key: string): TemplateVisit {
  const stored = readStored(key);
  const seed = stored.visit + 1;
  writeStored(key, { visit: seed, lastFirstId: stored.lastFirstId });
  return { key, seed, avoidFirstId: stored.lastFirstId, orders: new Map(), recorded: new Set() };
}

/** Совместимость: номер текущего захода (счётчик визитов) для ключа витрины. */
export function nextVisitSeed(key: string): number {
  return beginTemplateVisit(key).seed;
}

function defaultId(item: unknown): string {
  if (item && typeof item === "object" && "id" in item) return String((item as { id: unknown }).id);
  return String(item);
}

/**
 * Порядок шаблонов для захода visit. Детерминирован для одного захода и одного списка,
 * первая карточка отличается от первой карточки прошлого захода (если в списке больше одной).
 */
export function orderTemplatesForVisit<T>(
  items: readonly T[],
  visit: TemplateVisit,
  getId: (item: T) => string = defaultId,
  listKey = "",
): T[] {
  const byId = new Map<string, T>();
  for (const item of items) byId.set(getId(item), item);
  const cached = visit.orders.get(listKey);
  if (cached && cached.length > 0) {
    // Внутри захода порядок зафиксирован: оставшиеся элементы сохраняют порядок, новые добавляются в конец.
    const kept = cached.filter((id) => byId.has(id));
    const keptSet = new Set(kept);
    const extra = items.filter((item) => !keptSet.has(getId(item)));
    return [...kept.map((id) => byId.get(id)!), ...extra];
  }

  const storeKey = listKey ? visit.key + "::" + listKey : visit.key;
  const avoidFirstId = listKey ? readStored(storeKey).lastFirstId : visit.avoidFirstId;
  const mixedSeed =
    (visit.seed ^ hashString(visit.key + "|" + listKey) ^ Math.imul(visit.seed, 0x9e3779b1)) >>> 0;
  let ordered = shuffleWithSeed(items, mixedSeed);
  if (ordered.length > 1 && avoidFirstId !== null && getId(ordered[0]!) === avoidFirstId) {
    // Первая совпала с прошлым заходом - сдвигаем её в конец, первой становится другая.
    ordered = [...ordered.slice(1), ordered[0]!];
  }

  const ids = ordered.map(getId);
  visit.orders.set(listKey, ids);
  if (ordered.length > 0 && !visit.recorded.has(listKey)) {
    visit.recorded.add(listKey);
    writeStored(storeKey, { visit: readStored(storeKey).visit, lastFirstId: ids[0]! });
  }
  return ordered;
}

/**
 * Хук витрины: один раз на маунт начинает новый заход и возвращает функцию,
 * которая раскладывает список шаблонов в порядке этого захода.
 */
export function useTemplateRotation(
  key: string,
): <T>(items: readonly T[], getId?: (item: T) => string, listKey?: string) => T[] {
  const [visit] = useState(() => beginTemplateVisit(key));
  const [rotate] = useState(
    () =>
      <T>(items: readonly T[], getId?: (item: T) => string, listKey?: string) =>
        orderTemplatesForVisit(items, visit, getId ?? defaultId, listKey ?? ""),
  );
  return rotate;
}

/** Только для тестов: сбрасывает память между счётчиками. */
export function __resetTemplateRotationMemory(): void {
  memoryStore.clear();
}
