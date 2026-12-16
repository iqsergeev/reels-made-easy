import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const list = vi.fn();
const open = vi.fn();
const del = vi.fn();
vi.mock("@/lib/oki-conversations.functions", () => ({
  listOkiConversations: () => list(),
  openOkiConversation: (a: unknown) => open(a),
  deleteOkiConversation: (a: unknown) => del(a),
}));

import { OkiChatList } from "@/components/cabinet/OkiChatList";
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

  it("1.479: удалить чат - только после «Удалить чат?» и подтверждения; «Отмена» ничего не удаляет", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    del.mockResolvedValue({ available: true, deleted: true, activeId: items[0]!.id, items: [items[0]] });
    view();
    const buttons = await screen.findAllByTestId("oki-chat-delete");
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]!);
    expect(await screen.findByText("Удалить чат?")).toBeTruthy();
    fireEvent.click(screen.getByTestId("oki-chat-delete-no"));
    await waitFor(() => expect(screen.queryByTestId("oki-chat-delete-confirm")).toBeNull());
    expect(del).not.toHaveBeenCalled();
    fireEvent.click((await screen.findAllByTestId("oki-chat-delete"))[1]!);
    fireEvent.click(await screen.findByTestId("oki-chat-delete-yes"));
    await waitFor(() => expect(del).toHaveBeenCalledWith({ data: { id: items[1]!.id } }));
    await waitFor(() => expect(screen.getAllByTestId("oki-chat-list-item")).toHaveLength(1));
  });

  it("1.479: ошибка сервера - чат остаётся, видна ошибка", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    del.mockResolvedValue({ available: true, deleted: false, activeId: items[0]!.id, items });
    view();
    fireEvent.click((await screen.findAllByTestId("oki-chat-delete"))[0]!);
    fireEvent.click(await screen.findByTestId("oki-chat-delete-yes"));
    expect(await screen.findByTestId("oki-chat-delete-error")).toBeTruthy();
    expect(screen.getAllByTestId("oki-chat-list-item")).toHaveLength(2);
  });
});
