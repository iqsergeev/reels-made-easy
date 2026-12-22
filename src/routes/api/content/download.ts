import { createFileRoute } from "@tanstack/react-router";

/** Same-origin скачивание видео и картинок из «Моего контента» с Content-Disposition: attachment. */
export const Route = createFileRoute("/api/content/download")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleContentDownload } = await import("@/lib/content-download.server");
        return handleContentDownload(request);
      },
    },
  },
});
