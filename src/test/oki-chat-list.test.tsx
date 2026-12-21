import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const list = vi.fn();
const open = vi.fn();
const del = vi.fn();
const rename = vi.fn();
vi.mock("@/lib/oki-conversations.functions", () => ({
  listOkiConversations: () => list(),
  openOkiConversation: (a: unknown) => open(a),
  deleteOkiConversation: (a: unknown) => del(a),
  renameOkiConversation: (a: unknown) => rename(a),
}));

import { OkiChatList } from "@/components/cabinet/OkiChatList";
import {
  beginChatTask,
  finishChatTask,
  resetOkiChatActivityForTests,
  setActiveOkiChat,
} from "@/lib/oki-chat-activity";
import { LangProvider } from "@/lib/i18n";

const items = [
  { id: "11111111-1111-4111-8111-111111111111", title: "Как подключить Instagram", active: true, updatedAt: 3 },
  { id: "22222222-2222-4222-8222-222222222222", title: "", active: false, updatedAt: 2 },
];

function view(props: Partial<React.ComponentProps<typeof OkiChatList>> = {}) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OkiChatList chatOpen onOpenChat={() => {}} {...props} />
    </LangProvider>,
  );
}

afterEach(() => {
  cleanup();
  list.mockReset();
  open.mockReset();
  del.mockReset();
  rename.mockReset();
  window.localStorage.clear();
});

