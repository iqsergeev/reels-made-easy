import { ReadyReelPreview } from "./ReadyReelPreview";
import { useCapturedPoster, useReelPosterSaver } from "@/lib/use-reel-poster";

/**
 * Превью готового ролика с постером (0026): есть постер - картинка сразу, видео по нажатию;
 * нет или кадр чёрный - заглушка с хуком, видео скрыто до кадра, первый хороший кадр
 * сохраняется на сервере для следующих показов.
 */
export function ReelPosterPreview({
  outputId,
  src,
  posterUrl,
  controls,
  autoPlay,
  className,
  fallbackTitle,
  hoverPlay,
  fit,
}: {
  outputId: string;
  src: string;
  posterUrl?: string | undefined;
  controls?: boolean;
  autoPlay?: boolean;
  className?: string;
  fallbackTitle?: string | undefined;
  /** Десктоп: играть без звука по наведению мыши. */
  hoverPlay?: boolean;
  fit?: "cover" | "contain";
}) {
  const onPoster = useReelPosterSaver(outputId, posterUrl);
  // Кабинет ещё не знает о только что сохранённом постере: берём кадр, снятый в этой вкладке.
  const poster = useCapturedPoster(outputId) ?? posterUrl;
  return (
    <ReadyReelPreview
      src={src}
      poster={poster}
      onPoster={onPoster}
      {...(controls !== undefined ? { controls } : {})}
      {...(autoPlay !== undefined ? { autoPlay } : {})}
      {...(className !== undefined ? { className } : {})}
      {...(fallbackTitle !== undefined ? { fallbackTitle } : {})}
      {...(fit !== undefined ? { fit } : {})}
      {...(hoverPlay !== undefined ? { hoverPlay } : {})}
    />
  );
}
