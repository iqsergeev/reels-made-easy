import { afterEach, describe, expect, it } from "vitest";
import {
  beginChatTask,
  clearChatAttachments,
  clearChatUnreadReady,
  finishChatTask,
  getChatAttachments,
  getChatPendingUploads,
  getChatUploadError,
  getOkiChatActivitySnapshot,
  hasAnyUnreadReady,
  hasChatUnreadReady,
  isChatBusy,
  removeChatAttachment,
  resetOkiChatActivityForTests,
  resolveTurnBilling,
  setActiveOkiChat,
  startChatAttachmentUpload,
  updateLiveCredits,
  updateLiveCreditsFromBilling,
} from "./oki-chat-activity";
import { okiBillingLine } from "./credits";

afterEach(() => {
  resetOkiChatActivityForTests();
});

describe("oki-chat-activity", () => {
  it("сохраняет фоновую загрузку видео при переключении на другой чат и ставит синюю точку по завершении", async () => {
    setActiveOkiChat("chat-a");

    let emitProgress: ((loaded: number, total: number) => void) | undefined;
    let resolveUpload!: (res: { path: string; url: string | null }) => void;
    const uploadPromise = new Promise<{ path: string; url: string | null }>((resolve) => {
      resolveUpload = resolve;
    });

    const file = new File(["video-bytes"], "IMG_4833.mov", { type: "video/quicktime" });
    const run = startChatAttachmentUpload({
      chatId: "chat-a",
      file,
      kind: "video",
      errorMessage: "Не удалось загрузить",
      uploader: (_f, onProgress) => {
        emitProgress = onProgress;
        return uploadPromise;
      },
    });

    // Пользователь ушёл в chat-b, пока видео грузится в chat-a.
    setActiveOkiChat("chat-b");
    emitProgress?.(45, 100);

    let snap = getOkiChatActivitySnapshot();
    expect(isChatBusy(snap, "chat-a")).toBe(true);
    expect(isChatBusy(snap, "chat-b")).toBe(false);
    expect(getChatPendingUploads(snap, "chat-a")).toHaveLength(1);
    expect(getChatPendingUploads(snap, "chat-a")[0]?.progress).toBe(45);
    expect(getChatPendingUploads(snap, "chat-b")).toHaveLength(0);
    expect(hasChatUnreadReady(snap, "chat-a")).toBe(false);

    // Загрузка завершилась в фоне, пока пользователь всё ещё в chat-b.
    resolveUpload({ path: "u1/chat/IMG_4833.mov", url: "https://example.com/signed.mov" });
    const done = await run;
    expect(done?.name).toBe("IMG_4833.mov");
    expect(done?.url).toBe("storage://chat-attachments/u1/chat/IMG_4833.mov");

    snap = getOkiChatActivitySnapshot();
    expect(isChatBusy(snap, "chat-a")).toBe(false);
    expect(hasChatUnreadReady(snap, "chat-a")).toBe(true);
    expect(hasChatUnreadReady(snap, "chat-b")).toBe(false);
    // Точка на кнопке меню видна, пока есть готовый чат кроме открытого.
    expect(hasAnyUnreadReady(snap)).toBe(true);

    // Возвращаемся в chat-a: синяя точка пропадает, а готовый файл ждёт в черновике.
    setActiveOkiChat("chat-a");
    snap = getOkiChatActivitySnapshot();
    expect(hasChatUnreadReady(snap, "chat-a")).toBe(false);
    expect(hasAnyUnreadReady(snap)).toBe(false);
    expect(getChatAttachments(snap, "chat-a")).toHaveLength(1);
    expect(getChatAttachments(snap, "chat-a")[0]?.name).toBe("IMG_4833.mov");
    expect(getChatAttachments(snap, "chat-b")).toHaveLength(0);

    // Удаление и очистка вложений работают точечно по chatId.
    removeChatAttachment("chat-a", done!.id);
    expect(getChatAttachments(getOkiChatActivitySnapshot(), "chat-a")).toHaveLength(0);
  });

  it("не ставит синюю точку, если загрузка или генерация завершились в текущем активном чате", async () => {
    setActiveOkiChat("chat-a");

    beginChatTask("chat-a", "reply-1", "reply");
    expect(isChatBusy(getOkiChatActivitySnapshot(), "chat-a")).toBe(true);

    finishChatTask("chat-a", "reply-1");
    const snap = getOkiChatActivitySnapshot();
    expect(isChatBusy(snap, "chat-a")).toBe(false);
    expect(hasChatUnreadReady(snap, "chat-a")).toBe(false);

    const file = new File(["img"], "photo.jpg", { type: "image/jpeg" });
    await startChatAttachmentUpload({
      chatId: "chat-a",
      file,
      kind: "image",
      errorMessage: "Ошибка",
      uploader: async () => ({ path: "u1/chat/photo.jpg", url: null }),
    });
    expect(hasChatUnreadReady(getOkiChatActivitySnapshot(), "chat-a")).toBe(false);
    clearChatAttachments("chat-a");
  });

  it("ставит синюю точку при завершении генерации в неактивном чате и снимает при открытии", () => {
    setActiveOkiChat("chat-a");
    beginChatTask("chat-a", "turn-1", "reply");

    // Переключились в chat-b до завершения ответа.
    setActiveOkiChat("chat-b");
    expect(isChatBusy(getOkiChatActivitySnapshot(), "chat-a")).toBe(true);
    expect(hasChatUnreadReady(getOkiChatActivitySnapshot(), "chat-a")).toBe(false);

    // Ответ в chat-a дошёл.
    finishChatTask("chat-a", "turn-1");
    expect(isChatBusy(getOkiChatActivitySnapshot(), "chat-a")).toBe(false);
    expect(hasChatUnreadReady(getOkiChatActivitySnapshot(), "chat-a")).toBe(true);

    // Клик по chat-a снимает точку.
    clearChatUnreadReady("chat-a");
    expect(hasChatUnreadReady(getOkiChatActivitySnapshot(), "chat-a")).toBe(false);
  });

  it("фиксирует ошибку загрузки только для своего чата и не ставит синюю точку", async () => {
    setActiveOkiChat("chat-a");
    const file = new File(["bad"], "broken.mov", { type: "video/quicktime" });

    const run = startChatAttachmentUpload({
      chatId: "chat-a",
      file,
      kind: "video",
      errorMessage: "Не удалось загрузить файл",
      uploader: async () => {
        setActiveOkiChat("chat-b");
        throw new Error("network");
      },
    });

    expect(await run).toBeNull();
    const snap = getOkiChatActivitySnapshot();
    expect(isChatBusy(snap, "chat-a")).toBe(false);
    expect(hasChatUnreadReady(snap, "chat-a")).toBe(false);
    expect(getChatUploadError(snap, "chat-a")).toBe("Не удалось загрузить файл");
    expect(getChatUploadError(snap, "chat-b")).toBeNull();
  });

  it("протягивает актуальный баланс кредитов в старые чаты после трат в другом чате", () => {
    const staleChatABilling = {
      credits: 10,
      balance: 89,
      plan: "free" as const,
      allowance: 100,
    };

    // Пока живого баланса нет - остаётся значение из сообщения.
    expect(
      okiBillingLine(resolveTurnBilling(staleChatABilling, getOkiChatActivitySnapshot().liveCredits, true)),
    ).toBe("Списано 10 кредитов · Демо-доступ · Осталось 89 из 100 кредитов");

    // В chat-b потратили токены - сервер вернул новый остаток 78 из 100.
    updateLiveCreditsFromBilling({
      credits: 11,
      balance: 78,
      plan: "free",
      allowance: 100,
    });

    const live = getOkiChatActivitySnapshot().liveCredits;
    expect(live?.balance).toBe(78);

    // В chat-a последний ответ теперь показывает живой остаток 78 из 100.
    expect(okiBillingLine(resolveTurnBilling(staleChatABilling, live, true))).toBe(
      "Списано 10 кредитов · Демо-доступ · Осталось 78 из 100 кредитов",
    );

    // Более ранние ответы в ленте сохраняют исторический остаток.
    expect(okiBillingLine(resolveTurnBilling(staleChatABilling, live, false))).toBe(
      "Списано 10 кредитов · Демо-доступ · Осталось 89 из 100 кредитов",
    );

    // Админская строка не перезаписывается.
    const adminBilling = {
      credits: 0,
      balance: 100,
      admin: true as const,
      plan: "admin" as const,
      allowance: 100,
    };
    expect(okiBillingLine(resolveTurnBilling(adminBilling, live, true))).toBe(
      "Ответ: бесплатно · Админ · Осталось 100 из 100",
    );

    // Обновление баланса через getMyCredits тоже сразу подтягивается.
    updateLiveCredits({ balance: 64, allowance: 100 });
    expect(
      okiBillingLine(resolveTurnBilling(staleChatABilling, getOkiChatActivitySnapshot().liveCredits, true)),
    ).toBe("Списано 10 кредитов · Демо-доступ · Осталось 64 из 100 кредитов");
  });
});
