import { useCallback, useEffect, useRef, useState } from "react";
import {
  computeYappingCenterCrop,
  DEFAULT_YAPPING_ASPECT,
  yappingTargetDimensions,
  yappingVideoConstraints,
  type YappingAspectRatio,
} from "@/lib/yapping-recording";
import { YAPPING_RECORDING_MAX_BYTES } from "@/lib/yapping-recording-client";

export const YAPPING_RECORDING_MAX_SECONDS = 180;
/** Лимит непрерывной записи по телесуфлёру за один заход (15 минут). */
export const YAPPING_CONTINUOUS_MAX_SECONDS = 900;

type Phase = "idle" | "permission" | "starting" | "recording" | "finishing" | "error";
type ErrorCode = "unsupported" | "permission" | "notfound" | "failed" | "empty" | "front";
type Session = {
  stream: MediaStream;
  recorder: MediaRecorder;
  chunks: Blob[];
  bytes: number;
  startedAt: number;
  autoSave: boolean;
  tracksStopped: boolean;
  cleanup?: (() => void) | undefined;
  timer?: ReturnType<typeof setInterval>;
};

const MIME_TYPES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1.42E01F,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];
const MIME = /^video\/(mp4|webm)(?:;.*)?$/i;
const PERMISSION_ERRORS = new Set(["NotAllowedError", "SecurityError", "PermissionDeniedError"]);
const NOT_FOUND_ERRORS = new Set(["NotFoundError", "DevicesNotFoundError"]);

const stopTracks = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());
function stopSessionTracks(session: Session) {
  if (session.tracksStopped) return;
  session.tracksStopped = true;
  session.cleanup?.();
  stopTracks(session.stream);
}

function getErrorName(err: unknown): string {
  return err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";
}

async function requestCameraAndMic(aspect: YappingAspectRatio): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: yappingVideoConstraints(aspect),
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    const name = getErrorName(err);
    if (PERMISSION_ERRORS.has(name) || NOT_FOUND_ERRORS.has(name)) {
      throw err;
    }
    return await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  }
}

async function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 2000): Promise<boolean> {
  if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) return true;
  return await new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("canplay", onReady);
      resolve(ok);
    };
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) finish(true);
    };
    const timer = setTimeout(() => finish(video.videoWidth > 0 && video.videoHeight > 0), timeoutMs);
    video.addEventListener("loadedmetadata", onReady);
    video.addEventListener("loadeddata", onReady);
    video.addEventListener("canplay", onReady);
  });
}

/**
 * Всегда пишем через canvas строго в выбранном размере (720x1280 для 9:16 или 1280x720 для 16:9) + оригинальный звук.
 * Так итоговый файл гарантированно имеет нужную вертикальную/горизонтальную ориентацию пикселей без багов с
 * горизонтальными веб-камерами и метаданными поворота на мобильных.
 */
