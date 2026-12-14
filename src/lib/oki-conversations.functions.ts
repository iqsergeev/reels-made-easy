/** Несколько чатов OKI: серверные функции для бокового меню и чата (логика - oki-conversations.server.ts). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createOkiConversationFor,
  deleteOkiConversationFor,
  listOkiConversationsFor,
  openOkiConversationFor,
  type OkiConversationsList,
} from "./oki-conversations.server";

export type { OkiConversationItem, OkiConversationsList } from "./oki-conversations.server";

export const listOkiConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OkiConversationsList> => listOkiConversationsFor(context.userId));

export const createOkiConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({ context }): Promise<OkiConversationsList & { created: boolean }> =>
      createOkiConversationFor(context.userId),
  );

export const openOkiConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(
    async ({ data, context }): Promise<OkiConversationsList & { opened: boolean }> =>
      openOkiConversationFor(context.userId, data.id),
  );

/** Удалить свой диалог из «Твои чаты»: сервер проверяет владельца (id и user_id). */
export const deleteOkiConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(
    async ({ data, context }): Promise<OkiConversationsList & { deleted: boolean }> =>
      deleteOkiConversationFor(context.userId, data.id),
  );
