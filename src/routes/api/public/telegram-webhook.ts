import { createFileRoute } from "@tanstack/react-router";

/** Вебхук Telegram-бота. Публичный: защита - только X-Telegram-Bot-Api-Secret-Token (выводится из токена). */
export const Route = createFileRoute("/api/public/telegram-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const { telegramConfig } = await import("@/lib/telegram/config.server");
          const { handleTelegramWebhook } = await import("@/lib/telegram/webhook.server");
          const config = telegramConfig();
          const waitUntil = (request as Request & { waitUntil?: (p: Promise<unknown>) => void })
            .waitUntil;
          return await handleTelegramWebhook(request, {
            config,
            waitUntil:
              typeof waitUntil === "function" ? (p) => waitUntil.call(request, p) : undefined,
            firstSeen: async (id) => {
              const { adminDb, firstSeenUpdate } = await import("@/lib/telegram/store.server");
              return firstSeenUpdate(await adminDb(), id);
            },
            process: async (update) => {
              if (!config) return;
              const { createBotDeps, processUpdate } = await import("@/lib/telegram/bot.server");
              await processUpdate(await createBotDeps(config), update);
            },
          });
        } catch {
          // Тело апдейта, токен и заголовки не логируем.
          console.error("telegram webhook failed");
          return new Response("Processing failed", { status: 500 });
        }
      },
    },
  },
});
