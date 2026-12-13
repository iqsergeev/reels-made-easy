import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { LangProvider } from "@/lib/i18n";

const stt = vi.fn();
vi.mock("@/lib/oki-stt-client", () => ({
  newSttRequestId: () => "req-1",
  transcribeOkiAudio: (...a: unknown[]) => stt(...a),
}));

import { ChatMicButton, cancelChatMic } from "@/components/cabinet/ChatMicButton";

class FakeRecorder {
  static isTypeSupported = () => true;
  state: "inactive" | "recording" = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([new Uint8Array(900)], { type: "audio/webm" }) });
    this.onstop?.();
  }
}

function Host({ onText }: { onText?: (v: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div>
      <input data-testid="field" value={v} readOnly />
      <ChatMicButton
        value={v}
        onChange={(n) => {
          setV(n);
          onText?.(n);
        }}
      />
    </div>
  );
}

const stopTrack = vi.fn();
beforeEach(() => {
  stt.mockReset();
  stopTrack.mockReset();
  (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = FakeRecorder;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
  });
});
afterEach(() => cleanup());

const mount = () =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <Host />
    </LangProvider>,
  );

describe("микрофон в поле ввода чата", () => {
  it("нажал - запись и таймер, нажал ещё раз - «Обрабатываю…», текст попадает в поле и сам не отправляется", async () => {
    let release: (v: unknown) => void = () => {};
    stt.mockImplementation(() => new Promise((r) => (release = r)));
    mount();
    fireEvent.click(screen.getByTestId("chat-mic"));
    await waitFor(() => expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("recording"));
    expect(screen.getByTestId("chat-mic-timer").textContent).toContain("0:00");
    fireEvent.click(screen.getByTestId("chat-mic"));
    await waitFor(() => expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("processing"));
    expect(screen.getByTestId("chat-mic-notice").textContent).toBe("Обрабатываю…");
    expect(stopTrack).toHaveBeenCalled();
    await act(async () => release({ ok: true, text: "собери рилс про кофе" }));
    await waitFor(() => expect((screen.getByTestId("field") as HTMLInputElement).value).toBe("собери рилс про кофе"));
    expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("idle");
  });

  it("новый текст добавляется к уже набранному, а ошибка распознавания даёт «Голос временно недоступен»", async () => {
    stt.mockResolvedValueOnce({ ok: true, text: "второе" });
    stt.mockResolvedValueOnce({ ok: false, error: "unavailable" });
    mount();
    const rec = async () => {
      fireEvent.click(screen.getByTestId("chat-mic"));
      await waitFor(() => expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("recording"));
      fireEvent.click(screen.getByTestId("chat-mic"));
      await waitFor(() => expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("idle"));
    };
    await rec();
    expect((screen.getByTestId("field") as HTMLInputElement).value).toBe("второе");
    await rec();
    expect((screen.getByTestId("field") as HTMLInputElement).value).toBe("второе");
    expect(screen.getByTestId("chat-mic-notice").textContent).toContain("Голос временно недоступен");
  });

  it("сброс при отправке: запись останавливается, результат в поле не попадает", async () => {
    mount();
    fireEvent.click(screen.getByTestId("chat-mic"));
    await waitFor(() => expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("recording"));
    act(() => cancelChatMic());
    expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("idle");
    expect(stt).not.toHaveBeenCalled();
  });
});
