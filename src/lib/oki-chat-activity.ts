import { useSyncExternalStore } from "react";
import { storageRef, uploadChatAttachment, type ChatAttachKind } from "@/lib/chat-attachments";
import type { OkiBillingView } from "@/lib/credits";

/** Ключ-заглушка, когда у чата ещё нет серверного conversationId. */
export const DEFAULT_OKI_CHAT_KEY = "__default__";
const UNREAD_STORAGE_KEY = "xreels-oki-unread-ready";

export type ChatActivityKind = "upload" | "reply" | "assembly";

export type ChatPendingUpload = {
  id: string;
  chatId: string;
  name: string;
  kind: ChatAttachKind;
  progress: number;
  preview?: string;
};

export type ChatAttachmentRecord = {
  id: string;
  name: string;
  kind: ChatAttachKind;
  url: string | null;
};

export type ChatActiveTask = {
  id: string;
  kind: ChatActivityKind;
};

export type LiveCreditsSnapshot = {
  balance: number;
  allowance?: number | undefined;
  plan?: "paid" | "free" | "admin" | undefined;
  periodEnd?: string | null | undefined;
  updatedAt: number;
};

export type OkiChatActivitySnapshot = {
  activeChatId: string | null;
  uploadsByChat: Readonly<Record<string, readonly ChatPendingUpload[]>>;
  attachmentsByChat: Readonly<Record<string, readonly ChatAttachmentRecord[]>>;
  uploadErrorByChat: Readonly<Record<string, string>>;
  tasksByChat: Readonly<Record<string, readonly ChatActiveTask[]>>;
  unreadReadyChats: ReadonlySet<string>;
  liveCredits: LiveCreditsSnapshot | null;
};

export type ChatAttachmentUploader = (
  file: File,
  onProgress?: (loaded: number, total: number) => void,
) => Promise<{ path: string; url: string | null }>;

export function normalizeOkiChatKey(chatId: string | null | undefined): string {
  const trimmed = typeof chatId === "string" ? chatId.trim() : "";
  return trimmed || DEFAULT_OKI_CHAT_KEY;
}

function readUnreadFromStorage(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(UNREAD_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === "string" && x.length > 0 && x !== DEFAULT_OKI_CHAT_KEY));
  } catch {
    return new Set();
  }
}

