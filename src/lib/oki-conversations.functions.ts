/** Несколько чатов OKI: серверные функции для бокового меню и чата (логика - oki-conversations.server.ts). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createOkiConversationFor,
  deleteOkiConversationFor,
  listOkiConversationsFor,
  openOkiConversationFor,
  saveOkiWorkshopTurnFor,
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

/** Сохранить только id канонической заготовки, без ссылки на хранилище. */
export const saveOkiWorkshopTurn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      conversationId: z.string().uuid(),
      draftId: z.string().uuid(),
      id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
      at: z.number().int().positive(),
      user: z.string().trim().min(1).max(500),
    }).parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => ({
    ok: await saveOkiWorkshopTurnFor(context.userId, data),
  }));
