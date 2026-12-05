import { createFileRoute } from "@tanstack/react-router";

/**
 * Вход для хука писем авторизации Lovable Cloud.
 * Путь /lovable/email/auth/webhook ждёт платформа писем; шаблоны лежат в src/lib/email-templates.
 */
export const Route = createFileRoute("/lovable/email/auth/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleAuthEmail } = await import("@/lib/email-templates/handler");
        return handleAuthEmail(request);
      },
    },
  },
});