async function prepareRecordingStream(
  captured: MediaStream,
  aspect: YappingAspectRatio,
  isCancelled: () => boolean,
): Promise<{ recordStream: MediaStream; cleanup?: () => void }> {
  if (
    typeof document === "undefined" ||
    typeof MediaStream === "undefined" ||
    typeof HTMLCanvasElement === "undefined" ||
    typeof HTMLCanvasElement.prototype.captureStream !== "function"
  ) {
    return { recordStream: captured };
  }

  const videoTrack = captured.getVideoTracks()[0];
  const settings = videoTrack?.getSettings?.();
  const settingsW = typeof settings?.width === "number" ? settings.width : 0;
  const settingsH = typeof settings?.height === "number" ? settings.height : 0;

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.setAttribute("playsinline", "true");
  video.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;";
  video.srcObject = captured;
  // Подключаем скрытый <video> к DOM: на Chrome/Safari без DOM элемент часто не декодирует кадры и отдаёт 0x0.
  document.body?.appendChild(video);

  const disposeVideo = () => {
    try { video.pause(); } catch { /* ignore */ }
    video.srcObject = null;
    video.remove();
  };

  try {
    await video.play().catch(() => undefined);
    await waitForVideoReady(video, 2000);
    if (isCancelled()) {
      disposeVideo();
      return { recordStream: captured };
    }

    const { width: targetWidth, height: targetHeight } = yappingTargetDimensions(aspect);
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.captureStream !== "function") {
      disposeVideo();
      return { recordStream: captured };
    }

    let lastW = video.videoWidth || settingsW;
    let lastH = video.videoHeight || settingsH;
    let crop = computeYappingCenterCrop(lastW, lastH, aspect);
    const drawFrame = () => {
      const curW = video.videoWidth || lastW;
      const curH = video.videoHeight || lastH;
      if (curW > 0 && curH > 0 && (curW !== lastW || curH !== lastH)) {
        lastW = curW;
        lastH = curH;
        crop = computeYappingCenterCrop(curW, curH, aspect);
      }
      if (crop.sw > 0 && crop.sh > 0) {
        ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, targetWidth, targetHeight);
      }
    };

    drawFrame();

    let stopped = false;
    let rafId = 0;
    const tick = () => {
      if (stopped) return;
      if (video.readyState >= 2) drawFrame();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const canvasStream = canvas.captureStream(30);
    const canvasVideoTracks = canvasStream.getVideoTracks();
    if (canvasVideoTracks.length === 0) {
      stopped = true;
      cancelAnimationFrame(rafId);
      stopTracks(canvasStream);
      disposeVideo();
      return { recordStream: captured };
    }

    const recordStream = new MediaStream([...canvasVideoTracks, ...captured.getAudioTracks()]);
    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(rafId);
      stopTracks(canvasStream);
      disposeVideo();
    };
    return { recordStream, cleanup };
  } catch {
    disposeVideo();
    return { recordStream: captured };
  }
}

function createMediaRecorder(stream: MediaStream): MediaRecorder {
  const supported = MIME_TYPES.filter((mime) => MediaRecorder.isTypeSupported?.(mime));
  for (const mime of [...supported, undefined]) {
    try {
      return new MediaRecorder(stream, {
        ...(mime ? { mimeType: mime } : {}),
        videoBitsPerSecond: 1_800_000,
        audioBitsPerSecond: 80_000,
      });
    } catch {
      /* A browser may advertise a format unavailable for this stream. */
    }
  }
  for (const mime of supported) {
    try {
      return new MediaRecorder(stream, { mimeType: mime });
    } catch {
      /* Try without explicit bitrates. */
    }
  }
  return new MediaRecorder(stream);
}

