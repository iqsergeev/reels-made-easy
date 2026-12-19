import { createFileRoute } from "@tanstack/react-router";
import {
  SUPPORT_START_REPLY,
  isAllowedAttachmentMimeType,
  type SupportAttachment,
} from "@/lib/support";

const BODY_MAX = 256 * 1024;

type TelegramPhotoSize = {
  file_id?: string;
  file_size?: number;
  width?: number;
  height?: number;
};

type TelegramDocument = {
  file_id?: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
};

type TelegramMessage = {
  chat?: { id?: number };
  from?: { username?: string };
  text?: string;
  caption?: string;
  photo?: TelegramPhotoSize[];
  document?: TelegramDocument;
};

type TelegramSupportUpdate = {
  update_id?: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
};

/** Вебхук Telegram-бота поддержки @xReels_support_bot (текст + скриншоты). */
export const Route = createFileRoute("/api/telegram/support-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const {
            downloadAndStoreTelegramPhoto,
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

          // Поддержка скриншотов (photo или image document) из Telegram
          const attachments: SupportAttachment[] = [];
          const largestPhoto = Array.isArray(msg?.photo) && msg.photo.length > 0
            ? msg.photo[msg.photo.length - 1]
            : null;
          if (typeof chatId === "number" && Number.isFinite(chatId)) {
            if (largestPhoto?.file_id) {
              const stored = await downloadAndStoreTelegramPhoto({
                botToken,
                chatId,
                fileId: largestPhoto.file_id,
                fileName: "telegram-screenshot.jpg",
                caption: msg?.caption ?? null,
              });
              if (stored) attachments.push(stored);
            } else if (
              msg?.document?.file_id &&
              msg.document.mime_type &&
              isAllowedAttachmentMimeType(msg.document.mime_type)
            ) {
              const stored = await downloadAndStoreTelegramPhoto({
                botToken,
                chatId,
                fileId: msg.document.file_id,
                fileName: msg.document.file_name ?? "telegram-screenshot.png",
                caption: msg?.caption ?? null,
              });
              if (stored) attachments.push(stored);
            }
          }

          if (typeof chatId !== "number" || !Number.isFinite(chatId) || (!text && attachments.length === 0)) {
            return Response.json({ ok: true, ignored: true });
          }

          if (/^\/start(?:@\w+)?(?:\s|$)/i.test(text)) {
            await sendTelegramSupportMessage(botToken, chatId, SUPPORT_START_REPLY);
            return Response.json({ ok: true, command: "start" });
          }

          const result = await handleSupportMessage({
            source: "telegram",
            text,
            attachments,
            telegramChatId: chatId,
            telegramUsername: msg?.from?.username ?? null,
          });

          const ticketPrefix = result.ticketNumber ? `Тикет #${result.ticketNumber}\n\n` : "";
          await sendTelegramSupportMessage(
            botToken,
            chatId,
            `${ticketPrefix}${result.classification.reply}`,
          );
          return Response.json({
            ok: true,
            ticketId: result.ticketId,
            ticketNumber: result.ticketNumber,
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
