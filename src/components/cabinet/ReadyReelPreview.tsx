import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { VIDEO_POSTER_TIMES, VIDEO_PREVIEW_TIME, videoPreviewSrc } from "@/lib/video-preview";
import { capturePosterFrame, posterImageLooksBlack } from "@/lib/reel-poster";
import { mediaPathKey } from "@/lib/saved-video";
import { cn } from "@/lib/utils";

const SKELETON_MAX_MS = 8000;

/**
 * Превью готового ролика.
 *
 * Есть постер (JPEG кадра, 0026) - показываем его картинкой поверх видео (так iPhone
 * не оставляет чёрный кадр с большой кнопкой Play). Видео до нажатия не грузим (preload="none").
 * Постер сломался, истёк или оказался чёрным - как без постера.
 * Постера нет: фрагмент #t=0.1 и seek после metadata (без этого Safari на телефоне
 * часто оставляет чёрный кадр). Показывающее видео грузится БЕЗ CORS - так кадр виден в любом
 * браузере. Кадр для сохранения снимает отдельное скрытое видео с CORS (hook useRemotePoster):
 * пробуем 0.1, 0.5, 1 и 2 с, пока кадр не перестанет быть чёрным. Если оно не смогло,
 * превью всё равно работает. Пока кадра нет (или видео не загрузилось) - заглушка с хуком,
 * видео скрыто (у <video> иначе чёрный прямоугольник). Подписанная ссылка меняется при каждом
 * обновлении списка - пока путь файла тот же, держим первую рабочую, чтобы видео не перезагружалось.
 */
/** Один раз снимает кадр отдельным скрытым видео с CORS. Любой сбой - тихо, без влияния на показ. */
function useRemotePoster(src: string, enabled: boolean, onPoster: ((dataUrl: string) => void) | undefined) {
  const cb = useRef(onPoster);
  cb.current = onPoster;
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    const video = document.createElement("video");
    let done = false;
    let timeIndex = 0;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
    };
    const timer = window.setTimeout(finish, 15000);
    const seekTo = (time: number) => {
      try {
        video.currentTime = time;
      } catch {
        snap();
      }
    };
    const snap = () => {
      if (done) return;
      const dataUrl = capturePosterFrame(video);
      if (dataUrl) {
        finish();
        cb.current?.(dataUrl);
        return;
      }
      timeIndex += 1;
      const next = VIDEO_POSTER_TIMES[timeIndex];
      if (next != null) seekTo(next);
      else finish();
    };
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";
    video.addEventListener("seeked", snap);
    video.addEventListener("loadeddata", () => {
      seekTo(VIDEO_POSTER_TIMES[0] ?? VIDEO_PREVIEW_TIME);
    });
    video.addEventListener("error", finish);
    video.src = src;
    return finish;
  }, [src, enabled]);
}