export function useYappingRecorder(
  onComplete: (blob: Blob, autoSave: boolean) => void,
  aspect: YappingAspectRatio = DEFAULT_YAPPING_ASPECT,
  maxSeconds: number = YAPPING_RECORDING_MAX_SECONDS,
) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const requestRef = useRef<number | null>(null);
  const sequence = useRef(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const aspectRef = useRef<YappingAspectRatio>(aspect);
  const maxSecRef = useRef<number>(maxSeconds);
  maxSecRef.current = Math.max(30, maxSeconds);
  aspectRef.current = aspect;

  const release = useCallback((session: Session) => {
    if (session.timer !== undefined) clearInterval(session.timer);
    stopSessionTracks(session);
    if (sessionRef.current === session) sessionRef.current = null;
  }, []);

  const stop = useCallback((autoSave: boolean) => {
    const pending = requestRef.current !== null;
    requestRef.current = null;
    const active = sessionRef.current;
    if (!active) {
      if (pending) setPhase("idle");
      return;
    }
    if (active.recorder.state === "inactive") return;
    active.autoSave = autoSave;
    setPhase("finishing");
    try {
      active.recorder.stop();
      stopSessionTracks(active);
    } catch {
      release(active);
      setStream(null);
      setPhase("error");
      setError("failed");
    }
  }, [release]);

  const start = useCallback(async () => {
    if (sessionRef.current || requestRef.current !== null) return;
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("unsupported");
      setPhase("error");
      return;
    }
    const request = ++sequence.current;
    requestRef.current = request;
    setSeconds(0);
    setError(null);
    setPhase("permission");
    let captured: MediaStream | undefined;
    let streamCleanup: (() => void) | undefined;
    try {
      captured = await requestCameraAndMic(aspectRef.current);
      if (requestRef.current !== request) {
        stopTracks(captured);
        return;
      }
      const videoTrack = captured.getVideoTracks()[0];
      if (!videoTrack || captured.getAudioTracks().length === 0) throw new Error("missing-track");
      // Unknown on desktop webcams; if the browser reports a rear camera, do not record.
      const facing = videoTrack.getSettings?.().facingMode;
      if (facing && facing !== "user") {
        stopTracks(captured);
        requestRef.current = null;
        setError("front");
        setPhase("error");
        return;
      }
      const prepared = await prepareRecordingStream(
        captured,
        aspectRef.current,
        () => requestRef.current !== request,
      );
      streamCleanup = prepared.cleanup;
      if (requestRef.current !== request) {
        streamCleanup?.();
        stopTracks(captured);
        return;
      }
      const selectedRecorder = createMediaRecorder(prepared.recordStream);
      const session: Session = {
        stream: captured,
        recorder: selectedRecorder,
        chunks: [],
        bytes: 0,
        startedAt: 0,
        autoSave: false,
        tracksStopped: false,
        cleanup: streamCleanup,
      };
      sessionRef.current = session;
      requestRef.current = null;
      setPhase("starting");
      setStream(captured);
      const fail = () => {
        if (sessionRef.current !== session) return;
        release(session);
        setStream(null);
        setError("failed");
        setPhase("error");
      };
      selectedRecorder.addEventListener("start", () => {
        if (sessionRef.current !== session || selectedRecorder.state !== "recording") return;
        session.startedAt = Date.now();
        setPhase("recording");
        session.timer = setInterval(() => {
          const elapsed = Math.floor((Date.now() - session.startedAt) / 1000);
          const limit = maxSecRef.current;
          setSeconds(Math.min(elapsed, limit));
          if (elapsed >= limit) stop(false);
        }, 250);
      });
      selectedRecorder.addEventListener("dataavailable", (event) => {
        if (sessionRef.current !== session || !event.data.size) return;
        session.bytes += event.data.size;
        session.chunks.push(event.data);
        if (session.bytes > YAPPING_RECORDING_MAX_BYTES) stop(false);
      });
      selectedRecorder.addEventListener("error", fail);
      selectedRecorder.addEventListener("stop", () => {
        if (sessionRef.current !== session) return;
        release(session);
        setStream(null);
        if (!session.bytes) {
          setError("empty");
          setPhase("error");
          return;
        }
        const mime =
          [selectedRecorder.mimeType, ...session.chunks.map((chunk) => chunk.type)].find((type) => MIME.test(type)) ??
          "video/mp4";
        setPhase("idle");
        const blob = new Blob(session.chunks, { type: mime.toLowerCase().startsWith("video/mp4") ? "video/mp4" : "video/webm" });
        onCompleteRef.current(blob, session.autoSave && blob.size <= YAPPING_RECORDING_MAX_BYTES);
      });
      captured.getTracks().forEach((track) => track.addEventListener("ended", () => stop(false), { once: true }));
      try {
        selectedRecorder.start(1000);
      } catch {
        fail();
      }
    } catch (err) {
      streamCleanup?.();
      if (captured) stopTracks(captured);
      if (requestRef.current !== request) return;
      requestRef.current = null;
      const name = getErrorName(err);
      if (PERMISSION_ERRORS.has(name)) setError("permission");
      else if (NOT_FOUND_ERRORS.has(name)) setError("notfound");
      else setError("failed");
      setPhase("error");
    }
  }, [release, stop]);

  useEffect(() => {
    function hide() { stop(false); }
    function checkVisibility() { if (document.hidden) hide(); }
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", checkVisibility);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", checkVisibility);
      requestRef.current = null;
      const session = sessionRef.current;
      if (session) {
        release(session);
        if (session.recorder.state !== "inactive") {
          try { session.recorder.stop(); } catch { /* Tracks are already closed. */ }
        }
      }
    };
  }, [release, stop]);

  return { phase, error, start, stop, stream, seconds };
}
