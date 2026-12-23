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
      audio: expect.objectContaining({ echoCancellation: true, noiseSuppression: true, autoGainControl: true }),
      video: expect.objectContaining({ facingMode: { ideal: "user" }, width: { ideal: 720 }, height: { ideal: 1280 } }),
    }));
    const livePreview = screen.getByLabelText("Предпросмотр с фронтальной камеры") as HTMLVideoElement;
    expect(livePreview.muted).toBe(true);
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
    const recordedVideo = screen.getByLabelText("Твой записанный ролик", { selector: "video" }) as HTMLVideoElement;
    expect(recordedVideo).toHaveAttribute("preload", "auto");
    expect(recordedVideo).toHaveAttribute("controls");
    expect(recordedVideo.muted).toBe(false);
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

  it("falls back to basic video+audio constraints when the browser rejects ideal constraints", async () => {
    const mock = setup();
    mock.getUserMedia
      .mockRejectedValueOnce(new DOMException("constraints", "OverconstrainedError"))
      .mockResolvedValueOnce(mock.stream);
    render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    expect(mock.getUserMedia).toHaveBeenCalledTimes(2);
    expect(mock.getUserMedia).toHaveBeenLastCalledWith({ video: true, audio: true });
  });

  it("shows a clear Russian error when camera or microphone is missing", async () => {
    const mock = setup();
    mock.getUserMedia.mockRejectedValueOnce(new DOMException("none", "NotFoundError"));
    render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    expect(await screen.findByText(/Камера или микрофон не найдены/)).toBeInTheDocument();
    expect(mock.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("supports Safari video/mp4 recording and falls back when bitrate options are rejected", async () => {
    const mock = setup();
    class SafariRecorder extends EventTarget {
      static latest: SafariRecorder;
      static isTypeSupported(type: string) { return type === "video/mp4;codecs=avc1.42E01E,mp4a.40.2" || type === "video/mp4"; }
      state = "inactive";
      mimeType: string;
      constructor(_stream: MediaStream, opts?: MediaRecorderOptions) {
        super();
        if (opts && "videoBitsPerSecond" in opts) throw new Error("unsupported bitrate option");
        this.mimeType = opts?.mimeType ?? "video/mp4";
        SafariRecorder.latest = this;
      }
      start() { this.state = "recording"; }
      confirmStart() { this.dispatchEvent(new Event("start")); }
      stop() {
        this.state = "inactive";
        const event = Object.assign(new Event("dataavailable"), { data: new Blob(["safari-mp4"], { type: "video/mp4" }) });
        this.dispatchEvent(event);
        this.dispatchEvent(new Event("stop"));
      }
    }
    vi.stubGlobal("MediaRecorder", SafariRecorder);
    save.mockResolvedValueOnce({ id: "safari-id" });
    render(<YappingRecorder script={script} lang="ru" />);
    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    await act(async () => SafariRecorder.latest.confirmStart());
    fireEvent.click(screen.getByRole("button", { name: "Остановить и сохранить" }));
    expect(await screen.findByText("Видео сохранено в «Мой контент»")).toBeInTheDocument();
    expect(save.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ type: "video/mp4" }));
    expect(screen.getByRole("link", { name: "Скачать видео" })).toHaveAttribute("download", "xreels-yapping.mp4");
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

  it("supports switching between vertical 9:16 and horizontal 16:9 for camera, preview, and saving", async () => {
    const mock = setup();
    save.mockResolvedValue({ id: "landscape-id" });
    render(<YappingRecorder script={script} lang="ru" />);

    const verticalBtn = screen.getByTestId("yapping-aspect-9-16");
    const horizontalBtn = screen.getByTestId("yapping-aspect-16-9");
    const viewport = screen.getByTestId("speech-viewport");

    expect(verticalBtn).toHaveAttribute("aria-checked", "true");
    expect(horizontalBtn).toHaveAttribute("aria-checked", "false");
    expect(viewport).toHaveAttribute("data-aspect", "9:16");
    expect(viewport.className).toContain("overscroll-none");
    expect(viewport.className).toContain("touch-none");

    fireEvent.click(horizontalBtn);
    expect(horizontalBtn).toHaveAttribute("aria-checked", "true");
    expect(verticalBtn).toHaveAttribute("aria-checked", "false");
    expect(viewport).toHaveAttribute("data-aspect", "16:9");
    expect(viewport.className).toContain("aspect-video");
    expect(viewport.className).toContain("overscroll-none");

    fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
    await screen.findByLabelText("Предпросмотр с фронтальной камеры");
    await act(async () => Recorder.latest.confirmStart());

    expect(mock.getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({
        video: expect.objectContaining({
          facingMode: { ideal: "user" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        }),
      }),
    );
    expect(verticalBtn).toBeDisabled();
    expect(horizontalBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Остановить и сохранить" }));
    expect(await screen.findByText("Видео сохранено в «Мой контент»")).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith(expect.any(Blob), { aspect: "16:9" });

    const preview = screen.getByTestId("yapping-recorded-preview");
    expect(preview).toHaveAttribute("data-aspect", "16:9");
    expect(preview.className).toContain("aspect-video");
  });

  it("crops landscape desktop camera stream to 720x1280 via canvas when recording 9:16", async () => {
    const cameraTrack = Object.assign(new EventTarget(), {
      stop: vi.fn(),
      getSettings: () => ({ width: 1280, height: 720 }),
    });
    const micTrack = Object.assign(new EventTarget(), { stop: vi.fn() });
    const rawStream = {
      getVideoTracks: () => [cameraTrack],
      getAudioTracks: () => [micTrack],
      getTracks: () => [cameraTrack, micTrack],
    };
    setup({ camera: cameraTrack, mic: micTrack, stream: rawStream });
    save.mockResolvedValue({ id: "saved-9x16" });

    const canvasTrack = Object.assign(new EventTarget(), { stop: vi.fn() });
    const canvasStream = {
      getVideoTracks: () => [canvasTrack],
      getAudioTracks: () => [],
      getTracks: () => [canvasTrack],
    };
    const drawImage = vi.fn();
    const captureStream = vi.fn(() => canvasStream);
    const createdStreams: unknown[][] = [];
    vi.stubGlobal("MediaStream", class FakeMediaStream {
      tracks: unknown[];
      constructor(list: unknown[]) {
        this.tracks = list;
        createdStreams.push(list);
      }
      getTracks() { return this.tracks; }
    });
    const origCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === "video") {
        Object.defineProperty(el, "videoWidth", { value: 1280, configurable: true });
        Object.defineProperty(el, "videoHeight", { value: 720, configurable: true });
        Object.defineProperty(el, "readyState", { value: 4, configurable: true });
        el.play = vi.fn(async () => undefined);
        el.pause = vi.fn();
      }
      if (tag === "canvas") {
        (el as HTMLCanvasElement).getContext = vi.fn(() => ({ drawImage }) as unknown as CanvasRenderingContext2D);
        (el as unknown as { captureStream: typeof captureStream }).captureStream = captureStream;
      }
      return el;
    });
    const origProtoCapture = (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
    (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream = captureStream;

    try {
      render(<YappingRecorder script={script} lang="ru" />);
      fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
      await screen.findByLabelText("Предпросмотр с фронтальной камеры");
      await act(async () => Recorder.latest.confirmStart());
      expect(captureStream).toHaveBeenCalledWith(30);
      expect(drawImage).toHaveBeenCalledWith(expect.anything(), 438, 0, 405, 720, 0, 0, 720, 1280);
      expect(createdStreams[0]).toEqual([canvasTrack, micTrack]);

      fireEvent.click(screen.getByRole("button", { name: "Остановить и сохранить" }));
      await screen.findByText("Видео сохранено в «Мой контент»");
      expect(canvasTrack.stop).toHaveBeenCalledOnce();
      expect(cameraTrack.stop).toHaveBeenCalledOnce();
      expect(micTrack.stop).toHaveBeenCalledOnce();
      expect(save).toHaveBeenCalledWith(expect.any(Blob), { aspect: "9:16" });
    } finally {
      createSpy.mockRestore();
      if (origProtoCapture === undefined) {
        Reflect.deleteProperty(HTMLCanvasElement.prototype, "captureStream");
      } else {
        (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream = origProtoCapture;
      }
    }
  });

  it("records native 9:16 mobile stream directly without canvas, resets zoom to min, and previews with object-contain", async () => {
    const applyConstraints = vi.fn(async () => undefined);
    const cameraTrack = Object.assign(new EventTarget(), {
      stop: vi.fn(),
      getSettings: () => ({ width: 720, height: 1280, facingMode: "user" }),
      getCapabilities: () => ({ zoom: { min: 1, max: 4, step: 0.1 } }),
      applyConstraints,
    });
    const micTrack = Object.assign(new EventTarget(), { stop: vi.fn() });
    const rawStream = {
      getVideoTracks: () => [cameraTrack],
      getAudioTracks: () => [micTrack],
      getTracks: () => [cameraTrack, micTrack],
    };
    setup({ camera: cameraTrack, mic: micTrack, stream: rawStream });
    save.mockResolvedValue({ id: "saved-native-9x16" });

    const captureStream = vi.fn();
    const origProtoCapture = (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
    (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream = captureStream;

    try {
      render(<YappingRecorder script={script} lang="ru" />);
      fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
      const previewVideo = await screen.findByLabelText("Предпросмотр с фронтальной камеры");
      await act(async () => Recorder.latest.confirmStart());

      // Natural FOV: preview uses object-contain (not object-cover), zoom reset to min, no canvas crop triggered
      expect(previewVideo.className).toContain("object-contain");
      expect(previewVideo.className).not.toContain("object-cover");
      expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 1 }] });
      expect(captureStream).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Остановить и сохранить" }));
      await screen.findByText("Видео сохранено в «Мой контент»");
      expect(cameraTrack.stop).toHaveBeenCalledOnce();
      expect(micTrack.stop).toHaveBeenCalledOnce();
    } finally {
      if (origProtoCapture === undefined) {
        Reflect.deleteProperty(HTMLCanvasElement.prototype, "captureStream");
      } else {
        (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream = origProtoCapture;
      }
    }
  });

  it("keeps canvas helper video in-viewport, pumps frames on fixed interval without rAF, and waits for recorder stop before stopping tracks", async () => {
    vi.useFakeTimers();
    let recordedStreamRef: unknown = null;
    class AsyncStopRecorder extends EventTarget {
      static latest: AsyncStopRecorder;
      static isTypeSupported(type: string) { return type === "video/webm;codecs=vp8,opus"; }
      state = "inactive";
      mimeType = "video/webm";
      constructor(stream: MediaStream) {
        super();
        recordedStreamRef = stream;
        AsyncStopRecorder.latest = this;
      }
      start() { this.state = "recording"; }
      confirmStart() { this.dispatchEvent(new Event("start")); }
      stop() { this.state = "inactive"; }
      finishAsyncStop() {
        const event = Object.assign(new Event("dataavailable"), { data: new Blob(["ok-video"], { type: "video/webm" }) });
        this.dispatchEvent(event);
        this.dispatchEvent(new Event("stop"));
      }
    }

    const cameraTrack = Object.assign(new EventTarget(), {
      stop: vi.fn(),
      getSettings: () => ({ width: 1280, height: 720 }),
    });
    const micTrack = Object.assign(new EventTarget(), { stop: vi.fn() });
    const rawStream = {
      getVideoTracks: () => [cameraTrack],
      getAudioTracks: () => [micTrack],
      getTracks: () => [cameraTrack, micTrack],
    };
    setup({ camera: cameraTrack, mic: micTrack, stream: rawStream });
    vi.stubGlobal("MediaRecorder", AsyncStopRecorder);
    save.mockResolvedValue({ id: "saved-canvas-interval" });

    const canvasTrack = Object.assign(new EventTarget(), { stop: vi.fn() });
    const canvasStream = {
      getVideoTracks: () => [canvasTrack],
      getAudioTracks: () => [],
      getTracks: () => [canvasTrack],
    };
    const drawImage = vi.fn();
    const captureStream = vi.fn(() => canvasStream);
    let helperVideo: HTMLVideoElement | null = null;
    const playSpy = vi.fn(async () => undefined);

    vi.stubGlobal("MediaStream", class FakeMediaStream {
      tracks: unknown[];
      constructor(list: unknown[]) { this.tracks = list; }
      getTracks() { return this.tracks; }
    });
    const origCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === "video") {
        if (!helperVideo) helperVideo = el as HTMLVideoElement;
        Object.defineProperty(el, "videoWidth", { value: 1280, configurable: true });
        Object.defineProperty(el, "videoHeight", { value: 720, configurable: true });
        Object.defineProperty(el, "readyState", { value: 4, configurable: true });
        Object.defineProperty(el, "paused", { value: true, configurable: true });
        el.play = playSpy;
        el.pause = vi.fn();
      }
      if (tag === "canvas") {
        (el as HTMLCanvasElement).getContext = vi.fn(() => ({ drawImage }) as unknown as CanvasRenderingContext2D);
        (el as unknown as { captureStream: typeof captureStream }).captureStream = captureStream;
      }
      return el;
    });
    const origProtoCapture = (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream;
    (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream = captureStream;

    try {
      render(<YappingRecorder script={script} lang="ru" />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Начать запись" }));
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(recordedStreamRef).toBeTruthy();
      await act(async () => AsyncStopRecorder.latest.confirmStart());

      // Helper <video> must stay inside viewport with non-zero opacity (never left:-9999px / opacity:0)
      expect(helperVideo).not.toBeNull();
      expect(helperVideo!.style.left).toBe("0px");
      expect(Number(helperVideo!.style.opacity)).toBeGreaterThan(0);

      // Fixed-interval loop pumps frames even without rAF and auto-recovers paused video
      const callsBefore = drawImage.mock.calls.length;
      const playBefore = playSpy.mock.calls.length;
      await act(async () => { vi.advanceTimersByTime(110); });
      expect(drawImage.mock.calls.length).toBeGreaterThanOrEqual(callsBefore + 3);
      expect(playSpy.mock.calls.length).toBeGreaterThan(playBefore);

      // Stopping recorder must NOT stop tracks synchronously before recorder emits "stop"
      fireEvent.click(screen.getByRole("button", { name: "Остановить и сохранить" }));
      expect(cameraTrack.stop).not.toHaveBeenCalled();
      expect(canvasTrack.stop).not.toHaveBeenCalled();

      // Once recorder flushes and emits "stop", all tracks are stopped cleanly
      await act(async () => {
        AsyncStopRecorder.latest.finishAsyncStop();
        await Promise.resolve();
      });
      expect(cameraTrack.stop).toHaveBeenCalledOnce();
      expect(canvasTrack.stop).toHaveBeenCalledOnce();
      expect(micTrack.stop).toHaveBeenCalledOnce();
    } finally {
      createSpy.mockRestore();
      if (origProtoCapture === undefined) {
        Reflect.deleteProperty(HTMLCanvasElement.prototype, "captureStream");
      } else {
        (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream = origProtoCapture;
      }
    }
  });
});
