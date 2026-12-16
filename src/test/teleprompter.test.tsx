import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Teleprompter } from "@/components/cabinet/Teleprompter";
import { LangProvider } from "@/lib/i18n";
import { buildSpeechCues, speechSeconds } from "@/lib/teleprompter";
import { ScenarioReaderButton } from "@/components/cabinet/ScenarioReaderButton";
const example = "Чашки из глины часто трескаются.\nДай глине высохнуть постепенно.";

const originalDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");

function setup() {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <Teleprompter />
    </LangProvider>,
  );
}
function press(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
async function startReading() {
  fireEvent.change(screen.getByRole("textbox", { name: "Текст для суфлёра" }), {
    target: { value: example },
  });
  press("Открыть телесуфлёр");
  await screen.findByTestId("speech-current");
}
function stubCamera(getUserMedia: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
}
afterEach(() => {
  cleanup();
  if (originalDevices) Object.defineProperty(navigator, "mediaDevices", originalDevices);
  else Reflect.deleteProperty(navigator, "mediaDevices");
  vi.useRealTimers();
});

describe("duration and draft", () => {
  it("splits long lines into cues without changing words", () => {
    const long = "Слова без скороговорки иногда нужно делить на более короткие части.";
    const cues = buildSpeechCues(long);
    expect(cues).toHaveLength(2);
    expect(cues.map((cue) => cue.text).join(" ")).toBe(long);
    expect(cues[1]?.pauseAfter).toBe(true);
    expect(speechSeconds(long, 60)).toBeGreaterThan(speechSeconds(long, 120));
  });

  it("rejects an empty script and keeps a long paste intact for editing", () => {
    setup();
    const button = screen.getByTestId("open-teleprompter");
    expect(button).toBeDisabled();
    const text = screen.getByRole("textbox", { name: "Текст для суфлёра" });
    fireEvent.change(text, { target: { value: "  !?" } });
    expect(button).toBeDisabled();
    const long = example.repeat(100);
    fireEvent.change(text, { target: { value: long } });
    expect(button).toBeDisabled();
    expect(text).toHaveValue(long);
    expect(screen.getByText(/Сократи текст/)).toBeInTheDocument();
  });

  it("reopens from a changed card without stale text or camera", async () => {
    const stop = vi.fn();
    const request = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
    stubCamera(request);
    const { rerender } = render(<ScenarioReaderButton script={example} />);
    press("Открыть телесуфлёр");
    await screen.findByTestId("speech-current");
    press("Показать себя");
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    rerender(<ScenarioReaderButton script="Новая история." />);
    expect(screen.queryByTestId("speech-reader")).toBeNull();
    expect(stop).toHaveBeenCalledOnce();
    press("Открыть телесуфлёр");
    expect(await screen.findByTestId("speech-current")).toHaveTextContent("Новая история.");
    expect(request).toHaveBeenCalledOnce();
    expect(screen.queryByText("Чашки из глины часто трескаются.")).toBeNull();
  });

  it("doesn't persist personal text between users", async () => {
    const put = vi.spyOn(Storage.prototype, "setItem");
    const { rerender } = render(<Teleprompter key="user-a" />);
    await startReading();
    expect(put).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining("глины"));
    put.mockRestore();
    rerender(<Teleprompter key="user-b" />);
    expect(screen.queryByTestId("speech-reader")).toBeNull();
    expect(screen.getByRole("textbox")).toHaveValue("");
  });
});

describe("reader", () => {
  it("reads without camera, supports start, pause, next and restart", async () => {
    const requestCamera = vi.fn();
    stubCamera(requestCamera);
    setup();
    await startReading();
    vi.useFakeTimers();
    expect(requestCamera).not.toHaveBeenCalled();

    press("Начать чтение");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_750);
    });
    expect(screen.getByTestId("speech-current")).toHaveTextContent(
      "Дай глине высохнуть постепенно.",
    );
    press("Пауза");
    press("С начала");
    expect(screen.getByTestId("speech-current")).toHaveTextContent(
      "Чашки из глины часто трескаются.",
    );
    press("Дальше");
    expect(screen.getByRole("button", { name: "Дальше" })).toBeDisabled();
  });

  it("applies speed and text size immediately, preserves the pause and mirrors text only", async () => {
    setup();
    await startReading();
    vi.useFakeTimers();
    const tick = async (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    press("Начать чтение");
    await tick(1_000);
    press("Пауза");
    await tick(10_000);
    press("Зеркало");
    expect(screen.getByTestId("speech-text")).toHaveClass("-scale-x-100");
    expect(screen.getByRole("button", { name: "Зеркало" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByRole("slider", { name: /Размер текста/ }), {
      target: { value: "36" },
    });
    expect(screen.getByTestId("speech-current")).toHaveStyle({ fontSize: "36px" });
    expect(screen.getByTestId("speech-current")).toHaveTextContent("Чашки из глины");
    press("Начать чтение");
    await tick(750);
    fireEvent.change(screen.getByRole("slider", { name: /Темп/ }), { target: { value: "60" } });
    await tick(1_000);
    expect(screen.getByTestId("speech-current")).toHaveTextContent("Чашки из глины");
    await tick(980);
    expect(screen.getByTestId("speech-current")).toHaveTextContent("Дай глине");
  });

  it("requests preview without a mic only after explicit action and stops it on leaving", async () => {
    const stop = vi.fn();
    const requestCamera = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
    stubCamera(requestCamera);
    setup();
    await startReading();
    expect(requestCamera).not.toHaveBeenCalled();
    press("Показать себя");
    expect(requestCamera).toHaveBeenCalledExactlyOnceWith({
      video: { facingMode: "user" },
      audio: false,
    });
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    press("Закрыть");
    expect(stop).toHaveBeenCalledOnce();
  });

  it("stops preview and playback when the page is hidden", async () => {
    const stop = vi.fn();
    stubCamera(vi.fn(async () => ({ getTracks: () => [{ stop }] })));
    setup();
    await startReading();
    press("Показать себя");
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    press("Начать чтение");
    fireEvent(window, new Event("pagehide"));
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Начать чтение" })).toBeEnabled();
    expect(screen.queryByLabelText("Предпросмотр с фронтальной камеры")).toBeNull();
  });

  it("closes a pending stream if the browser grants permission after leaving the reader", async () => {
    const stop = vi.fn();
    let complete: (v: { getTracks: () => { stop: typeof stop }[] }) => void = () => {};
    stubCamera(
      vi.fn(
        () =>
          new Promise((resolve) => {
            complete = resolve;
          }),
      ),
    );
    setup();
    await startReading();
    press("Показать себя");
    press("Закрыть");
    await act(async () => {
      complete({ getTracks: () => [{ stop }] });
    });
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText("Предпросмотр с фронтальной камеры")).toBeNull();
  });

  it("leaves reading usable when the browser denies camera permission", async () => {
    stubCamera(vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")));
    setup();
    await startReading();
    press("Показать себя");
    await screen.findByText("Камера недоступна. Продолжай читать без неё.");
    press("Дальше");
    expect(screen.getByTestId("speech-current")).toHaveTextContent(
      "Дай глине высохнуть постепенно.",
    );
  });
});