function writeUnreadToStorage(set: ReadonlySet<string>): void {
  if (typeof window === "undefined") return;
  try {
    if (set.size === 0) window.sessionStorage.removeItem(UNREAD_STORAGE_KEY);
    else window.sessionStorage.setItem(UNREAD_STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // Без sessionStorage работаем только в памяти вкладки.
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();

let state: OkiChatActivitySnapshot = {
  activeChatId: null,
  uploadsByChat: {},
  attachmentsByChat: {},
  uploadErrorByChat: {},
  tasksByChat: {},
  unreadReadyChats: readUnreadFromStorage(),
  liveCredits: null,
};

function emit(next: OkiChatActivitySnapshot): void {
  state = next;
  for (const fn of listeners) fn();
}

export function subscribeOkiChatActivity(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getOkiChatActivitySnapshot(): OkiChatActivitySnapshot {
  return state;
}

export function useOkiChatActivity(): OkiChatActivitySnapshot {
  return useSyncExternalStore(
    subscribeOkiChatActivity,
    getOkiChatActivitySnapshot,
    getOkiChatActivitySnapshot,
  );
}

/**
 * Запоминает, какой чат OKI сейчас открыт у пользователя.
 * Открытие чата сразу снимает с него синюю точку «готово».
 */
export function setActiveOkiChat(chatId: string | null | undefined): void {
  const nextActive = typeof chatId === "string" && chatId.trim() ? chatId.trim() : null;
  const shouldClearUnread = nextActive !== null && state.unreadReadyChats.has(nextActive);
  if (state.activeChatId === nextActive && !shouldClearUnread) return;
  let unreadReadyChats = state.unreadReadyChats;
  if (shouldClearUnread && nextActive) {
    const copy = new Set(unreadReadyChats);
    copy.delete(nextActive);
    writeUnreadToStorage(copy);
    unreadReadyChats = copy;
  }
  emit({ ...state, activeChatId: nextActive, unreadReadyChats });
}

/** Снять синюю точку «готово» с конкретного чата (например, сразу при клике в списке). */
export function clearChatUnreadReady(chatId: string | null | undefined): void {
  const key = normalizeOkiChatKey(chatId);
  if (key === DEFAULT_OKI_CHAT_KEY || !state.unreadReadyChats.has(key)) return;
  const copy = new Set(state.unreadReadyChats);
  copy.delete(key);
  writeUnreadToStorage(copy);
  emit({ ...state, unreadReadyChats: copy });
}

function markUnreadIfInactive(key: string): ReadonlySet<string> {
  if (key === DEFAULT_OKI_CHAT_KEY || state.activeChatId === key) return state.unreadReadyChats;
  if (state.unreadReadyChats.has(key)) return state.unreadReadyChats;
  const copy = new Set(state.unreadReadyChats);
  copy.add(key);
  writeUnreadToStorage(copy);
  return copy;
}

/** Зафиксировать начало фоновой задачи в чате (генерация ответа OKI, сборка ролика, загрузка). */
export function beginChatTask(
  chatId: string | null | undefined,
  taskId: string,
  kind: ChatActivityKind,
): void {
  const key = normalizeOkiChatKey(chatId);
  const current = state.tasksByChat[key] ?? [];
  if (current.some((t) => t.id === taskId)) return;
  emit({
    ...state,
    tasksByChat: {
      ...state.tasksByChat,
      [key]: [...current, { id: taskId, kind }],
    },
  });
}

/** Завершить фоновую задачу в чате. Если пользователь сейчас в другом чате - ставит синюю точку. */
export function finishChatTask(
  chatId: string | null | undefined,
  taskId: string,
  options?: { markUnreadIfInactive?: boolean },
): void {
  const key = normalizeOkiChatKey(chatId);
  const current = state.tasksByChat[key] ?? [];
  const hadTask = current.some((t) => t.id === taskId);
  const nextList = hadTask ? current.filter((t) => t.id !== taskId) : current;
  const nextTasks = { ...state.tasksByChat };
  if (nextList.length > 0) nextTasks[key] = nextList;
  else delete nextTasks[key];

  const unreadReadyChats =
    options?.markUnreadIfInactive === false ? state.unreadReadyChats : markUnreadIfInactive(key);

  if (!hadTask && unreadReadyChats === state.unreadReadyChats) return;
  emit({
    ...state,
    tasksByChat: nextTasks,
    unreadReadyChats,
  });
}

/** Добавить готовое вложение в черновик конкретного чата. */
export function addChatAttachment(
  chatId: string | null | undefined,
  item: ChatAttachmentRecord,
): void {
  const key = normalizeOkiChatKey(chatId);
  const current = state.attachmentsByChat[key] ?? [];
  emit({
    ...state,
    attachmentsByChat: {
      ...state.attachmentsByChat,
      [key]: [...current, item],
    },
  });
}

/** Удалить одно вложение из черновика конкретного чата. */
export function removeChatAttachment(chatId: string | null | undefined, id: string): void {
  const key = normalizeOkiChatKey(chatId);
  const current = state.attachmentsByChat[key];
  if (!current) return;
  const nextList = current.filter((x) => x.id !== id);
  const nextMap = { ...state.attachmentsByChat };
  if (nextList.length > 0) nextMap[key] = nextList;
  else delete nextMap[key];
  emit({ ...state, attachmentsByChat: nextMap });
}

/** Очистить вложения конкретного чата (например, после отправки сообщения). */
export function clearChatAttachments(chatId: string | null | undefined): void {
  const key = normalizeOkiChatKey(chatId);
  if (!state.attachmentsByChat[key]) return;
  const nextMap = { ...state.attachmentsByChat };
  delete nextMap[key];
  emit({ ...state, attachmentsByChat: nextMap });
}

/** Очистить ошибку загрузки для конкретного чата. */
export function clearChatUploadError(chatId: string | null | undefined): void {
  const key = normalizeOkiChatKey(chatId);
  if (!(key in state.uploadErrorByChat)) return;
  const nextMap = { ...state.uploadErrorByChat };
  delete nextMap[key];
  emit({ ...state, uploadErrorByChat: nextMap });
}

/** Установить ошибку валидации/загрузки для конкретного чата. */
export function setChatUploadError(chatId: string | null | undefined, message: string): void {
  const key = normalizeOkiChatKey(chatId);
  if (state.uploadErrorByChat[key] === message) return;
  emit({
    ...state,
    uploadErrorByChat: {
      ...state.uploadErrorByChat,
      [key]: message,
    },
  });
}

/**
 * Запускает загрузку файла в модульном сторе, привязанную к chatId.
 * Переключение на другой чат или размонтирование компонента не прерывает загрузку:
 * прогресс продолжает обновляться, готовый файл сохраняется в черновике этого чата,
 * а если пользователь ушёл в другой чат - рядом с этим чатом загорается синяя точка.
 */
export async function startChatAttachmentUpload(params: {
  chatId: string | null | undefined;
  file: File;
  kind: ChatAttachKind;
  errorMessage: string;
  uploader?: ChatAttachmentUploader;
  onComplete?: (item: ChatAttachmentRecord) => void;
}): Promise<ChatAttachmentRecord | null> {
  const { file, kind, errorMessage, onComplete } = params;
  const uploader = params.uploader ?? uploadChatAttachment;
  const key = normalizeOkiChatKey(params.chatId);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const preview =
    kind === "image" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(file)
      : undefined;

  const nextErrorMap = { ...state.uploadErrorByChat };
  delete nextErrorMap[key];

  emit({
    ...state,
    uploadErrorByChat: nextErrorMap,
    uploadsByChat: {
      ...state.uploadsByChat,
      [key]: [
        ...(state.uploadsByChat[key] ?? []),
        { id, chatId: key, name: file.name, kind, progress: 0, ...(preview ? { preview } : {}) },
      ],
    },
  });

  try {
    const res = await uploader(file, (loaded, total) => {
      const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((loaded / total) * 100))) : 0;
      const list = state.uploadsByChat[key];
      if (!list) return;
      const existing = list.find((x) => x.id === id);
      if (!existing || existing.progress === pct) return;
      emit({
        ...state,
        uploadsByChat: {
          ...state.uploadsByChat,
          [key]: list.map((x) => (x.id === id ? { ...x, progress: pct } : x)),
        },
      });
    });

    const item: ChatAttachmentRecord = {
      id,
      name: file.name,
      kind,
      url: res.path ? storageRef(res.path) : res.url,
    };

    const remainingUploads = (state.uploadsByChat[key] ?? []).filter((x) => x.id !== id);
    const nextUploads = { ...state.uploadsByChat };
    if (remainingUploads.length > 0) nextUploads[key] = remainingUploads;
    else delete nextUploads[key];

    const unreadReadyChats = markUnreadIfInactive(key);

    emit({
      ...state,
      uploadsByChat: nextUploads,
      attachmentsByChat: onComplete
        ? state.attachmentsByChat
        : {
            ...state.attachmentsByChat,
            [key]: [...(state.attachmentsByChat[key] ?? []), item],
          },
      unreadReadyChats,
    });

    onComplete?.(item);
    return item;
  } catch {
    const remainingUploads = (state.uploadsByChat[key] ?? []).filter((x) => x.id !== id);
    const nextUploads = { ...state.uploadsByChat };
    if (remainingUploads.length > 0) nextUploads[key] = remainingUploads;
    else delete nextUploads[key];

    emit({
      ...state,
      uploadsByChat: nextUploads,
      uploadErrorByChat: {
        ...state.uploadErrorByChat,
        [key]: errorMessage,
      },
    });
    return null;
  } finally {
    if (preview && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(preview);
    }
  }
}

/** Обновить общий живой баланс кредитов пользователя (синхронизируется между всеми чатами). */
export function updateLiveCredits(next: {
  balance: number;
  allowance?: number | undefined;
  plan?: "paid" | "free" | "admin" | undefined;
  periodEnd?: string | null | undefined;
}): void {
  if (typeof next.balance !== "number" || !Number.isFinite(next.balance)) return;
  const prev = state.liveCredits;
  const merged: LiveCreditsSnapshot = {
    balance: Math.max(0, Math.floor(next.balance)),
    allowance:
      typeof next.allowance === "number" && next.allowance > 0
        ? next.allowance
        : prev?.allowance,
    plan: next.plan ?? prev?.plan,
    periodEnd: next.periodEnd !== undefined ? next.periodEnd : prev?.periodEnd,
    updatedAt: Date.now(),
  };
  if (
    prev &&
    prev.balance === merged.balance &&
    prev.allowance === merged.allowance &&
    prev.plan === merged.plan &&
    prev.periodEnd === merged.periodEnd
  ) {
    return;
  }
  emit({ ...state, liveCredits: merged });
}

/** Вытащить актуальный баланс кредитов из биллинга ответа OKI (админа и пустой баланс не трогаем). */
export function updateLiveCreditsFromBilling(billing: OkiBillingView | null | undefined): void {
  if (!billing) return;
  if (billing.admin || billing.plan === "admin") return;
  if (billing.balance === null || billing.balance === undefined) return;
  updateLiveCredits({
    balance: billing.balance,
    allowance: billing.allowance,
    plan: billing.plan,
    periodEnd: billing.periodEnd,
  });
}

/**
 * Для последнего ответа с биллингом в чате подставляет актуальный живой остаток кредитов,
 * чтобы при возвращении в старый чат не показывался устаревший остаток из истории.
 */
export function resolveTurnBilling(
  billing: OkiBillingView,
  liveCredits: LiveCreditsSnapshot | null,
  isLatestBilledTurn: boolean,
): OkiBillingView {
  if (!isLatestBilledTurn || !liveCredits) return billing;
  if (billing.admin || billing.plan === "admin") return billing;
  return {
    ...billing,
    balance: liveCredits.balance,
    ...(typeof liveCredits.allowance === "number" && liveCredits.allowance > 0
      ? { allowance: liveCredits.allowance }
      : {}),
    ...(liveCredits.plan && liveCredits.plan !== "admin" ? { plan: liveCredits.plan } : {}),
    ...(liveCredits.periodEnd !== undefined ? { periodEnd: liveCredits.periodEnd } : {}),
  };
}

export function getChatPendingUploads(
  snapshot: OkiChatActivitySnapshot,
  chatId: string | null | undefined,
): readonly ChatPendingUpload[] {
  return snapshot.uploadsByChat[normalizeOkiChatKey(chatId)] ?? [];
}

export function getChatAttachments(
  snapshot: OkiChatActivitySnapshot,
  chatId: string | null | undefined,
): readonly ChatAttachmentRecord[] {
  return snapshot.attachmentsByChat[normalizeOkiChatKey(chatId)] ?? [];
}

export function getChatUploadError(
  snapshot: OkiChatActivitySnapshot,
  chatId: string | null | undefined,
): string | null {
  return snapshot.uploadErrorByChat[normalizeOkiChatKey(chatId)] ?? null;
}

/** В чате сейчас идёт загрузка файла, генерация ответа OKI или сборка ролика. */
export function isChatBusy(
  snapshot: OkiChatActivitySnapshot,
  chatId: string | null | undefined,
): boolean {
  const key = normalizeOkiChatKey(chatId);
  return (snapshot.uploadsByChat[key]?.length ?? 0) > 0 || (snapshot.tasksByChat[key]?.length ?? 0) > 0;
}

/** В чате завершилось фоновое действие, пока пользователь был в другом чате, и он ещё не заходил. */
export function hasChatUnreadReady(
  snapshot: OkiChatActivitySnapshot,
  chatId: string | null | undefined,
): boolean {
  const key = normalizeOkiChatKey(chatId);
  if (key === DEFAULT_OKI_CHAT_KEY) return false;
  if (isChatBusy(snapshot, key)) return false;
  return snapshot.unreadReadyChats.has(key);
}

/** Есть ли хотя бы один готовый непрочитанный чат, кроме открытого сейчас (точка на кнопке меню). */
export function hasAnyUnreadReady(snapshot: OkiChatActivitySnapshot): boolean {
  const active = snapshot.activeChatId == null ? null : normalizeOkiChatKey(snapshot.activeChatId);
  for (const key of snapshot.unreadReadyChats) {
    if (key === active) continue;
    if (hasChatUnreadReady(snapshot, key)) return true;
  }
  return false;
}

/** Сброс состояния стора для юнит-тестов. */
export function resetOkiChatActivityForTests(): void {
  writeUnreadToStorage(new Set());
  emit({
    activeChatId: null,
    uploadsByChat: {},
    attachmentsByChat: {},
    uploadErrorByChat: {},
    tasksByChat: {},
    unreadReadyChats: new Set(),
    liveCredits: null,
  });
}
