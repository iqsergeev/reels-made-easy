import { createFileRoute } from "@tanstack/react-router";

/** Same-origin JPEG-постер первого кадра видео из «Моего контента» (с кешированием в Storage). */
export const Route = createFileRoute("/api/content/poster")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleContentPoster } = await import("@/lib/content-poster.server");
        return handleContentPoster(request);
      },
    },
  },
});
