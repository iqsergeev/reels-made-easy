import { useCallback, type SyntheticEvent } from "react";
import { VIDEO_PREVIEW_TIME, videoPreviewSrc } from "@/lib/video-preview";

/** Ready-reel card preview: first frame on iOS Safari and desktop Chrome, no worker poster. */
export function ReadyReelPreview({ src }: { src: string }) {
  const showFirstFrame = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.currentTime < VIDEO_PREVIEW_TIME) {
      try {
        video.currentTime = VIDEO_PREVIEW_TIME;
      } catch {
        // Not seekable yet in some browsers; the #t= fragment still applies.
      }
    }
  }, []);

  const unmuteOnPlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    event.currentTarget.muted = false;
  }, []);

  return (
    <video
      src={videoPreviewSrc(src)}
      muted
      playsInline
      preload="metadata"
      controls
      onLoadedMetadata={showFirstFrame}
      onPlay={unmuteOnPlay}
      className="size-full object-cover"
    />
  );
}