export function ReadyReelPreview({
  src: rawSrc,
  className,
  controls = true,
  autoPlay = false,
  poster: rawPoster,
  onPoster,
  fallbackTitle,
}: {
  src: string;
  className?: string;
  /** В Студии — с пультиком; в сетке календаря и в чате только превью. */
  controls?: boolean;
  /** Окно просмотра: сразу запустить (без звука - так iPhone разрешает автозапуск, звук включается на пульте). */
  autoPlay?: boolean;
  /** Готовая картинка кадра: постер с сервера или локальный кадр, пока видео грузится. */
  poster?: string | undefined;
  /** Постера нет: кадр в JPEG (data URL), один раз - чтобы сохранить на сервере. */
  onPoster?: ((dataUrl: string) => void) | undefined;
  /** Текст на заглушке, если кадра ещё нет (обычно хук ролика). */
  fallbackTitle?: string | undefined;
}) {
  const thumb = !autoPlay;
  // Ссылка перевыпущена, а файл тот же: оставляем рабочую, иначе видео грузится заново и кадр мигает.
  const [src, setSrc] = useState(rawSrc);
  const [failed, setFailed] = useState(false);
  const keyRef = useRef(mediaPathKey(rawSrc));
  useEffect(() => {
    const key = mediaPathKey(rawSrc);
    if (key !== keyRef.current || (failed && rawSrc !== src)) {
      keyRef.current = key;
      setSrc(rawSrc);
      setFailed(false);
    }
  }, [rawSrc, src, failed]);
  // То же для постера: подпись в его ссылке тоже меняется при каждом обновлении списка. Новая ссылка на тот же файл
  // не должна ни перезагружать картинку, ни сбрасывать «готово» (иначе кадр гаснет и вспыхивает при прокрутке).
  const [poster, setPoster] = useState(rawPoster);
  const posterKeyRef = useRef(rawPoster ? mediaPathKey(rawPoster) : "");
  const blackKeyRef = useRef("");
  const capturedSrcRef = useRef("");
  const [posterOk, setPosterOk] = useState(Boolean(rawPoster));
  useEffect(() => {
    const key = rawPoster ? mediaPathKey(rawPoster) : "";
    // Локально снятый кадр не затираем, пока это то же видео.
    if (poster?.startsWith("data:") && capturedSrcRef.current === mediaPathKey(src)) return;
    // Постер не загрузился (ссылка истекла) - берём свежую подпись; чёрный кадр заново не пробуем.
    if (key !== posterKeyRef.current || (!posterOk && rawPoster !== poster && blackKeyRef.current !== key)) {
      posterKeyRef.current = key;
      capturedSrcRef.current = "";
      setPoster(rawPoster);
    }
  }, [rawPoster, poster, posterOk, src]);
  const posterFirst = thumb && Boolean(poster) && posterOk;
  const capture = thumb && !posterFirst && Boolean(onPoster);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const retried = useRef(false);
  const onCaptured = useCallback(
    (dataUrl: string) => {
      setPoster(dataUrl);
      posterKeyRef.current = mediaPathKey(dataUrl);
      capturedSrcRef.current = mediaPathKey(src);
      setPosterOk(true);
      setReady(true);
      onPoster?.(dataUrl);
    },
    [onPoster],
  );
  useRemotePoster(src, capture, onPoster ? onCaptured : undefined);

  useEffect(() => {
    setPosterOk(Boolean(poster));
    setReady(false);
    setPlaying(false);
    retried.current = false;
  }, [poster, src]);

  // Постер - обычная картинка: «скелет» снимаем, когда она загрузилась и не чёрная.
  // Без постера: если метаданные пришли, а кадр браузер не нарисовал (iPhone до нажатия) - через 8 секунд
  // убираем заглушку, видео остаётся с кнопкой просмотра. Если видео вообще не пришло - заглушка с хуком остаётся.
  useEffect(() => {
    if (!thumb) return;
    const stop = window.setTimeout(() => {
      const v = videoRef.current;
      if (posterFirst || (v && v.readyState >= 1)) setReady(true);
    }, SKELETON_MAX_MS);
    return () => window.clearTimeout(stop);
  }, [thumb, src, poster, posterOk, posterFirst]);

  const onVideoError = useCallback(() => {
    // Ссылка могла устареть или сеть мигнула: один повтор, дальше - заглушка с хуком.
    if (!retried.current) {
      retried.current = true;
      window.setTimeout(() => {
        const v = videoRef.current;
        if (v) v.load();
      }, 1500);
      return;
    }
    setFailed(true);
  }, []);

  const onPosterImg = useCallback((event: SyntheticEvent<HTMLImageElement>) => {
    const src = event.currentTarget.currentSrc || event.currentTarget.src;
    const probe = new Image();
    let alive = true;
    probe.crossOrigin = "anonymous";
    probe.onload = () => {
      if (!alive) return;
      if (posterImageLooksBlack(probe)) {
        blackKeyRef.current = posterKeyRef.current;
        setPosterOk(false);
      }
      else setReady(true);
    };
    probe.onerror = () => {
      if (alive) setReady(true);
    };
    probe.src = src;
  }, []);

  const showFirstFrame = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.currentTime + 0.01 < VIDEO_PREVIEW_TIME) {
      try {
        video.currentTime = VIDEO_PREVIEW_TIME;
      } catch {
        // Not seekable yet in some browsers; the #t= fragment still applies.
      }
    }
  }, []);

  const onFrame = useCallback(() => setReady(true), []);

  // Без пульта (календарь, чат): тап по превью — пуск/пауза без звука.
  const togglePlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  }, []);

  const unmuteOnPlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    event.currentTarget.muted = false;
  }, []);

  const showFallback = thumb && !posterFirst && (!ready || failed);
  const showPosterImg = thumb && posterFirst && Boolean(poster) && !playing;
  // У <video> до кадра чёрный фон: не показываем его, пока нет обложки или готового кадра.
  const hideVideoFrame = thumb && !playing && !ready && !showPosterImg;

  return (
    <span className={cn("relative block size-full bg-muted", className)}>
      {showFallback && (
        <span
          className="absolute inset-0 z-[1] flex items-center justify-center bg-muted px-3 text-center"
          data-reel-fallback=""
        >
          {fallbackTitle ? (
            <span className="line-clamp-6 text-[13px] font-semibold leading-snug text-foreground">
              {fallbackTitle}
            </span>
          ) : (
            <span className="size-10 rounded-full border border-border/80 bg-background/70" aria-hidden="true" />
          )}
        </span>
      )}
      {showPosterImg && poster && (
        <img
          src={poster}
          alt=""
          decoding="async"
          onLoad={onPosterImg}
          onError={() => setPosterOk(false)}
          className="pointer-events-none absolute inset-0 z-[1] size-full object-cover"
          data-reel-poster=""
        />
      )}
      <video
        ref={videoRef}
        src={posterFirst ? src : videoPreviewSrc(src)}
        poster={posterFirst ? poster : undefined}
        muted
        playsInline
        preload={posterFirst ? "none" : "metadata"}
        controls={controls}
        autoPlay={autoPlay}
        onLoadedMetadata={autoPlay || posterFirst ? undefined : showFirstFrame}
        onLoadedData={thumb ? onFrame : undefined}
        onSeeked={thumb ? onFrame : undefined}
        onError={onVideoError}
        onPlay={(event) => {
          setPlaying(true);
          if (controls && !autoPlay) unmuteOnPlay(event);
        }}
        onPause={() => setPlaying(false)}
        onClick={controls ? undefined : togglePlay}
        loop={!controls}
        data-reel-thumb={thumb ? "" : undefined}
        data-loaded={thumb && ready ? "1" : undefined}
        className={cn(
          "size-full object-cover",
          hideVideoFrame && "opacity-0",
          thumb && !ready && !showPosterImg && "animate-pulse bg-muted",
        )}
      />
    </span>
  );
}
