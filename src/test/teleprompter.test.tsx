import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Teleprompter } from "@/components/cabinet/Teleprompter";
import { LangProvider } from "@/lib/i18n";
import {
  activeCueIndex,
  advanceSpeechProgress,
  buildSpeechCues,
  computeCreditsOffset,
  speechSeconds,
} from "@/lib/teleprompter";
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

describe("continuous upward credits scroll", () => {
  it("advances progress continuously across cues and computes upward pixel offsets", () => {
    const cues = buildSpeechCues(
      "Первая строка для проверки.\nВторая строка для проверки.\nТретья строка в конце.",
    );
    expect(cues).toHaveLength(3);

    const p1 = advanceSpeechProgress(0, 600, cues, 120);
    const p2 = advanceSpeechProgress(p1, 600, cues, 120);
    expect(p1).toBeGreaterThan(0);
    expect(p1).toBeLessThan(1);
    expect(p2).toBeGreaterThan(p1);

    const offsets = [0, 64, 128];
    const heights = [44, 44, 44];
    const y0 = computeCreditsOffset(0, offsets, heights, 60);
    const yMid = computeCreditsOffset(0.5, offsets, heights, 60);
    const y1 = computeCreditsOffset(1, offsets, heights, 60);
    const yEnd = computeCreditsOffset(3, offsets, heights, 60);
    expect(y0).toBe(0);
    expect(yMid).toBe(32);
    expect(y1).toBe(64);
    expect(yEnd).toBeGreaterThan(128);
    expect(activeCueIndex(0.99, 3)).toBe(0);
    expect(activeCueIndex(1, 3)).toBe(1);
    expect(activeCueIndex(3, 3)).toBe(2);
  });

  it("scrolls the text track smoothly upward frame-by-frame while playing and resets cleanly", async () => {
    setup();
    await startReading();
    vi.useFakeTimers();

    const track = screen.getByTestId("speech-track");
    const parseY = () => {
      const match = /translate3d\(0(?:px)?,\s*(-?[\d.]+)px/.exec(track.style.transform);
      return match ? Number(match[1]) : 0;
    };

    expect(parseY()).toBe(0);
    press("Начать чтение");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    const y500 = parseY();
    expect(y500).toBeLessThan(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    const y1200 = parseY();
    expect(y1200).toBeLessThan(y500);

    press("Пауза");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_500);
    });
    expect(parseY()).toBeCloseTo(y1200, 1);

    press("С начала");
    expect(parseY()).toBe(0);
  });

  it("restarts smoothly from the top when pressing play after finishing the script", async () => {
    setup();
    await startReading();
    vi.useFakeTimers();

    const track = screen.getByTestId("speech-track");
    press("Начать чтение");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(screen.getByRole("button", { name: "Начать чтение" })).toBeInTheDocument();

    press("Начать чтение");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByTestId("speech-current")).toHaveTextContent("Чашки из глины");
    expect(track.style.transform).toContain("translate3d");
  });
});
