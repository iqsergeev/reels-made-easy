import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const list = vi.fn();
const open = vi.fn();
vi.mock("@/lib/oki-conversations.functions", () => ({
  listOkiConversations: () => list(),
  openOkiConversation: (a: unknown) => open(a),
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
  window.localStorage.clear();
});

describe("список «Твои чаты» (несколько диалогов OKI)", () => {
  it("показывает диалоги в порядке сервера, пустое название - «Новый чат»", async () => {
    list.mockResolvedValue({ available: true, activeId: items[0]!.id, items });
    view();
    const rows = await screen.findAllByTestId("oki-chat-list-item");
    expect(rows.map((r) => r.textContent)).toEqual(["Как подключить Instagram", "Новый чат"]);
    expect(rows[0]!.getAttribute("data-active")).toBe("true");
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
  });
});
