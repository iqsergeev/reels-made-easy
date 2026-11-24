import { createFileRoute } from "@tanstack/react-router";

/**
 * Вход для хука писем авторизации Lovable Cloud.
 * Путь, который агент Lovable уже искал: src/routes/lovable + шаблоны в src/lib/email-templates.
 */
export const Route = createFileRoute("/lovable/auth-email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleAuthEmail } = await import("@/lib/email-templates/handler");
        return handleAuthEmail(request);
      },
    },
  },
});
