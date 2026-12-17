import { useCallback, useSyncExternalStore } from "react";

/** Ролики, чьё превью уже отправлено в этой вкладке: второй раз не шлём. */
const sent = new Set<string>();
/**
 * Кадры, снятые в этой вкладке (data URL), по id ролика. Данные кабинета с сервера обновляются реже, чем кадр снимается:
 * без этого при каждом переходе «Производство» ↔ «Готовый контент» карточки монтировались без постера, заново
 * качали видео и снимали кадр - превью мигало и «прыгало».
 */
const captured = new Map<string, string>();
const CAPTURED_MAX = 60;
const listeners = new Set<() => void>();
const publish = () => listeners.forEach((notify) => notify());
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};
const noPoster = () => undefined;

export function useCapturedPoster(outputId: string) {
  return useSyncExternalStore(subscribe, () => capturedPoster(outputId), noPoster);
}

/** Кадр, уже снятый в этой вкладке (или undefined). */
export function capturedPoster(outputId: string | undefined): string | undefined {
  return outputId ? captured.get(outputId) : undefined;
}

/** Забыть снятые кадры (выход из аккаунта, тесты). */
export function clearCapturedPosters() {
  captured.clear();
  sent.clear();
  publish();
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
      if (sent.has(outputId)) return;
      if (!captured.has(outputId) && captured.size >= CAPTURED_MAX) captured.delete(captured.keys().next().value as string);
      captured.set(outputId, dataUrl);
      publish();
      sent.add(outputId);
      void import("./reel-posters.functions")
        .then(({ saveReelPoster }) => saveReelPoster({ data: { outputId, dataUrl } }))
        .then((result) => { if (!result.ok) sent.delete(outputId); })
        .catch(() => sent.delete(outputId));
    },
    [outputId],
  );
  return outputId ? handler : undefined;
}
