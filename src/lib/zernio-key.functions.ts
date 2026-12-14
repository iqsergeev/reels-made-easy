import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { maskZernioKey, ZERNIO_KEY_ERROR_TEXT, type ZernioKeySource } from "./zernio-key";

export type ZernioKeyStatus = {
  /** platform - ключ сайта (владелец), user - свой ключ, none - ключа нет. */
  source: ZernioKeySource;
  /** Маска «sk_••••1234»; сам ключ в браузер не уходит. */
  mask: string | null;
};

/** Статус ключа Zernio: кто платит и маска. */
export const getZernioKeyStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ZernioKeyStatus> => {
    const { zernioKeyStatus } = await import("./zernio-key.server");
    const s = await zernioKeyStatus(context.userId);
    return { source: s.source, mask: maskZernioKey(s.last4) };
  });

/** Сохранить (или заменить) свой ключ: проверяется запросом к Zernio, хранится зашифрованным. */
export const saveZernioKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ key: z.string().max(400) }).parse(d))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; status: ZernioKeyStatus } | { ok: false; error: string }> => {
      const { saveUserZernioKey } = await import("./zernio-key.server");
      const res = await saveUserZernioKey(context.userId, data.key);
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.error === "owner"
              ? "Для твоего аккаунта ключ не нужен: используется ключ сайта."
              : ZERNIO_KEY_ERROR_TEXT[res.error],
        };
      }
      return { ok: true, status: { source: "user", mask: maskZernioKey(res.last4) } };
    },
  );

/** Удалить свой ключ. */
export const removeZernioKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean }> => {
    const { removeUserZernioKey } = await import("./zernio-key.server");
    const { forgetZernioPaid } = await import("./zernio-paid.server");
    forgetZernioPaid(context.userId);
    return removeUserZernioKey(context.userId);
  });

/**
 * Платный ли аккаунт Zernio (есть сохранённая карта) - только по своему ключу.
 * Нужен, чтобы показывать счётчик лимита аккаунтов только платным. Ошибка - false.
 */
export const getZernioPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ paid: boolean }> => {
    try {
      const { userZernioPaid } = await import("./zernio-paid.server");
      return { paid: await userZernioPaid(context.userId) };
    } catch {
      return { paid: false };
    }
  });
