/** Как часто сверять статусы публикаций: раньше это шло при каждой загрузке кабинета и блокировало её. */

/** Не чаще раза в эту паузу на человека (сервер). */
export const SERVER_SYNC_MIN_MS = 45_000;
/** Не чаще раза в эту паузу в одной вкладке (браузер) и столько же между повторами, пока есть ожидающие. */
export const CLIENT_SYNC_MIN_MS = 60_000;
export const CLIENT_SYNC_REPEAT_MS = 120_000;

/** Серверная защита: true - можно идти в сверку, и время записано; false - недавно уже сверяли. */
export function claimPublicationSync(
  last: Map<string, number>,
  userId: string,
  now: number,
  minMs: number = SERVER_SYNC_MIN_MS,
): boolean {
  const prev = last.get(userId);
  if (prev !== undefined && now - prev < minMs) return false;
  last.set(userId, now);
  // Не копим записи бесконечно: старые чистим.
  if (last.size > 500) for (const [id, at] of last) if (now - at > minMs * 4) last.delete(id);
  return true;
}

/** Клиент: пора ли просить сверку (после загрузки кабинета и по таймеру). */
export function shouldSyncPublications(lastAt: number | null, now: number, minMs: number = CLIENT_SYNC_MIN_MS): boolean {
  return lastAt === null || !Number.isFinite(lastAt) || now - lastAt >= minMs || lastAt > now;
}
