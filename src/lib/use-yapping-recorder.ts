import { useCallback, useEffect, useRef, useState } from "react";
import {
  computeYappingCenterCrop,
  DEFAULT_YAPPING_ASPECT,
  yappingVideoConstraints,
  type YappingAspectRatio,
} from "@/lib/yapping-recording";
import { YAPPING_RECORDING_MAX_BYTES } from "@/lib/yapping-recording-client";

export const YAPPING_RECORDING_MAX_SECONDS = 180;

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

async function waitForVideoDimensions(video: HTMLVideoElement, timeoutMs = 1500): Promise<boolean> {
  if (video.videoWidth > 0 && video.videoHeight > 0) return true;
  return await new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("loadeddata", onReady);
      resolve(ok);
    };
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) finish(true);
    };
    const timer = setTimeout(() => finish(video.videoWidth > 0 && video.videoHeight > 0), timeoutMs);
    video.addEventListener("loadedmetadata", onReady);
    video.addEventListener("loadeddata", onReady);
  });
}

/**
 * Если камера отдаёт ориентацию, не совпадающую с выбранным форматом (например, 16:9 с MacBook при записи 9:16),
 * пишем через canvas с center-crop в нужное соотношение сторон + оригинальный звук с микрофона.
 */
async function prepareRecordingStream(
  captured: MediaStream,
  aspect: YappingAspectRatio,
  isCancelled: () => boolean,
): Promise<{ recordStream: MediaStream; cleanup?: () => void }> {
  const videoTrack = captured.getVideoTracks()[0];
  const settings = videoTrack?.getSettings?.();
  const settingsW = typeof settings?.width === "number" ? settings.width : 0;
  const settingsH = typeof settings?.height === "number" ? settings.height : 0;

  if (settingsW > 0 && settingsH > 0 && !computeYappingCenterCrop(settingsW, settingsH, aspect).needsCrop) {
    return { recordStream: captured };
  }

  if (
    typeof document === "undefined" ||
    typeof MediaStream === "undefined" ||
    typeof HTMLCanvasElement === "undefined" ||
    typeof HTMLCanvasElement.prototype.captureStream !== "function"
  ) {
    return { recordStream: captured };
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = captured;

  const disposeVideo = () => {
    try { video.pause(); } catch { /* ignore */ }
    video.srcObject = null;
  };

  try {
    await video.play().catch(() => undefined);
    if (video.videoWidth === 0 || video.videoHeight === 0) {
      await waitForVideoDimensions(video, 1500);
    }
    if (isCancelled()) {
      disposeVideo();
      return { recordStream: captured };
    }

    const srcW = video.videoWidth || settingsW;
    const srcH = video.videoHeight || settingsH;
    let crop = computeYappingCenterCrop(srcW, srcH, aspect);
    if (!crop.needsCrop) {
      disposeVideo();
      return { recordStream: captured };
    }

    const canvas = document.createElement("canvas");
    canvas.width = crop.targetWidth;
    canvas.height = crop.targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.captureStream !== "function") {
      disposeVideo();
      return { recordStream: captured };
    }

    let lastW = srcW;
    let lastH = srcH;
    const drawFrame = () => {
      const curW = video.videoWidth || lastW;
      const curH = video.videoHeight || lastH;
      if (curW > 0 && curH > 0 && (curW !== lastW || curH !== lastH)) {
        lastW = curW;
        lastH = curH;
        crop = computeYappingCenterCrop(curW, curH, aspect);
      }
      if (crop.sw > 0 && crop.sh > 0) {
        ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.targetWidth, crop.targetHeight);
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
          setSeconds(Math.min(elapsed, YAPPING_RECORDING_MAX_SECONDS));
          if (elapsed >= YAPPING_RECORDING_MAX_SECONDS) stop(false);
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
