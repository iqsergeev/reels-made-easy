import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { Film } from "lucide-react";
import { VIDEO_POSTER_TIMES, videoPreviewSrc } from "@/lib/video-preview";
import { inspectPosterFrame } from "@/lib/reel-poster";
import { useBackingPosterSaver } from "@/lib/use-backing-poster";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";

const MAX_PREVIEWS_IN_FLIGHT = 2;
const PREVIEW_TIMEOUT_MS = 12_000;
const queuedPreviews = new Set<() => void>();
let previewsInFlight = 0;

/** On a phone, don't make every missing poster compete for a video download. */
function queuePreview(start: () => void): () => void {
  let running = false;
  const run = () => {
    running = true;
    previewsInFlight += 1;
    start();
  };
  if (previewsInFlight < MAX_PREVIEWS_IN_FLIGHT) run();
  else queuedPreviews.add(run);
  return () => {
    if (!running) {
      queuedPreviews.delete(run);
      return;
    }
    running = false;
    previewsInFlight -= 1;
    const next = queuedPreviews.values().next().value;
    if (next) {
      queuedPreviews.delete(next);
      next();
    }
  };
}

export type BackingThumbSource = {
  path?: string | undefined;
  url: string;
  posterUrl?: string | undefined;
  fallbackPosterUrl?: string | undefined;
};

type Props = {
  backing: BackingThumbSource;
  className?: string | undefined;
  /** false - только показать (например, локальный файл до сохранения). */
  save?: boolean;
};

export function BackingThumb(props: Props) {
  const { path } = props.backing;
  const url = resolveBrowserStorageUrl(props.backing.url);
  const posterUrl = props.backing.posterUrl ? resolveBrowserStorageUrl(props.backing.posterUrl) : undefined;
  const fallbackPosterUrl = props.backing.fallbackPosterUrl
    ? resolveBrowserStorageUrl(props.backing.fallbackPosterUrl)
    : undefined;
  const backing: BackingThumbSource = { ...props.backing, url, posterUrl, fallbackPosterUrl };
  // Don't inherit capture/error state after the source or a signed URL changes.
  return <BackingThumbMedia key={JSON.stringify([path, url, posterUrl, fallbackPosterUrl, props.save])} {...props} backing={backing} />;
}

function BackingThumbMedia({ backing, className, save = true }: Props) {
  const poster = backing.posterUrl || undefined;
  const onPoster = useBackingPosterSaver(save ? backing.path : undefined, Boolean(poster));
  const remote = /^https?:/i.test(backing.url);
  const el = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [started, setStarted] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);
  const [posterBroken, setPosterBroken] = useState(false);
  const [fallbackBroken, setFallbackBroken] = useState(false);
  const [snapshot, setSnapshot] = useState<string>();
  const [noCors, setNoCors] = useState(false);
  const [failed, setFailed] = useState(false);
  const [painted, setPainted] = useState(false);
  const stop = useRef<() => void>(() => {});
  const attempt = useRef(0);
  const finished = useRef(false);
  const needsVideo = Boolean(backing.url && (!poster || posterBroken));
  const fallback = fallbackBroken ? undefined : backing.fallbackPosterUrl;
  const cors = remote && !noCors;

  useEffect(() => {
    if (!needsVideo || visible) return;
    if (typeof IntersectionObserver !== "function" || !el.current) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      setVisible(true);
    }, { rootMargin: "160px" });
    observer.observe(el.current);
    return () => observer.disconnect();
  }, [needsVideo, visible]);

  useEffect(() => {
    if (!needsVideo || !visible) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = queuePreview(() => {
      setStarted(true);
      timer = setTimeout(() => {
        finished.current = true;
        setFailed(true);
        stop.current();
      }, PREVIEW_TIMEOUT_MS);
    });
    const close = () => {
      if (timer !== undefined) clearTimeout(timer);
      release();
    };
    stop.current = close;
    return close;
  }, [needsVideo, visible]);

  const seek = (video: HTMLVideoElement, index: number): boolean => {
    const time = VIDEO_POSTER_TIMES[index];
    if (time === undefined) return false;
    const duration = video.duration;
    const target = Number.isFinite(duration) && duration > 0 ? Math.min(time, duration / 2) : time;
    if (Math.abs(video.currentTime - target) < 0.02) return false;
    try {
      video.currentTime = target;
      return true;
    } catch {
      return false;
    }
  };

  function onFrame(event: SyntheticEvent<HTMLVideoElement>) {
    const video = event.currentTarget;
    if (finished.current || video.seeking || video.readyState < 2) return;
    if (!noCors && attempt.current === 0 && video.currentTime < 0.02 && seek(video, 0)) return;
    if (!noCors) {
      const result = inspectPosterFrame(video);
      if (result.kind === "ok") {
        finished.current = true;
        setSnapshot(result.dataUrl);
        stop.current();
        onPoster?.(result.dataUrl);
        return;
      }
      if (result.kind === "black") {
        attempt.current += 1;
        if (seek(video, attempt.current)) return;
      }
    }
    // No readable JPEG (e.g. CORS denied). Keep the rendered still, never play.
    finished.current = true;
    setPainted(true);
    stop.current();
  }

  return (
    <span ref={el} className="relative block size-full">
      {snapshot ? (
        <img src={snapshot} alt="" data-backing-thumb="captured" data-loaded="1" className={cn("size-full object-cover", className)} />
      ) : poster && !posterBroken ? (
        <img
          src={poster}
          alt=""
          decoding="async"
          data-backing-thumb="poster"
          data-loaded={posterLoaded ? "1" : undefined}
          onLoad={() => setPosterLoaded(true)}
          onError={() => setPosterBroken(true)}
          className={cn("size-full object-cover", !posterLoaded && "animate-pulse bg-muted", className)}
        />
      ) : started && !failed ? (
        <video
          key={cors ? "cors" : "plain"}
          src={videoPreviewSrc(backing.url)}
          poster={fallback}
          muted
          playsInline
          preload={painted ? "metadata" : "auto"}
          crossOrigin={cors ? "anonymous" : undefined}
          onLoadedMetadata={(event) => { seek(event.currentTarget, 0); }}
          onLoadedData={onFrame}
          onSeeked={onFrame}
          onError={() => {
            if (finished.current) return;
            if (cors) {
              attempt.current = 0;
              setNoCors(true);
            } else {
              finished.current = true;
              setFailed(true);
              stop.current();
            }
          }}
          data-backing-thumb="video"
          data-loaded={painted ? "1" : undefined}
          className={cn("relative size-full object-cover", !painted && "animate-pulse bg-muted", className)}
        />
      ) : fallback ? (
        <img src={fallback} alt="" decoding="async" onError={() => setFallbackBroken(true)} data-backing-thumb="fallback" data-loaded="1" className={cn("size-full object-cover", className)} />
      ) : (
        <span data-backing-thumb={failed ? "none" : "waiting"} data-loaded={failed ? "1" : undefined} className={cn("flex size-full items-center justify-center bg-muted text-muted-foreground", !failed && "animate-pulse", className)}>
          <Film className="size-6" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}
