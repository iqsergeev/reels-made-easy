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
    await waitFor(() =>
      expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("recording"),
    );
    expect(screen.getByTestId("chat-mic-timer").textContent).toContain("0:00");
    fireEvent.click(screen.getByTestId("chat-mic"));
    await waitFor(() =>
      expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("processing"),
    );
    expect(screen.getByTestId("chat-mic-notice").textContent).toBe("Обрабатываю…");
    expect(stopTrack).toHaveBeenCalled();
    await act(async () => release({ ok: true, text: "собери рилс про кофе" }));
    await waitFor(() =>
      expect((screen.getByTestId("field") as HTMLInputElement).value).toBe("собери рилс про кофе"),
    );
    expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("idle");
  });

  it("новый текст добавляется к уже набранному, а ошибка распознавания даёт «Голос временно недоступен»", async () => {
    stt.mockResolvedValueOnce({ ok: true, text: "второе" });
    stt.mockResolvedValueOnce({ ok: false, error: "unavailable" });
    mount();
    const rec = async () => {
      fireEvent.click(screen.getByTestId("chat-mic"));
      await waitFor(() =>
        expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("recording"),
      );
      fireEvent.click(screen.getByTestId("chat-mic"));
      await waitFor(() =>
        expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("idle"),
      );
    };
    await rec();
    expect((screen.getByTestId("field") as HTMLInputElement).value).toBe("второе");
    await rec();
    expect((screen.getByTestId("field") as HTMLInputElement).value).toBe("второе");
    expect(screen.getByTestId("chat-mic-notice").textContent).toContain(
      "Голос временно недоступен",
    );
  });

  it("сброс при отправке: запись останавливается, результат в поле не попадает", async () => {
    mount();
    fireEvent.click(screen.getByTestId("chat-mic"));
    await waitFor(() =>
      expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("recording"),
    );
    act(() => cancelChatMic());
    expect(screen.getByTestId("chat-mic").getAttribute("data-phase")).toBe("idle");
    expect(stt).not.toHaveBeenCalled();
  });
});

type BrowserEvent = {
  results: ({ transcript: string }[] & { isFinal: boolean })[];
};

