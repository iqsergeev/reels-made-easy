import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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

vi.mock("@/lib/yapping-recording-client", () => ({
  YAPPING_RECORDING_MAX_BYTES: 40 * 1024 * 1024,
  saveYappingRecording: vi.fn(async () => ({ id: "saved-from-teleprompter" })),
}));

const example = "Чашки из глины часто трескаются.\nДай глине высохнуть постепенно.";

const originalDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");

function makeStream() {
  const camera = Object.assign(new EventTarget(), { stop: vi.fn() });
  const mic = Object.assign(new EventTarget(), { stop: vi.fn() });
  return {
    camera,
    mic,
    stream: {
      getVideoTracks: () => [camera],
      getAudioTracks: () => [mic],
      getTracks: () => [camera, mic],
    },
  };
}

class FakeRecorder extends EventTarget {
  static latest: FakeRecorder;
  static isTypeSupported(type: string) {
    return type === "video/webm;codecs=vp8,opus";
  }
  state = "inactive";
  mimeType: string;
  constructor(_stream: MediaStream, opts?: MediaRecorderOptions) {
    super();
    this.mimeType = opts?.mimeType ?? "video/webm";
    FakeRecorder.latest = this;
  }
  start() {
    this.state = "recording";
  }
  confirmStart() {
    this.dispatchEvent(new Event("start"));
  }
  stop() {
    this.state = "inactive";
    const event = Object.assign(new Event("dataavailable"), {
      data: new Blob(["teleprompter-video"], { type: "video/webm" }),
    });
    this.dispatchEvent(event);
    this.dispatchEvent(new Event("stop"));
  }
}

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
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  const original = URL;
  vi.stubGlobal(
    "URL",
    Object.assign(class extends original {}, {
      createObjectURL: vi.fn(() => "blob:teleprompter-recording"),
      revokeObjectURL: vi.fn(),
    }),
  );
}
afterEach(() => {
  cleanup();
  if (originalDevices) Object.defineProperty(navigator, "mediaDevices", originalDevices);
  else Reflect.deleteProperty(navigator, "mediaDevices");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("duration and draft", () => {
  it("keeps a whole sentence in one cue without changing words", () => {
    const long = "Слова без скороговорки иногда нужно делить на более короткие части.";
    const cues = buildSpeechCues(long);
    expect(cues).toHaveLength(1);
    expect(cues.map((cue) => cue.text).join(" ")).toBe(long);
    expect(cues[0]?.pauseAfter).toBe(true);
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
    const media = makeStream();
    const request = vi.fn(async () => media.stream);
    stubCamera(request);
    const { rerender } = render(<ScenarioReaderButton script={example} />);
    press("Открыть телесуфлёр");
    await screen.findByTestId("speech-current");
    expect(screen.queryByText(/Камера только для предпросмотра/)).toBeNull();
    press("Начать запись");
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    rerender(<ScenarioReaderButton script="Новая история." />);
    expect(screen.queryByTestId("speech-reader")).toBeNull();
    expect(media.camera.stop).toHaveBeenCalledOnce();
    expect(media.mic.stop).toHaveBeenCalledOnce();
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

  it("requests camera and microphone on start recording, records video with audio and stops tracks on close", async () => {
    const media = makeStream();
    const requestCamera = vi.fn(async () => media.stream);
    stubCamera(requestCamera);
    setup();
    await startReading();
    expect(requestCamera).not.toHaveBeenCalled();
    expect(screen.queryByText(/Камера только для предпросмотра/)).toBeNull();
    press("Начать запись");
    expect(requestCamera).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        video: expect.objectContaining({ facingMode: { ideal: "user" } }),
        audio: expect.objectContaining({ echoCancellation: true, noiseSuppression: true, autoGainControl: true }),
      }),
    );
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    press("Закрыть");
    expect(media.camera.stop).toHaveBeenCalledOnce();
    expect(media.mic.stop).toHaveBeenCalledOnce();
  });

  it("stops recording and releases tracks when the page is hidden", async () => {
    const media = makeStream();
    stubCamera(vi.fn(async () => media.stream));
    setup();
    await startReading();
    press("Начать запись");
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    await act(async () => FakeRecorder.latest.confirmStart());
    await act(async () => window.dispatchEvent(new Event("pagehide")));
    expect(media.camera.stop).toHaveBeenCalledOnce();
    expect(media.mic.stop).toHaveBeenCalledOnce();
    expect(await screen.findByRole("button", { name: "Сохранить видео" })).toBeInTheDocument();
  });

  it("closes a pending stream if the browser grants permission after leaving the reader", async () => {
    const media = makeStream();
    let complete: (v: typeof media.stream) => void = () => {};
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
    press("Начать запись");
    press("Закрыть");
    await act(async () => {
      complete(media.stream);
    });
    expect(media.camera.stop).toHaveBeenCalledOnce();
    expect(media.mic.stop).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText("Предпросмотр с фронтальной камеры")).toBeNull();
  });

  it("leaves reading usable when the browser denies camera and microphone permission", async () => {
    stubCamera(vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError")));
    setup();
    await startReading();
    press("Начать запись");
    await screen.findByText(/Нет доступа к камере и микрофону/);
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
