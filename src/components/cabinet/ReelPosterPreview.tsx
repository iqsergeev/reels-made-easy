import { ReadyReelPreview } from "./ReadyReelPreview";
import { useReelPosterSaver } from "@/lib/use-reel-poster";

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
}: {
  outputId: string;
  src: string;
  posterUrl?: string | undefined;
  controls?: boolean;
  autoPlay?: boolean;
  className?: string;
  fallbackTitle?: string | undefined;
}) {
  const onPoster = useReelPosterSaver(outputId, posterUrl);
  return (
    <ReadyReelPreview
      src={src}
      poster={posterUrl || undefined}
      onPoster={onPoster}
      {...(controls !== undefined ? { controls } : {})}
      {...(autoPlay !== undefined ? { autoPlay } : {})}
      {...(className !== undefined ? { className } : {})}
      {...(fallbackTitle !== undefined ? { fallbackTitle } : {})}
    />
  );
}
