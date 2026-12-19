import { createFileRoute } from "@tanstack/react-router";
import { SUPPORT_START_REPLY } from "@/lib/support";

const BODY_MAX = 256 * 1024;

type TelegramSupportUpdate = {
  update_id?: number;
  message?: {
    chat?: { id?: number };
    from?: { username?: string };
    text?: string;
    caption?: string;
  };
  edited_message?: {
    chat?: { id?: number };
    from?: { username?: string };
    text?: string;
    caption?: string;
  };
};

/** Вебхук Telegram-бота поддержки @xReels_support_bot. */
export const Route = createFileRoute("/api/telegram/support-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const {
            handleSupportMessage,
            sendTelegramSupportMessage,
            verifyTelegramSecretToken,
          } = await import("@/lib/support.server");

          const botToken = process.env["SUPPORT_BOT_TOKEN"]?.trim() ?? "";
          const expectedSecret = process.env["SUPPORT_BOT_WEBHOOK_SECRET"]?.trim() ?? "";
          if (!botToken || !expectedSecret) {
            return Response.json({ error: "not_configured" }, { status: 503 });
          }

          const suppliedSecret = request.headers.get("x-telegram-bot-api-secret-token");
          if (!verifyTelegramSecretToken(suppliedSecret, expectedSecret)) {
            return Response.json({ error: "unauthorized" }, { status: 401 });
          }

          if (Number(request.headers.get("content-length")) > BODY_MAX) {
            return Response.json({ error: "too_large" }, { status: 413 });
          }

          const rawText = await request.text();
          if (new TextEncoder().encode(rawText).length > BODY_MAX) {
            return Response.json({ error: "too_large" }, { status: 413 });
          }

          let update: TelegramSupportUpdate;
          try {
            update = JSON.parse(rawText) as TelegramSupportUpdate;
          } catch {
            return Response.json({ error: "invalid_json" }, { status: 400 });
          }

          const msg = update.message ?? update.edited_message;
          const chatId = msg?.chat?.id;
          const text = (msg?.text ?? msg?.caption ?? "").trim();

          if (typeof chatId !== "number" || !Number.isFinite(chatId) || !text) {
            return Response.json({ ok: true, ignored: true });
          }

          if (/^\/start(?:@\w+)?(?:\s|$)/i.test(text)) {
            await sendTelegramSupportMessage(botToken, chatId, SUPPORT_START_REPLY);
            return Response.json({ ok: true, command: "start" });
          }

          const result = await handleSupportMessage({
            source: "telegram",
            text,
            telegramChatId: chatId,
            telegramUsername: msg?.from?.username ?? null,
          });

          await sendTelegramSupportMessage(botToken, chatId, result.classification.reply);
          return Response.json({
            ok: true,
            kind: result.classification.kind,
            escalated: result.escalated,
          });
        } catch {
          console.error("[support-tg] webhook failed");
          return Response.json({ error: "internal_error" }, { status: 500 });
        }
      },
    },
  },
});
