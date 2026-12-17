import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { YappingRecorder } from "@/components/cabinet/YappingRecorder";

const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/lib/yapping-recording-client", () => ({
  YAPPING_RECORDING_MAX_BYTES: 40 * 1024 * 1024,
  saveYappingRecording: save,
}));

const script = "Почему твои Reels пролистывают?\nВсё решает первая фраза.\nСкажи главное сразу.";
const devices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
const tracks = () => {
  const track = () => Object.assign(new EventTarget(), { stop: vi.fn() });
  const camera = track();
  const mic = track();
  const stream = {
    getVideoTracks: () => [camera],
    getAudioTracks: () => [mic],
    getTracks: () => [camera, mic],
  };
  return { camera, mic, stream };
};

class Recorder extends EventTarget {
  static latest: Recorder;
  static isTypeSupported(type: string) { return type === "video/webm;codecs=vp8,opus"; }
  state = "inactive";
  mimeType: string;
  constructor(_stream: MediaStream, opts: MediaRecorderOptions) {
    super();
    this.mimeType = opts.mimeType ?? "video/webm";
    Recorder.latest = this;
  }
  start() { this.state = "recording"; }
  confirmStart() { this.dispatchEvent(new Event("start")); }
  stop() {
    this.state = "inactive";
    const event = Object.assign(new Event("dataavailable"), { data: new Blob(["fixture-video"], { type: "video/webm" }) });
    this.dispatchEvent(event);
    this.dispatchEvent(new Event("stop"));
  }
}

function setup(mock = tracks()) {
  const getUserMedia = vi.fn(async () => mock.stream);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  vi.stubGlobal("MediaRecorder", Recorder);
  const original = URL;
  const createObjectURL = vi.fn(() => "blob:fixture-yapping");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(class extends original {}, { createObjectURL, revokeObjectURL }));
  return { ...mock, getUserMedia, createObjectURL, revokeObjectURL };
}

afterEach(() => {
  cleanup();
  if (devices) Object.defineProperty(navigator, "mediaDevices", devices);
  else Reflect.deleteProperty(navigator, "mediaDevices");
  vi.unstubAllGlobals();
  vi.useRealTimers();
  save.mockReset();
});

describe("Яппинг: запись видео в телесуфлёре", () => {
  it("waits for a user click and a confirmed recorder start, then plays text and saves the actual Blob", async () => {
    const mock = setup();
    save.mockResolvedValue({ id: "saved-id" });
    const open = vi.fn();
    render(<YappingRecorder script={script} lang="ru" onOpenContent={open} />);
    expect(mock.getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByTestId("speech-current")).toHaveTextContent("Почему твои Reels пролистывают?");
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    expect(mock.getUserMedia).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      audio: true, video: expect.objectContaining({ facingMode: { ideal: "user" } }),
    }));
    expect(screen.queryByRole("button", { name: "Пауза текста" })).toBeNull();
    await act(async () => Recorder.latest.confirmStart());
    expect(screen.getByRole("button", { name: "Пауза текста" })).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Остановить и сохранить" }));
    expect(await screen.findByText("Видео сохранено в «Мой контент»")).toBeInTheDocument();
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ type: "video/webm", size: 13 }));
    const openLink = screen.getByRole("link", { name: "Открыть «Мой контент»" });
    expect(openLink).toHaveAttribute("href", "/cabinet?section=content");
    expect(screen.getByLabelText("Твой записанный ролик", { selector: "video" })).toHaveAttribute("preload", "auto");
    fireEvent.click(openLink);
    expect(open).toHaveBeenCalledOnce();
    expect(mock.camera.stop).toHaveBeenCalledOnce();
    expect(mock.mic.stop).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Скачать видео" })).toHaveAttribute("download", "xreels-yapping.webm");
  });

  it("keeps the same locally playable Blob for retry or download if saving fails", async () => {
    setup();
    save.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ id: "saved" });
    render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    await act(async () => Recorder.latest.confirmStart());
    fireEvent.click(screen.getByRole("button", { name: "Остановить и сохранить" }));
    expect(await screen.findByText(/Не удалось сохранить видео/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Скачать видео" })).toHaveAttribute("href", "blob:fixture-yapping");
    fireEvent.click(screen.getByRole("button", { name: "Повторить сохранение" }));
    await screen.findByText("Видео сохранено в «Мой контент»");
    expect(save.mock.calls[0]?.[0]).toBe(save.mock.calls[1]?.[0]);
  });

  it("rejects denied permissions without silent audio or automatic upload", async () => {
    const mock = setup();
    mock.getUserMedia.mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"));
    render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    expect(await screen.findByText(/Нет доступа к камере и микрофону/)).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Начать чтение" })).toBeInTheDocument();
  });

  it("never records a track reported as the rear camera", async () => {
    const mock = setup();
    Object.assign(mock.camera, { getSettings: () => ({ facingMode: "environment" }) });
    render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    expect(await screen.findByText(/Браузер выбрал не фронтальную камеру/)).toBeInTheDocument();
    expect(mock.camera.stop).toHaveBeenCalledOnce();
    expect(mock.mic.stop).toHaveBeenCalledOnce();
    expect(screen.queryByText("Идёт запись")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("immediately closes a permission stream that returns after the reader unmounts", async () => {
    const mock = setup();
    let grant!: (media: typeof mock.stream) => void;
    mock.getUserMedia.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
    const screenRoot = render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    screenRoot.unmount();
    await act(async () => grant(mock.stream));
    expect(mock.camera.stop).toHaveBeenCalledOnce();
    expect(mock.mic.stop).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
  });

  it("keeps an automatically stopped take local until explicitly saved", async () => {
    const mock = setup();
    render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    vi.useFakeTimers();
    try {
      await act(async () => Recorder.latest.confirmStart());
      await act(async () => vi.advanceTimersByTimeAsync(180_000));
      expect(screen.getByRole("button", { name: "Сохранить видео" })).toBeInTheDocument();
      expect(mock.camera.stop).toHaveBeenCalledOnce();
      expect(save).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it("stops on leaving the tab, keeps a local take without uploading", async () => {
    const mock = setup();
    render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    await act(async () => Recorder.latest.confirmStart());
    await act(async () => window.dispatchEvent(new Event("pagehide")));
    expect(await screen.findByRole("button", { name: "Сохранить видео" })).toBeInTheDocument();
    expect(mock.camera.stop).toHaveBeenCalledOnce();
    expect(mock.mic.stop).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
  });
});
