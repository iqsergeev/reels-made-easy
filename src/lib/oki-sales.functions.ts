/** Контекст мягкой продажи OKI для карточки в кабинете: тариф и то, что человек сам рассказал в распаковке. */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { EMPTY_SALES_CONTEXT, type SalesContext } from "./oki-sales";

export const getOkiSalesContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SalesContext> => {
    try {
      const { loadSalesContext } = await import("./oki-sales.server");
      return await loadSalesContext(context.userId);
    } catch {
      return { ...EMPTY_SALES_CONTEXT, userId: context.userId };
    }
  });
