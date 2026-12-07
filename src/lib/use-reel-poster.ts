import { useCallback } from "react";

/** Ролики, чьё превью уже отправлено в этой вкладке: второй раз не шлём. */
const sent = new Set<string>();

/**
 * Сохранить превью ролика на сервере (0026).
 * Вызывается, когда браузер снял хороший кадр: постера ещё не было или старый оказался чёрным.
 * Серверная функция грузится лениво - карточкам без нужды в сохранении она не нужна.
 */
export function useReelPosterSaver(outputId: string | undefined, _posterUrl?: string | undefined) {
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
  return outputId ? handler : undefined;
}
