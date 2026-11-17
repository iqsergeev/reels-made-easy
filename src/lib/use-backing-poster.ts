import { useCallback } from "react";

/** Подложки, чьё превью уже отправлено в этой вкладке: второй раз не шлём. */
const sent = new Set<string>();

/** Отправить превью подложки на сервер (0030). Серверная функция грузится лениво. */
export function sendBackingPoster(path: string, dataUrl: string): void {
  if (!path || sent.has(path)) return;
  sent.add(path);
  void import("./backing-posters.functions")
    .then(({ saveBackingPoster }) => saveBackingPoster({ data: { path, dataUrl } }))
    .then((res) => {
      if (!res?.ok) sent.delete(path);
    })
    .catch(() => sent.delete(path));
}

/** Обработчик для BackingThumb.onPoster: только если своего превью ещё нет. */
export function useBackingPosterSaver(path: string | undefined, hasPoster: boolean) {
  const handler = useCallback((dataUrl: string) => {
    if (path) sendBackingPoster(path, dataUrl);
  }, [path]);
  return path && !hasPoster ? handler : undefined;
}
