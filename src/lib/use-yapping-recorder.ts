import { useCallback, useEffect, useRef, useState } from "react";
import { YAPPING_RECORDING_MAX_BYTES } from "@/lib/yapping-recording-client";

export const YAPPING_RECORDING_MAX_SECONDS = 180;

type Phase = "idle" | "permission" | "starting" | "recording" | "finishing" | "error";
type ErrorCode = "unsupported" | "permission" | "failed" | "empty" | "front";
type Session = {
  stream: MediaStream;
  recorder: MediaRecorder;
  chunks: Blob[];
  bytes: number;
  startedAt: number;
  autoSave: boolean;
  tracksStopped: boolean;
  timer?: ReturnType<typeof setInterval>;
};

const MIME_TYPES = [
  "video/mp4;codecs=avc1.42E01F,mp4a.40.2",
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp9,opus",
  "video/mp4",
  "video/webm",
];
const MIME = /^video\/(mp4|webm)(?:;.*)?$/i;
const stopTracks = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());
function stopSessionTracks(session: Session) {
  if (session.tracksStopped) return;
  session.tracksStopped = true;
  stopTracks(session.stream);
}

export function useYappingRecorder(onComplete: (blob: Blob, autoSave: boolean) => void) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const requestRef = useRef<number | null>(null);
  const sequence = useRef(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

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
    try {
      captured = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "user" }, width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 30, max: 30 } },
        audio: true,
      });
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
      const supported = MIME_TYPES.filter((mime) => MediaRecorder.isTypeSupported?.(mime));
      let recorder: MediaRecorder | undefined;
      for (const mime of [...supported, undefined]) {
        try {
          recorder = new MediaRecorder(captured, {
            ...(mime ? { mimeType: mime } : {}),
            videoBitsPerSecond: 1_800_000,
            audioBitsPerSecond: 80_000,
          });
          break;
        } catch { /* A browser may advertise a format unavailable for this stream. */ }
      }
      if (!recorder) throw new Error("recorder-unavailable");
      const selectedRecorder = recorder;
      const session: Session = { stream: captured, recorder: selectedRecorder, chunks: [], bytes: 0, startedAt: 0, autoSave: false, tracksStopped: false };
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
        // Leave a margin for the final emitted chunk. Oversized video stays locally downloadable.
        if (session.bytes >= YAPPING_RECORDING_MAX_BYTES * 0.9) stop(false);
      });
      selectedRecorder.addEventListener("error", fail);
      selectedRecorder.addEventListener("stop", () => {
        if (sessionRef.current !== session) return;
        release(session);
        setStream(null);
        const mime = [selectedRecorder.mimeType, ...session.chunks.map((chunk) => chunk.type)].find((type) => MIME.test(type));
        if (!mime || !session.bytes) {
          setError("empty");
          setPhase("error");
          return;
        }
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
      if (captured) stopTracks(captured);
      if (requestRef.current !== request) return;
      requestRef.current = null;
      const name = err && typeof err === "object" && "name" in err ? String(err.name) : "";
      setError(["NotAllowedError", "SecurityError", "PermissionDeniedError"].includes(name) ? "permission" : "failed");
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
