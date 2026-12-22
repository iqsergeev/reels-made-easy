import { useSyncExternalStore } from "react";

/**
 * Активность «Моего контента»: какие генерации идут прямо сейчас и какие новые готовые
 * элементы пользователь ещё не открывал. Хранится в localStorage, чтобы переживать
 * перезагрузку и синхронизироваться между боковым меню и сеткой «Моего контента».
 * Старые готовые карточки при первом заходе не помечаются как «Новый» - только те,
 * что реально перешли из статуса генерации в готовые.
 */
const PENDING_STORAGE_KEY = "xreels-my-content-pending-ids";
const UNSEEN_STORAGE_KEY = "xreels-my-content-unseen-new-ids";

export type MyContentActivityItem = {
  id: string;
  kind: string;
  status: string;
  url: string | null;
  live?: boolean | undefined;
  hidden?: boolean | undefined;
};

export type MyContentActivitySnapshot = {
  generatingIds: ReadonlySet<string>;
  unseenReadyIds: ReadonlySet<string>;
};

function readIdSet(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === "string" && x.length > 0));
  } catch {
    return new Set();
  }
}

function writeIdSet(key: string, set: ReadonlySet<string>): void {
  if (typeof window === "undefined") return;
  try {
    if (set.size === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    // Приватный режим или переполнение localStorage - работаем в памяти вкладки.
  }
}

function isItemReady(item: MyContentActivityItem): boolean {
  if (item.status === "failed") return false;
  if (item.kind === "carousel") return item.status === "ready";
  return item.status === "ready" && Boolean(item.url);
}

function isItemGenerating(item: MyContentActivityItem): boolean {
  return !item.hidden && (item.status === "queued" || item.status === "processing");
}

function setsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

const listeners = new Set<() => void>();
let hydrated = false;
let generatingIds = new Set<string>();
let unseenReadyIds = new Set<string>();
let snapshot: MyContentActivitySnapshot = { generatingIds, unseenReadyIds };

function hydrateOnce() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  generatingIds = readIdSet(PENDING_STORAGE_KEY);
  unseenReadyIds = readIdSet(UNSEEN_STORAGE_KEY);
  snapshot = { generatingIds: new Set(generatingIds), unseenReadyIds: new Set(unseenReadyIds) };
}

function emit() {
  snapshot = { generatingIds: new Set(generatingIds), unseenReadyIds: new Set(unseenReadyIds) };
  for (const fn of listeners) fn();
}

export function getMyContentActivitySnapshot(): MyContentActivitySnapshot {
  hydrateOnce();
  return snapshot;
}

export function subscribeMyContentActivity(listener: () => void): () => void {
  hydrateOnce();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMyContentActivity(): MyContentActivitySnapshot {
  return useSyncExternalStore(
    subscribeMyContentActivity,
    getMyContentActivitySnapshot,
    getMyContentActivitySnapshot,
  );
}

/** Пометить только что созданную генерацию как активную. */
export function markContentItemGenerating(id: string): void {
  hydrateOnce();
  if (!id || generatingIds.has(id)) return;
  generatingIds.add(id);
  writeIdSet(PENDING_STORAGE_KEY, generatingIds);
  emit();
}

/**
 * Синхронизирует список генераций с активностью:
 * - текущие queued/processing добавляет в generatingIds;
 * - элементы, которые были в generatingIds и стали ready, переносит в unseenReadyIds («Новый»);
 * - удалённые или провалившиеся убирает из обоих наборов.
 */
export function syncGeneratedItems(items: readonly MyContentActivityItem[]): void {
  hydrateOnce();
  const byId = new Map(items.map((it) => [it.id, it]));
  const nextGenerating = new Set<string>();
  const nextUnseen = new Set<string>(unseenReadyIds);

  for (const it of items) {
    if (isItemGenerating(it)) {
      nextGenerating.add(it.id);
    }
  }

  for (const pendingId of generatingIds) {
    const current = byId.get(pendingId);
    if (!current) continue;
    if (isItemReady(current) && !current.hidden) {
      nextUnseen.add(pendingId);
    }
  }

  // Убираем из unseen то, чего больше нет в списке или что скрыто/упало.
  for (const unseenId of [...nextUnseen]) {
    const current = byId.get(unseenId);
    if (!current || current.hidden || !isItemReady(current)) {
      nextUnseen.delete(unseenId);
    }
  }

  const changed = !setsEqual(generatingIds, nextGenerating) || !setsEqual(unseenReadyIds, nextUnseen);
  if (!changed) return;

  generatingIds = nextGenerating;
  unseenReadyIds = nextUnseen;
  writeIdSet(PENDING_STORAGE_KEY, generatingIds);
  writeIdSet(UNSEEN_STORAGE_KEY, unseenReadyIds);
  emit();
}

/** Пользователь открыл/просмотрел новый элемент - снимаем метку «Новый» и синюю точку (если больше новых нет). */
export function markContentItemSeen(id: string): void {
  hydrateOnce();
  if (!unseenReadyIds.has(id)) return;
  unseenReadyIds.delete(id);
  writeIdSet(UNSEEN_STORAGE_KEY, unseenReadyIds);
  emit();
}

/** Элемент удалён - очищаем его из активных генераций и списка новых. */
export function removeContentItemActivity(id: string): void {
  hydrateOnce();
  const a = generatingIds.delete(id);
  const b = unseenReadyIds.delete(id);
  if (!a && !b) return;
  writeIdSet(PENDING_STORAGE_KEY, generatingIds);
  writeIdSet(UNSEEN_STORAGE_KEY, unseenReadyIds);
  emit();
}

/** Для тестов: сброс состояния в памяти и localStorage. */
export function resetMyContentActivity(): void {
  hydrated = true;
  generatingIds = new Set();
  unseenReadyIds = new Set();
  writeIdSet(PENDING_STORAGE_KEY, generatingIds);
  writeIdSet(UNSEEN_STORAGE_KEY, unseenReadyIds);
  emit();
}