class MockBrowserSpeech {
  static instance: MockBrowserSpeech;
  onstart: (() => void) | null = null;
  onresult: ((event: BrowserEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  lang = "";
  continuous = false;
  interimResults = false;
  start = vi.fn(() => this.onstart?.());
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    MockBrowserSpeech.instance = this;
  }
}
function browserEvent(...parts: string[]): BrowserEvent {
  return {
    results: parts.map((transcript, i) =>
      Object.assign([{ transcript }], { isFinal: i < parts.length - 1 }),
    ),
  };
}

describe("браузерная диктовка в том же поле OKI", () => {
  beforeEach(() => {
    MockBrowserSpeech.instance = undefined as unknown as MockBrowserSpeech;
    vi.stubGlobal("SpeechRecognition", MockBrowserSpeech);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("первый тап начинает распознавание, промежуточный текст виден до остановки и не отправляется в STT", () => {
    mount();
    const mic = screen.getByTestId("chat-mic");
    expect(MockBrowserSpeech.instance).toBeUndefined();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(mic);
    const rec = MockBrowserSpeech.instance;
    expect(rec.start).toHaveBeenCalledOnce();
    expect(rec.lang).toBe("ru-RU");
    expect(rec.interimResults).toBe(true);
    expect(rec.continuous).toBe(true);
    expect(mic).toHaveAttribute("aria-pressed", "true");
    act(() => rec.onresult?.(browserEvent("про ко")));
    expect(screen.getByTestId("field")).toHaveValue("про ко");
    act(() => rec.onresult?.(browserEvent("про кофе", "и чи")));
    expect(screen.getByTestId("field")).toHaveValue("про кофе и чи");
    fireEvent.click(mic);
    expect(rec.stop).toHaveBeenCalledOnce();
    expect(mic).toHaveAttribute("data-phase", "processing");
    act(() => {
      rec.onresult?.(browserEvent("про кофе", "и чай"));
      rec.onend?.();
    });
    expect(screen.getByTestId("field")).toHaveValue("про кофе и чай");
    expect(mic).toHaveAttribute("data-phase", "idle");
    expect(stt).not.toHaveBeenCalled();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it("при отправке/сбросе или уходе со страницы останавливает микрофон и игнорирует запоздалый результат", () => {
    mount();
    const mic = screen.getByTestId("chat-mic");
    fireEvent.click(mic);
    const old = MockBrowserSpeech.instance;
    const early = old.onresult;
    act(() => cancelChatMic());
    expect(old.abort).toHaveBeenCalledOnce();
    fireEvent.click(mic);
    const next = MockBrowserSpeech.instance;
    act(() => early?.(browserEvent("старый чат")));
    expect(screen.getByTestId("field")).toHaveValue("");
    act(() => next.onresult?.(browserEvent("новый чат")));
    expect(screen.getByTestId("field")).toHaveValue("новый чат");
    const late = next.onresult;
    fireEvent(window, new Event("pagehide"));
    expect(next.abort).toHaveBeenCalledOnce();
    act(() => late?.(browserEvent("поздно")));
    expect(screen.getByTestId("field")).toHaveValue("новый чат");
    expect(stt).not.toHaveBeenCalled();
  });

  it("не запускает второй микрофон при отказе разрешения", () => {
    mount();
    fireEvent.click(screen.getByTestId("chat-mic"));
    act(() => MockBrowserSpeech.instance.onerror?.({ error: "not-allowed" }));
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(stt).not.toHaveBeenCalled();
    expect(screen.getByTestId("chat-mic")).toHaveAttribute("data-phase", "idle");
    expect(screen.getByTestId("chat-mic-notice").textContent).toMatch(/микрофон/i);
  });

  it("только следующий явный тап использует старый способ, если браузерный сервис недоступен", async () => {
    stt.mockResolvedValueOnce({ ok: true, text: "резерв" });
    mount();
    const mic = screen.getByTestId("chat-mic");
    fireEvent.click(mic);
    act(() => MockBrowserSpeech.instance.onerror?.({ error: "network" }));
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByTestId("chat-mic-notice").textContent).toContain("Нажми ещё раз");
    fireEvent.click(mic);
    await waitFor(() => expect(mic).toHaveAttribute("data-phase", "recording"));
    expect(screen.getByTestId("field")).toHaveValue("");
    expect(screen.getByTestId("chat-mic-notice")).toHaveTextContent(
      "Текст появится после остановки",
    );
    fireEvent.click(mic);
    await waitFor(() => expect(screen.getByTestId("field")).toHaveValue("резерв"));
    expect(stt).toHaveBeenCalledOnce();
  });

  it("сохраняет набранный текст при уточнении диктовки и не перетирает ручную правку", () => {
    function Editable() {
      const [value, setValue] = useState("Мой черновик");
      return (
        <>
          <input data-testid="editable" value={value} onChange={(e) => setValue(e.target.value)} />
          <ChatMicButton value={value} onChange={setValue} />
        </>
      );
    }
    render(<Editable />);
    fireEvent.click(screen.getByTestId("chat-mic"));
    const rec = MockBrowserSpeech.instance;
    act(() => rec.onresult?.(browserEvent("про ко")));
    expect(screen.getByTestId("editable")).toHaveValue("Мой черновик про ко");
    act(() => rec.onresult?.(browserEvent("про кофе")));
    expect(screen.getByTestId("editable")).toHaveValue("Мой черновик про кофе");
    fireEvent.change(screen.getByTestId("editable"), { target: { value: "Поправил сам" } });
    act(() => rec.onresult?.(browserEvent("про кофе и чай")));
    expect(screen.getByTestId("editable")).toHaveValue("Поправил сам");
    expect(rec.abort).toHaveBeenCalledOnce();
  });
});
