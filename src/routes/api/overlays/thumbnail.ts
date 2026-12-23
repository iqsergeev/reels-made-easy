import { createFileRoute } from "@tanstack/react-router";

/** Same-origin JPEG-превью первого кадра видео-подложки (серверная генерация через ffmpeg, кеш в Storage). */
export const Route = createFileRoute("/api/overlays/thumbnail")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleOverlayThumbnail } = await import("@/lib/overlay-poster.server");
        return handleOverlayThumbnail(request);
      },
    },
  },
});
