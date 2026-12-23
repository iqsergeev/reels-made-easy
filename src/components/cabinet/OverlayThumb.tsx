import { useState } from "react";
import { Film } from "lucide-react";
import { buildVideoPreviewSrc } from "@/lib/overlay-upload-client";
import { resolveBrowserStorageUrl, resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";

/**
 * Превью подложки в сетке: сначала серверный JPEG (рисуется на iPhone сразу),
 * при ошибке - <video> с #t=0.1, иначе иконка.
 */
export function OverlayThumb({
  previewUrl,
  videoUrl,
  fileName,
  onDuration,
  iconClassName = "size-6",
}: {
  previewUrl: string | null | undefined;
  videoUrl: string | null | undefined;
  fileName: string;
  onDuration?: ((duration: number) => void) | undefined;
  iconClassName?: string | undefined;
}) {
  const [imgBroken, setImgBroken] = useState(false);
  const [videoBroken, setVideoBroken] = useState(false);
  const poster = previewUrl && !imgBroken ? resolveBrowserStorageUrl(previewUrl) : null;
  if (poster) {
    return (
      <img
        src={poster}
        alt={fileName}
        decoding="async"
        loading="lazy"
        data-overlay-thumb="poster"
        onError={() => setImgBroken(true)}
        className="size-full object-cover"
      />
    );
  }
  const previewSrc = videoUrl && !videoBroken ? buildVideoPreviewSrc(resolveBrowserVideoUrl(videoUrl)) : null;
  if (previewSrc) {
    return (
      <video
        src={previewSrc}
        muted
        playsInline
        preload="metadata"
        data-overlay-thumb="video"
        onError={() => setVideoBroken(true)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) onDuration?.(d);
        }}
        className="size-full object-cover"
      />
    );
  }
  return (
    <div className="flex size-full items-center justify-center">
      <Film className={cn(iconClassName, "text-muted-foreground")} aria-hidden="true" />
    </div>
  );
}
