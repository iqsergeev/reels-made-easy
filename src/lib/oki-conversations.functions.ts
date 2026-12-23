import { HELP_ANSWER_TEXT_MAX } from "./chat-help-turns";
/** Несколько чатов OKI: серверные функции для бокового меню и чата (логика - oki-conversations.server.ts). */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createOkiConversationFor,
  deleteOkiConversationFor,
  listOkiConversationsFor,
  loadVideoStudioConversationFor,
  openOkiConversationFor,
  RENAME_TITLE_MAX,
  renameOkiConversationFor,
  saveOkiWorkshopTurnWithChatFor,
  saveOkiPodlozhkaStateFor,
  type OkiWorkshopTurnResult,
  saveVideoStudioConversationFor,
  type LoadVideoStudioConversationResult,
  type OkiConversationsList,
  type SaveVideoStudioConversationResult,
} from "./oki-conversations.server";
import type { VideoChatEntry } from "./video-chat-turns";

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

/** Переименовать свой диалог в «Твои чаты»: сервер проверяет владельца (id и user_id). */
export const renameOkiConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        title: z
          .string()
          .transform((v) => v.replace(/\s+/g, " ").trim())
          .pipe(z.string().min(1).max(RENAME_TITLE_MAX)),
      })
      .parse(data),
  )
  .handler(
    async ({ data, context }): Promise<OkiConversationsList & { renamed: boolean }> =>
      renameOkiConversationFor(context.userId, data.id, data.title),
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
      conversationId: z.string().uuid().nullish(),
      title: z.string().max(200).optional(),
      draftId: z.string().uuid(),
      id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
      at: z.number().int().positive(),
      user: z.string().trim().min(1).max(500),
    }).parse(data),
  )
  .handler(async ({ data, context }): Promise<OkiWorkshopTurnResult> =>
    saveOkiWorkshopTurnWithChatFor(context.userId, data));

const videoSlotRefSchema = z.object({
  name: z.string().max(200),
  ref: z.string().max(1500),
});

const videoChatEntrySchema = z.object({
  id: z.string().min(1).max(100),
  user: z.string().min(1).max(2000),
  reply: z.string().max(500),
  prompt: z.string().max(4000),
  settings: z.object({
    model: z.string().min(1).max(80),
    duration: z.number().int().min(1).max(120),
    aspect: z.string().min(1).max(20),
    quality: z.string().min(1).max(20),
    sound: z.boolean(),
  }),
  refs: z.record(z.string(), videoSlotRefSchema).optional().default({}),
  state: z.enum(["draft", "sent"]),
  itemId: z.string().max(120).optional(),
  videoUrl: z.string().max(2000).optional(),
  status: z.enum(["queued", "processing", "ready", "failed"]).optional(),
  error: z.string().max(300).optional(),
});

/** Сохранить шаг чата «Видео с подложкой» (создаёт чат в «Мои чаты», если его ещё нет). */
export const saveOkiPodlozhkaState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      conversationId: z.string().uuid().nullish(),
      id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
      at: z.number().int().positive(),
      user: z.string().trim().min(1).max(500),
      title: z.string().max(200).optional(),
      answerText: z.string().max(HELP_ANSWER_TEXT_MAX).optional(),
      state: z.record(z.string(), z.unknown()),
    }).parse(data),
  )
  .handler(async ({ data, context }): Promise<OkiWorkshopTurnResult> => saveOkiPodlozhkaStateFor(context.userId, data));

/** Сохранить или обновить чат «Видео с нейросетями» в общем списке чатов. */
export const saveVideoStudioConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable().optional(),
        title: z.string().max(80).optional(),
        entries: z.array(videoChatEntrySchema).min(1).max(50),
      })
      .parse(data),
  )
  .handler(
    async ({ data, context }): Promise<SaveVideoStudioConversationResult> =>
      saveVideoStudioConversationFor(context.userId, {
        id: data.id ?? null,
        ...(data.title !== undefined ? { title: data.title } : {}),
        entries: data.entries as VideoChatEntry[],
      }),
  );

/** Загрузить сохранённый чат «Видео с нейросетями» для продолжения диалога. */
export const loadVideoStudioConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(
    async ({ data, context }): Promise<LoadVideoStudioConversationResult> =>
      loadVideoStudioConversationFor(context.userId, data.id),
  );
