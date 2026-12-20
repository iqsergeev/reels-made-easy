import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const listConv = vi.fn();
const openConv = vi.fn();
const delConv = vi.fn();
const saveVideoConv = vi.fn();
const loadVideoConv = vi.fn();

vi.mock("@/lib/oki-conversations.functions", () => ({
  listOkiConversations: () => listConv(),
  openOkiConversation: (a: unknown) => openConv(a),
  deleteOkiConversation: (a: unknown) => delConv(a),
  saveVideoStudioConversation: (a: unknown) => saveVideoConv(a),
  loadVideoStudioConversation: (a: unknown) => loadVideoConv(a),
}));

const expand = vi.fn();
const create = vi.fn();
const listContent = vi.fn();

vi.mock("@/lib/video-studio.functions", () => ({
  expandVideoPrompt: (a: unknown) => expand(a),
}));
vi.mock("@/lib/content.functions", () => ({
  createGeneration: (a: unknown) => create(a),
  listGeneratedContent: () => listContent(),
}));
vi.mock("@/lib/credits.functions", () => ({
  getMyCredits: () => Promise.resolve({ ok: true, credits: { balance: 100 } }),
}));
vi.mock("@/lib/production-video-memory.functions", () => ({
  loadProductionVideoMemory: () => Promise.resolve({ ok: false }),
  prepareProductionVideoMemoryDraft: () => Promise.resolve({ ok: false }),
}));

import { OkiChatList } from "@/components/cabinet/OkiChatList";
import { VideoStudio } from "@/components/cabinet/VideoStudio";
import { LangProvider } from "@/lib/i18n";
import { OKI_CONVERSATION_EVENT } from "@/lib/chat-session";

beforeEach(() => {
  listContent.mockResolvedValue({ ok: true, items: [] });
  expand.mockResolvedValue({ ok: true, ai: true, prompt: "Expanded prompt", reply: "Видео на 6 с, 9:16. Проверь карточку и нажми «Создать»." });
  saveVideoConv.mockResolvedValue({ ok: true, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", title: "Кот смотрит в окно" });
  loadVideoConv.mockResolvedValue({ ok: false, id: "", title: "", entries: [] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("OkiChatList: отображение, открытие и удаление видео-чатов", () => {
  it("показывает иконку видео, открывает видео-чат без openOkiConversation и удаляет его", async () => {
    const videoId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const okiId = "11111111-1111-4111-8111-111111111111";
    listConv.mockResolvedValue({
      available: true,
      activeId: okiId,
      items: [
        { id: videoId, title: "Кот в кофейне", active: false, updatedAt: 10, kind: "video" },
        { id: okiId, title: "Чат OKI", active: true, updatedAt: 5 },
      ],
    });
    delConv.mockResolvedValue({
      available: true,
      activeId: okiId,
      deleted: true,
      items: [{ id: okiId, title: "Чат OKI", active: true, updatedAt: 5 }],
    });

    const onOpenVideoChat = vi.fn();
    const onDeletedVideoChat = vi.fn();

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OkiChatList
          chatOpen={false}
          onOpenChat={() => {}}
          activeVideoChatId={videoId}
          onOpenVideoChat={onOpenVideoChat}
          onDeletedVideoChat={onDeletedVideoChat}
        />
      </LangProvider>,
    );

    const rows = await screen.findAllByTestId("oki-chat-list-item");
    expect(rows[0]?.getAttribute("data-kind")).toBe("video");
    expect(rows[0]?.getAttribute("aria-current")).toBe("true");
    expect(screen.getByTestId("oki-chat-video-icon")).toBeTruthy();

    fireEvent.click(rows[0]!);
    expect(onOpenVideoChat).toHaveBeenCalledWith(videoId);
    expect(openConv).not.toHaveBeenCalled();

    // Удаление видео-чата через диалог подтверждения
    fireEvent.click(screen.getAllByTestId("oki-chat-actions")[0]!);
    fireEvent.click(await screen.findByTestId("oki-chat-delete"));
    fireEvent.click(await screen.findByTestId("oki-chat-delete-yes"));
    await waitFor(() => expect(delConv).toHaveBeenCalledWith({ data: { id: videoId } }));
    await waitFor(() => expect(onDeletedVideoChat).toHaveBeenCalledWith(videoId));
  });
});

describe("VideoStudio: сохранение, повторное открытие и продолжение видео-чата", () => {
  it("создаёт чат при первом запросе и уведомляет список чатов", async () => {
    const onChange = vi.fn();
    const notified = vi.fn();
    window.addEventListener(OKI_CONVERSATION_EVENT, notified);

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <VideoStudio onConversationIdChange={onChange} />
      </LangProvider>,
    );

    fireEvent.change(screen.getByTestId("video-composer-input"), { target: { value: "Кот смотрит в окно на снег" } });
    fireEvent.click(screen.getByTestId("video-send"));

    await waitFor(() => expect(saveVideoConv).toHaveBeenCalled());
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"));
    expect(notified).toHaveBeenCalled();

    window.removeEventListener(OKI_CONVERSATION_EVENT, notified);
  });

  it("открывает сохранённый видео-чат, показывает историю с видео и позволяет продолжить диалог", async () => {
    const savedId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    loadVideoConv.mockResolvedValue({
      ok: true,
      id: savedId,
      title: "Утренняя кофейня",
      entries: [
        {
          id: "e1",
          user: "Утренняя кофейня",
          reply: "Видео на 6 с, 9:16. Проверь карточку и нажми «Создать».",
          prompt: "Morning cafe steam",
          settings: { model: "seedance-2-fast", duration: 6, aspect: "9:16", quality: "720p", sound: true },
          refs: {},
          state: "sent",
          itemId: "item-1",
          status: "ready",
          videoUrl: "https://cdn.example.com/cafe.mp4",
        },
      ],
    });
    saveVideoConv.mockResolvedValue({ ok: true, id: savedId, title: "Утренняя кофейня" });

    const onChange = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <VideoStudio conversationId={savedId} onConversationIdChange={onChange} />
      </LangProvider>,
    );

    await waitFor(() => expect(loadVideoConv).toHaveBeenCalledWith({ data: { id: savedId } }));
    expect(await screen.findByText("Утренняя кофейня")).toBeTruthy();
    expect(screen.getByTestId("video-result")).toBeTruthy();

    // Продолжаем диалог новым запросом в том же треде
    fireEvent.change(screen.getByTestId("video-composer-input"), { target: { value: "Сделай второй кадр с дождём" } });
    fireEvent.click(screen.getByTestId("video-send"));

    await waitFor(() =>
      expect(saveVideoConv).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            id: savedId,
            entries: expect.arrayContaining([
              expect.objectContaining({ user: "Утренняя кофейня" }),
              expect.objectContaining({ user: "Сделай второй кадр с дождём" }),
            ]),
          }),
        }),
      ),
    );

    expect(screen.queryByTestId("video-new-chat")).toBeNull();
    expect(screen.queryByText(/Проверь карточку/)).toBeNull();
    expect(screen.queryByTestId("video-card")).toBeNull();
  });
});