describe("список «Мои чаты» (несколько диалогов OKI)", () => {
  it("показывает диалоги в порядке сервера, пустое название - «Новый чат»", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    view();
    const rows = await screen.findAllByTestId("oki-chat-list-item");
    expect(rows.map((r) => r.textContent)).toEqual(["Как подключить Instagram", "Новый чат"]);
    expect(rows[0]!.getAttribute("data-active")).toBe("true");
    expect(screen.getByTestId("oki-chat-list-heading")).toHaveTextContent("Мои чаты");
    for (const row of rows) {
      expect(row).toHaveClass("h-9", "w-full", "text-[13px]");
    }
  });

  it("заголовок прокручивает к первому чату, не открывая диалог", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    view();
    const [first, second] = await screen.findAllByTestId("oki-chat-list-item");
    const firstScroll = vi.fn();
    const secondScroll = vi.fn();
    first!.parentElement!.scrollIntoView = firstScroll;
    second!.parentElement!.scrollIntoView = secondScroll;
    fireEvent.click(screen.getByTestId("oki-chat-list-heading"));
    expect(firstScroll).toHaveBeenCalledOnce();
    expect(secondScroll).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("скрыт, пока диалоги недоступны (миграция не применена) или их нет", async () => {
    list.mockResolvedValue({ available: false, activeId: null, items: [] });
    view();
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(screen.queryByTestId("oki-chat-list")).toBeNull();
  });

  it("клик по диалогу открывает его и открывает раздел «Чат»", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    open.mockResolvedValue({
      available: true,
      opened: true,
      activeId: items[1]!.id,
      items: items.map((i) => ({ ...i, active: i.id === items[1]!.id })),
    });
    const onOpenChat = vi.fn();
    const onPicked = vi.fn();
    view({ chatOpen: false, onOpenChat, onPicked });
    const rows = await screen.findAllByTestId("oki-chat-list-item");
    fireEvent.click(rows[1]!);
    await waitFor(() => expect(onOpenChat).toHaveBeenCalled());
    expect(open).toHaveBeenCalledWith({ data: { id: items[1]!.id } });
    await waitFor(() => expect(onPicked).toHaveBeenCalled());
    expect(screen.getAllByTestId("oki-chat-list-item").map((row) => row.textContent)).toEqual([
      "Как подключить Instagram", "Новый чат",
    ]);
  });

  it("1.479: удалить чат - через меню действий и подтверждение; «Отмена» ничего не удаляет", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    del.mockResolvedValue({ available: true, deleted: true, activeId: items[0]!.id, items: [items[0]] });
    view();
    const actionButtons = await screen.findAllByTestId("oki-chat-actions");
    expect(actionButtons).toHaveLength(2);
    fireEvent.click(actionButtons[1]!);
    fireEvent.click(await screen.findByTestId("oki-chat-delete"));
    expect(await screen.findByText("Удалить чат?")).toBeTruthy();
    fireEvent.click(screen.getByTestId("oki-chat-delete-no"));
    await waitFor(() => expect(screen.queryByTestId("oki-chat-delete-confirm")).toBeNull());
    expect(del).not.toHaveBeenCalled();

    fireEvent.click((await screen.findAllByTestId("oki-chat-actions"))[1]!);
    fireEvent.click(await screen.findByTestId("oki-chat-delete"));
    fireEvent.click(await screen.findByTestId("oki-chat-delete-yes"));
    await waitFor(() => expect(del).toHaveBeenCalledWith({ data: { id: items[1]!.id } }));
    await waitFor(() => expect(screen.getAllByTestId("oki-chat-list-item")).toHaveLength(1));
  });

  it("1.479: ошибка сервера при удалении - чат остаётся, видна ошибка", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    del.mockResolvedValue({ available: true, deleted: false, activeId: items[0]!.id, items });
    view();
    fireEvent.click((await screen.findAllByTestId("oki-chat-actions"))[0]!);
    fireEvent.click(await screen.findByTestId("oki-chat-delete"));
    fireEvent.click(await screen.findByTestId("oki-chat-delete-yes"));
    expect(await screen.findByTestId("oki-chat-delete-error")).toBeTruthy();
    expect(screen.getAllByTestId("oki-chat-list-item")).toHaveLength(2);
  });

  it("переименование через меню действий меняет название в списке и сохраняется на сервере", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    rename.mockResolvedValue({
      available: true,
      renamed: true,
      activeId: items[0]!.id,
      items: [
        { ...items[0]!, title: "Сценарий яппинга на неделю" },
        items[1]!,
      ],
    });
    view();
    fireEvent.click((await screen.findAllByTestId("oki-chat-actions"))[0]!);
    fireEvent.click(await screen.findByTestId("oki-chat-rename"));

    const input = (await screen.findByTestId("oki-chat-rename-input")) as HTMLInputElement;
    expect(input.value).toBe("Как подключить Instagram");
    expect(input.maxLength).toBe(80);

    fireEvent.change(input, { target: { value: "  Сценарий   яппинга на неделю  " } });
    fireEvent.submit(screen.getByTestId("oki-chat-rename-form"));

    await waitFor(() =>
      expect(rename).toHaveBeenCalledWith({
        data: { id: items[0]!.id, title: "Сценарий яппинга на неделю" },
      }),
    );
    await waitFor(() => expect(screen.queryByTestId("oki-chat-rename-form")).toBeNull());
    expect(screen.getAllByTestId("oki-chat-list-item").map((r) => r.textContent)).toEqual([
      "Сценарий яппинга на неделю",
      "Новый чат",
    ]);
  });

  it("пустое название отклоняется и не отправляется на сервер", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    view();
    fireEvent.click((await screen.findAllByTestId("oki-chat-actions"))[0]!);
    fireEvent.click(await screen.findByTestId("oki-chat-rename"));

    const input = await screen.findByTestId("oki-chat-rename-input");
    fireEvent.change(input, { target: { value: "    " } });
    fireEvent.click(screen.getByTestId("oki-chat-rename-save"));

    expect(await screen.findByTestId("oki-chat-rename-error")).toHaveTextContent("Введи название чата");
    expect(rename).not.toHaveBeenCalled();
    expect(screen.getByTestId("oki-chat-rename-form")).toBeTruthy();
  });

  it("Escape и кнопка «Отмена» закрывают редактирование без сохранения", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    view();
    fireEvent.click((await screen.findAllByTestId("oki-chat-actions"))[0]!);
    fireEvent.click(await screen.findByTestId("oki-chat-rename"));

    const input = await screen.findByTestId("oki-chat-rename-input");
    fireEvent.change(input, { target: { value: "Черновик" } });
    fireEvent.keyDown(input, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("oki-chat-rename-form")).toBeNull());
    expect(rename).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("oki-chat-list-item")[0]!.textContent).toBe("Как подключить Instagram");

    fireEvent.click((await screen.findAllByTestId("oki-chat-actions"))[0]!);
    fireEvent.click(await screen.findByTestId("oki-chat-rename"));
    fireEvent.change(await screen.findByTestId("oki-chat-rename-input"), { target: { value: "Другое" } });
    fireEvent.click(screen.getByTestId("oki-chat-rename-cancel"));

    await waitFor(() => expect(screen.queryByTestId("oki-chat-rename-form")).toBeNull());
    expect(rename).not.toHaveBeenCalled();
  });

  it("кнопка действий доступна на телефоне без наведения мыши", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    view();
    const btn = (await screen.findAllByTestId("oki-chat-actions"))[0]!;
    expect(btn.className).not.toContain(" opacity-0 ");
    expect(btn.className).toContain("lg:opacity-0");
  });

  it("показывает индикатор работы, затем синюю точку «готово» в фоне, и снимает её при входе в чат", async () => {
    resetOkiChatActivityForTests();
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    open.mockResolvedValue({
      available: true,
      activeId: items[1]!.id,
      items: [
        { ...items[0]!, active: false },
        { ...items[1]!, active: true },
      ],
    });
    setActiveOkiChat(items[0]!.id);
    view();
    await screen.findAllByTestId("oki-chat-list-item");

    // В неактивном чате items[1] запускается фоновое действие -> виден индикатор работы.
    beginChatTask(items[1]!.id, "bg-upload-1", "upload");
    expect(await screen.findByTestId("oki-chat-activity-indicator")).toBeTruthy();
    expect(screen.queryByTestId("oki-chat-unread-dot")).toBeNull();

    // Действие завершилось, пока открыт items[0] -> появляется синяя точка у items[1].
    finishChatTask(items[1]!.id, "bg-upload-1");
    const dot = await screen.findByTestId("oki-chat-unread-dot");
    expect(dot.getAttribute("aria-label")).toBe("Готово");
    expect(dot.className).toContain("bg-blue-500");
    expect(screen.queryByTestId("oki-chat-activity-indicator")).toBeNull();

    // Открываем items[1] -> синяя точка сразу пропадает.
    fireEvent.click(screen.getAllByTestId("oki-chat-list-item")[1]!);
    await waitFor(() => expect(screen.queryByTestId("oki-chat-unread-dot")).toBeNull());
    resetOkiChatActivityForTests();
  });
});
