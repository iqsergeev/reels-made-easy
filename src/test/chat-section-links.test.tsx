import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ChatSectionText } from "@/components/cabinet/ChatSectionText";

afterEach(cleanup);

describe("ChatSectionText", () => {
  it("renders a contextual section link and opens it without a page reload", () => {
    const onOpen = vi.fn();
    render(
      <ChatSectionText
        text="Тариф и оплату смотри в разделе [Подписка](cabinet:subscription)."
        onOpen={onOpen}
      />,
    );
    const link = screen.getByTestId("chat-section-link");
    expect(link).toHaveTextContent("Подписка");
    expect(link).toHaveAttribute("data-section", "subscription");
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledWith("subscription");
  });

  it("does not invent links in a plain answer", () => {
    render(<ChatSectionText text="Я на связи. Следующее задание - загрузи подложки." />);
    expect(screen.queryByTestId("chat-section-link")).toBeNull();
    expect(screen.getByText("Я на связи. Следующее задание - загрузи подложки.")).toBeTruthy();
  });
});
