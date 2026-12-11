import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OkiMemoryFact } from "./oki-memory";

/** «Что OKI помнит обо мне»: факты из переписки (можно удалить) и то, что OKI видит в профиле и действиях. */
export const getOkiMemory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ facts: OkiMemoryFact[]; derived: string[] }> => {
    const { loadMemoryFacts, loadDerivedMemory } = await import("./oki-memory.server");
    // Факты читаем клиентом человека: RLS отдаёт только его строки.
    const [facts, derived] = await Promise.all([
      loadMemoryFacts(context.userId, context.supabase as never),
      loadDerivedMemory(context.userId),
    ]);
    return { facts, derived };
  });

export const deleteOkiMemoryFact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    // Удаление клиентом человека: RLS не даст удалить чужое.
    const { error } = await (context.supabase as unknown as { from(t: string): any })
      .from("oki_memory")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) {
      console.error("oki memory delete failed", error.code ?? "error");
      return { ok: false, error: "Не получилось удалить. Попробуй ещё раз." };
    }
    (await import("./oki-memory.server")).forgetMemoryCache(context.userId);
    return { ok: true };
  });
