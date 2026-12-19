import { createFileRoute } from "@tanstack/react-router";
import { SUPPORT_ATTACHMENT_MAX_BYTES } from "@/lib/support";

/** Загрузка скриншота для тикета поддержки xreels.one (PNG / JPEG / WebP, до 5 МБ). */
export const Route = createFileRoute("/api/support/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const contentLength = Number(request.headers.get("content-length") ?? "0");
        if (Number.isFinite(contentLength) && contentLength > SUPPORT_ATTACHMENT_MAX_BYTES + 256 * 1024) {
          return Response.json({ error: "too_large" }, { status: 413 });
        }

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return Response.json({ error: "invalid_form_data" }, { status: 400 });
        }

        const file = form.get("file");
        if (!(file instanceof File)) {
          return Response.json({ error: "missing_file" }, { status: 400 });
        }
        if (file.size <= 0) {
          return Response.json({ error: "empty_file" }, { status: 400 });
        }
        if (file.size > SUPPORT_ATTACHMENT_MAX_BYTES) {
          return Response.json({ error: "too_large" }, { status: 413 });
        }

        const captionRaw = form.get("caption");
        const caption = typeof captionRaw === "string" ? captionRaw.trim().slice(0, 240) : null;
        const bytes = new Uint8Array(await file.arrayBuffer());

        const { uploadSupportScreenshot } = await import("@/lib/support.server");
        const uploaded = await uploadSupportScreenshot({
          ownerPrefix: auth.userId,
          bytes,
          declaredMimeType: file.type,
          fileName: file.name || "screenshot.png",
          caption,
        });

        if (!uploaded.ok) {
          const status =
            uploaded.error === "too_large"
              ? 413
              : uploaded.error === "upload_failed"
                ? 500
                : 400;
          return Response.json({ error: uploaded.error }, { status });
        }

        return Response.json(
          { ok: true, attachment: uploaded.attachment },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
