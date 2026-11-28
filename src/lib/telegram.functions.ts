/**
 * Telegram в кабинете: статус, ссылка для подключения и отключение.
 * Пока на сервере нет TELEGRAM_BOT_TOKEN - available=false, и кнопки в чате нет.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type TelegramStatus =
  | { available: false }
  | { available: true; linked: boolean; username: string | null; blocked: boolean; bot: string };

export const getTelegramStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TelegramStatus> => {
    const { telegramConfig } = await import("./telegram/config.server");
    const cfg = telegramConfig();
    if (!cfg) return { available: false };
    try {
      const { adminDb, linkByUser } = await import("./telegram/store.server");
      const link = await linkByUser(await adminDb(), context.userId);
      return {
        available: true,
        linked: Boolean(link),
        username: link?.username ?? null,
        blocked: Boolean(link?.blocked),
        bot: cfg.username,
      };
    } catch {
      return { available: false };
    }
  });

/** Одноразовая ссылка t.me/<бот>?start=<код> на 15 минут. */
export const createTelegramLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({ context }): Promise<{ ok: true; url: string } | { ok: false; error: string }> => {
      const { telegramConfig } = await import("./telegram/config.server");
      const cfg = telegramConfig();
      if (!cfg) return { ok: false, error: "Telegram пока недоступен." };
      const { adminDb, createLinkCode } = await import("./telegram/store.server");
      const { telegramDeepLink } = await import("./telegram/link");
      const code = await createLinkCode(await adminDb(), context.userId);
      if (!code) return { ok: false, error: "Не получилось создать ссылку. Попробуй ещё раз." };
      return { ok: true, url: telegramDeepLink(cfg.username, code) };
    },
  );

export const unlinkTelegram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean }> => {
    const { telegramConfig } = await import("./telegram/config.server");
    const cfg = telegramConfig();
    const { adminDb, linkByUser, unlinkUser } = await import("./telegram/store.server");
    const db = await adminDb();
    const link = cfg ? await linkByUser(db, context.userId) : null;
    const ok = await unlinkUser(db, context.userId);
    if (ok && cfg && link && !link.blocked) {
      const { createTelegramApi, sendTgMessage } = await import("./telegram/api.server");
      await sendTgMessage(createTelegramApi(cfg.token), link.chatId, {
        text: "Бот отключён в кабинете. Подключить снова можно в разделе «Чат».",
      }).catch(() => undefined);
    }
    return { ok };
  });
