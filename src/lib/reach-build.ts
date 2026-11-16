/**
 * Прогресс сборки охватных роликов для плашки сверху кабинета.
 * В таблице партий нет процента рендера - считаем по числу роликов в волне
 * (очередь / монтаж / готовые). Если размер волны неизвестен, полоска не определённая.
 */

export type ReachBuildState = {
  /** Сейчас в очереди или в монтаже. */
  inWork: number;
  /** Сколько из них уже монтируется (не просто ждут в очереди). */
  processing?: number | undefined;
  /**
   * Сколько охватных поставили в эту волну. Если неизвестно (открыли кабинет
   * посреди работы), полоска будет не определённой.
   */
  waveTotal?: number | null | undefined;
};

export type ReachBuildBar = {
  visible: boolean;
  count: number;
  determinate: boolean;
  done: number;
  total: number;
  /** 0-100, только если determinate. */
  percent: number | null;
};

export function reachBuildBar(state: ReachBuildState): ReachBuildBar {
  const count = Math.max(0, state.inWork);
  if (count <= 0) {
    return { visible: false, count: 0, determinate: false, done: 0, total: 0, percent: null };
  }
  const total = state.waveTotal && state.waveTotal >= count ? state.waveTotal : 0;
  const processing = Math.max(0, Math.min(state.processing ?? 0, count));
  const done = total ? total - count : 0;
  if (total && (done > 0 || processing > 0)) {
    const started = done + processing * 0.5;
    return {
      visible: true,
      count,
      determinate: true,
      done,
      total,
      percent: Math.max(0, Math.min(100, Math.round((started / total) * 100))),
    };
  }
  return { visible: true, count, determinate: false, done, total, percent: null };
}

/** Размер текущей волны: растёт, если в работу добавили ещё ролики, сбрасывается в 0, когда всё готово. */
export function nextReachWaveTotal(prev: number, inWork: number): number {
  if (inWork <= 0) return 0;
  return Math.max(prev, inWork);
}

/** Подложки, для которых хранилище подтвердило файл (есть подписанная ссылка). */
export function filterSignedBackings<T extends { path: string }>(
  items: readonly T[],
  signed: readonly { path?: string | null; signedUrl?: string | null }[],
): T[] {
  const ok = new Set(
    signed.filter((row) => row.path && row.signedUrl).map((row) => row.path as string),
  );
  return items.filter((item) => ok.has(item.path));
}
