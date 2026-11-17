import { useCallback } from "react";

/** Ролики, чьё превью уже отправлено в этой вкладке: второй раз не шлём. */
const sent = new Set<string>();

/**
 * Сохранить превью ролика на сервере (0026): только если постера ещё нет.
 * Серверная функция грузится лениво - карточкам без нужды в сохранении она не нужна.
 * Возвращает обработчик для ReadyReelPreview.onPoster или undefined.
 */
export function useReelPosterSaver(outputId: string | undefined, posterUrl: string | undefined) {
  const handler = useCallback(
    (dataUrl: string) => {
      if (!outputId || sent.has(outputId)) return;
      sent.add(outputId);
      void import("./reel-posters.functions")
        .then(({ saveReelPoster }) => saveReelPoster({ data: { outputId, dataUrl } }))
        .catch(() => sent.delete(outputId));
    },
    [outputId],
  );
  return outputId && !posterUrl ? handler : undefined;
}
