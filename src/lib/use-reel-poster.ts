import { useCallback } from "react";

/** Ролики, чьё превью уже отправлено в этой вкладке: второй раз не шлём. */
const sent = new Set<string>();
/**
 * Кадры, снятые в этой вкладке (data URL), по id ролика. Данные кабинета с сервера обновляются реже, чем кадр снимается:
 * без этого при каждом переходе «Производство» ↔ «Готовый контент» карточки монтировались без постера, заново
 * качали видео и снимали кадр - превью мигало и «прыгало».
 */
const captured = new Map<string, string>();
const CAPTURED_MAX = 60;

/** Кадр, уже снятый в этой вкладке (или undefined). */
export function capturedPoster(outputId: string | undefined): string | undefined {
  return outputId ? captured.get(outputId) : undefined;
}

/** Забыть снятые кадры (выход из аккаунта, тесты). */
export function clearCapturedPosters() {
  captured.clear();
  sent.clear();
}

/**
 * Сохранить превью ролика на сервере (0026).
 * Вызывается, когда браузер снял хороший кадр: постера ещё не было или старый оказался чёрным.
 * Серверная функция грузится лениво - карточкам без нужды в сохранении она не нужна.
 */
export function useReelPosterSaver(outputId: string | undefined, _posterUrl?: string | undefined) {
  const handler = useCallback(
    (dataUrl: string) => {
      if (!outputId) return;
      if (captured.size >= CAPTURED_MAX) captured.delete(captured.keys().next().value as string);
      captured.set(outputId, dataUrl);
      if (sent.has(outputId)) return;
      sent.add(outputId);
      void import("./reel-posters.functions")
        .then(({ saveReelPoster }) => saveReelPoster({ data: { outputId, dataUrl } }))
        .catch(() => sent.delete(outputId));
    },
    [outputId],
  );
  return outputId ? handler : undefined;
}
