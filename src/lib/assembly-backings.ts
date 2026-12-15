/**
 * Загрузка подложек для canvas-анимации на главной с повторами.
 * Раньше при ошибке или обрыве загрузки картинка записывалась как null навсегда,
 * и карточки оставались серыми до перезагрузки страницы. Теперь каждая подложка
 * при ошибке грузится снова: через 1 с, 3 с и 8 с, а также сразу при событии online.
 * Пока картинка не пришла, в массиве на её месте null (сцена рисует серую карточку).
 */

export const BACKING_RETRY_DELAYS_MS = [1000, 3000, 8000] as const;

export type BackingImage = HTMLImageElement;

type Options = {
  onUpdate: (images: (BackingImage | null)[]) => void;
  delays?: readonly number[];
  createImage?: () => BackingImage;
  target?: Pick<Window, "addEventListener" | "removeEventListener">;
};

/** Повтор идёт мимо HTTP-кэша: если туда попал обрезанный ответ, повтор получит файл заново. */
export function retryUrl(src: string, attempt: number): string {
  if (attempt <= 0) return src;
  return src + (src.includes("?") ? "&" : "?") + "retry=" + attempt;
}

export function loadBackingsWithRetry(urls: readonly string[], opts: Options): () => void {
  const delays = opts.delays ?? BACKING_RETRY_DELAYS_MS;
  const createImage = opts.createImage ?? (() => new Image());
  const target = opts.target ?? (typeof window !== "undefined" ? window : undefined);
  const images: (BackingImage | null)[] = urls.map(() => null);
  const attempts: number[] = urls.map(() => 0);
  const loading = urls.map(() => false);
  const timers: (ReturnType<typeof setTimeout> | null)[] = urls.map(() => null);
  let disposed = false;

  const load = (i: number) => {
    if (disposed || loading[i] || images[i]) return;
    loading[i] = true;
    const img = createImage();
    img.onload = () => {
      if (disposed) return;
      loading[i] = false;
      images[i] = img;
      opts.onUpdate(images.slice());
    };
    img.onerror = () => {
      if (disposed) return;
      loading[i] = false;
      const n = attempts[i] ?? 0;
      attempts[i] = n + 1;
      if (n < delays.length) {
        timers[i] = setTimeout(() => {
          timers[i] = null;
          load(i);
        }, delays[n]);
      }
    };
    img.src = retryUrl(urls[i]!, attempts[i] ?? 0);
  };

  const onOnline = () => {
    if (disposed) return;
    for (let i = 0; i < urls.length; i++) {
      if (images[i] || loading[i]) continue;
      if (timers[i]) {
        clearTimeout(timers[i]!);
        timers[i] = null;
      }
      // После восстановления сети снова даём полный набор попыток.
      attempts[i] = 0;
      load(i);
    }
  };

  target?.addEventListener("online", onOnline);
  urls.forEach((_, i) => load(i));

  return () => {
    disposed = true;
    for (const t of timers) if (t) clearTimeout(t);
    target?.removeEventListener("online", onOnline);
  };
}
