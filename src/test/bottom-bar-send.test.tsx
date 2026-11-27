import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { CabinetBottomBar } from "@/components/cabinet/CabinetBottomBar";

afterEach(cleanup);

function setup() {
  const onSend = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <CabinetBottomBar onSendToChat={onSend} />
    </LangProvider>,
  );
  return onSend;
}

describe("bottom bar «Напиши тут»", () => {
  it("has no settings gear and uses the same placeholder as the chat", () => {
    setup();
    expect(screen.queryByTestId("settings-open")).toBeNull();
    expect(screen.getByTestId("section-chat-input")).toHaveAttribute("placeholder", "Напиши тут");
  });

  it("has no separate chat button; send appears inside the field once there is text", () => {
    const onSend = setup();
    expect(screen.queryByTestId("section-open-chat")).toBeNull();
    expect(screen.queryByTestId("section-chat-send")).toBeNull();
    fireEvent.change(screen.getByTestId("section-chat-input"), { target: { value: "Тут?" } });
    fireEvent.click(screen.getByTestId("section-chat-send"));
    expect(onSend).toHaveBeenCalledWith("Тут?", true);
    expect(screen.queryByTestId("section-chat-send")).toBeNull();
  });

  it("Enter sends too, an empty field sends nothing", () => {
    const onSend = setup();
    const input = screen.getByTestId("section-chat-input");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "Ок" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("Ок", true);
  });
});
