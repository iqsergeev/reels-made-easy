/**
 * Список генераций «Моего контента» в памяти вкладки: при переходе «Производство» ↔ «Готовый контент»
 * экран монтируется заново, и без кэша список грузился каждый раз - счётчики и ряды карточек появлялись
 * кадром позже и сдвигали страницу. Кэш только показывает прошлый список, пока грузится свежий.
 * Живёт недолго и сбрасывается при входе и выходе, чтобы чужие карточки не мелькали при смене аккаунта.
 */
import type { GeneratedItem } from "@/lib/content.functions";

const TTL_MS = 5 * 60_000;
let cache: { at: number; items: GeneratedItem[] } | null = null;
let watching = false;

function watchAuth() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  void import("@/integrations/supabase/client")
    .then(({ supabase }) => {
      supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") cache = null;
      });
    })
    .catch(() => {
      // Без подписки кэш просто живёт до TTL.
    });
}

/** Прошлый список генераций или null, если его нет или он старый. */
export function readGeneratedCache(now = Date.now()): GeneratedItem[] | null {
  if (!cache || now - cache.at > TTL_MS || now < cache.at) return null;
  return cache.items;
}

export function writeGeneratedCache(items: GeneratedItem[], now = Date.now()) {
  watchAuth();
  cache = { at: now, items };
}

export function clearGeneratedCache() {
  cache = null;
}
