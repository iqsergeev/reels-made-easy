import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const uuidSchema = z.string().uuid();

export type LavaBindingKind = "subscription" | "credit_topup" | "addon";

export type ResolvedLavaBinding = {
  userId: string;
  email: string;
};

/**
 * Сохраняет связку invoice_id -> user_id + account_email сразу после создания счёта Lava.top.
 * Best-effort: ошибка записи не должна блокировать переход пользователя к оплате.
 */
export async function saveLavaCheckoutBinding(
  admin: SupabaseClient,
  input: {
    invoiceId: string | null | undefined;
    userId: string;
    accountEmail: string;
    kind?: LavaBindingKind;
  },
): Promise<boolean> {
  const invoiceId = input.invoiceId?.trim();
  const email = input.accountEmail.trim().toLowerCase();
  if (!invoiceId || !uuidSchema.safeParse(invoiceId).success || !email) return false;
  try {
    const { error } = await (admin as unknown as {
      from: (table: string) => {
        upsert: (
          row: Record<string, unknown>,
          opts?: { onConflict?: string },
        ) => Promise<{ error: { code?: string; message?: string } | null }>;
      };
    })
      .from("lava_checkout_bindings")
      .upsert(
        {
          invoice_id: invoiceId,
          user_id: input.userId,
          account_email: email,
          kind: input.kind ?? "subscription",
        },
        { onConflict: "invoice_id" },
      );
    if (error) {
      if (error.code !== "42P01" && error.code !== "PGRST205") {
        console.warn("lava_checkout_bindings upsert failed:", error.code ?? error.message);
      }
      return false;
    }
    return true;
  } catch (e) {
    console.warn("lava_checkout_bindings upsert error:", e instanceof Error ? e.message : e);
    return false;
  }
}

/**
 * Находит аккаунт регистрации по contractId / parentContractId из вебхука Lava.top.
 * Сначала проверяет точный contractId, затем parentContractId (для продлений подписки).
 * Если пользователь менял почту, берёт актуальную почту из auth.users по user_id.
 */
export async function resolveLavaBindingEmail(
  admin: SupabaseClient,
  contractIds: Array<string | null | undefined>,
): Promise<ResolvedLavaBinding | null> {
  const ordered = Array.from(
    new Set(
      contractIds
        .map((id) => id?.trim())
        .filter((id): id is string => Boolean(id && uuidSchema.safeParse(id).success)),
    ),
  );
  if (ordered.length === 0) return null;

  try {
    const { data, error } = await (admin as unknown as {
      from: (table: string) => {
        select: (cols: string) => {
          in: (
            col: string,
            vals: string[],
          ) => Promise<{
            data: Array<{ invoice_id: string; user_id: string; account_email: string }> | null;
            error: { code?: string; message?: string } | null;
          }>;
        };
      };
    })
      .from("lava_checkout_bindings")
      .select("invoice_id, user_id, account_email")
      .in("invoice_id", ordered);

    if (error) {
      if (error.code !== "42P01" && error.code !== "PGRST205") {
        console.warn("lava_checkout_bindings lookup failed:", error.code ?? error.message);
      }
      return null;
    }
    if (!data || data.length === 0) return null;

    const byId = new Map(data.map((row) => [row.invoice_id.toLowerCase(), row]));
    const matched = ordered.map((id) => byId.get(id.toLowerCase())).find(Boolean);
    if (!matched) return null;

    // Берём актуальную почту пользователя из auth.users на случай смены email.
    try {
      const { data: userRes } = await admin.auth.admin.getUserById(matched.user_id);
      const currentEmail = userRes.user?.email?.trim();
      if (currentEmail) return { userId: matched.user_id, email: currentEmail };
    } catch {
      // Фолбэк на сохранённый account_email.
    }
    return { userId: matched.user_id, email: matched.account_email };
  } catch (e) {
    console.warn("lava_checkout_bindings lookup error:", e instanceof Error ? e.message : e);
    return null;
  }
}
