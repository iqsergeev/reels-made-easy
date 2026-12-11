import { scheduleOkiEndSfx } from "./oki-sfx";
/**
 * Состояние голосового режима OKI: общий стор, чтобы панель, аватар и волна
 * на любом экране кабинета показывали одно и то же.
 * Предпросмотр (?okiState=) только для черновых скриншотов, на поведение сайта не влияет,
 * пока панель не открыта через startOkiVoiceSession или явный preview-маршрут.
 */
import { OKI_STT_MAX_SECONDS } from "./oki-voice";

export type OkiCallState = "idle" | "listening" | "thinking" | "speaking";

export type OkiVoiceTurn = {
  id: string;
  role: "user" | "oki";
  text: string;
  recording?: boolean;
};

export type OkiVoiceSource = "chat" | "unpack";

export type OkiVoiceSession = {
  open: boolean;
  state: OkiCallState;
  muted: boolean;
  transcriptOpen: boolean;
  settingsOpen: boolean;
  level: number;
  turns: OkiVoiceTurn[];
  source: OkiVoiceSource;
};

const INITIAL: OkiVoiceSession = {
  open: false,
  state: "idle",
  muted: false,
  transcriptOpen: false,
  settingsOpen: false,
  level: 0,
  turns: [],
  source: "chat",
};

let session: OkiVoiceSession = { ...INITIAL, turns: [] };
let onTranscript: ((text: string) => void) | null = null;
const listeners = new Set<() => void>();

/** Принудительное состояние только для страницы предпросмотра. */
let preview: OkiVoiceSession | null = null;

function emit() {
  for (const fn of listeners) fn();
}

export function getOkiVoiceSession(): OkiVoiceSession {
  return preview ?? session;
}

export function isOkiVoicePreview(): boolean {
  return preview !== null;
}

export function subscribeOkiVoiceSession(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function setOkiTranscriptHandler(fn: ((text: string) => void) | null) {
  onTranscript = fn;
}

export function deliverOkiTranscript(text: string) {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return;
  onTranscript?.(trimmed);
}

function patch(partial: Partial<OkiVoiceSession>) {
  if (preview) {
    preview = { ...preview, ...partial, turns: partial.turns ?? preview.turns };
  } else {
    session = { ...session, ...partial, turns: partial.turns ?? session.turns };
  }
  emit();
}

/**
 * Прогрев микрофона по нажатию «Включить OKI». Запрос доступа к микрофону делаем прямо в обработчике
 * нажатия (жест пользователя - важно для Safari на iPhone), а движок панели потом забирает этот же
 * поток и не спрашивает микрофон второй раз.
 */
let primedMic: Promise<MediaStream> | null = null;
/** Один канал, подавление эха и шума, выравнивание громкости: ровная речь для распознавания. */
const OKI_MIC_CONSTRAINTS: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

/**
 * Микрофон OKI на время стартового звука («пип-пип»): дорожки выключены (enabled = false - в запись идёт тишина),
 * чтобы сигнал не попал в распознавание. Дорожки, выключенные не нами, не трогаем.
 */
const gatedTracks = new WeakSet<MediaStreamTrack>();

export function gateOkiVoiceMic(stream: MediaStream | null | undefined, ms: number) {
  if (!stream || ms <= 0) return;
  for (const track of stream.getAudioTracks()) {
    if (!track.enabled) continue;
    track.enabled = false;
    gatedTracks.add(track);
    window.setTimeout(() => {
      if (!gatedTracks.has(track)) return;
      gatedTracks.delete(track);
      if (track.readyState === "live") track.enabled = true;
    }, ms);
  }
}

function streamAlive(stream: MediaStream | null | undefined): stream is MediaStream {
  if (!stream) return false;
  const tracks = stream.getAudioTracks();
  return tracks.length > 0 && tracks.some((t) => t.readyState === "live");
}

/**
 * Один поток микрофона на всю жизнь страницы. Браузер спрашивает доступ при каждом новом getUserMedia
 * (Safari и iPhone - особенно упорно), поэтому поток не отпускаем: выключили микрофон, закончили фразу,
 * завершили разговор - дорожки только глушим (enabled = false), а следующее включение берёт этот же поток
 * без запроса. По-настоящему поток закрывается при уходе со страницы, через OKI_MIC_PARK_MS после завершения
 * разговора (чтобы значок записи в браузере не висел вечно) и когда пользователь отозвал доступ.
 */
let sharedMic: MediaStream | null = null;
let parkTimer = 0;
/** Сколько держим выключенный микрофон после завершения разговора, не снимая значок записи в браузере. */
export const OKI_MIC_PARK_MS = 3 * 60 * 1000;
let micWatching = false;

function clearParkTimer() {
  if (parkTimer) {
    window.clearTimeout(parkTimer);
    parkTimer = 0;
  }
}

/** Закрыть микрофон по-настоящему: дорожки останавливаются, значок записи в браузере гаснет. */
export function stopOkiVoiceMic() {
  clearParkTimer();
  const s = sharedMic;
  sharedMic = null;
  s?.getTracks().forEach((t) => {
    gatedTracks.delete(t);
    t.stop();
  });
}

/** Следим за уходом со страницы и за отзывом доступа: тогда держать поток нет смысла. */
function watchMic() {
  if (micWatching || typeof window === "undefined") return;
  micWatching = true;
  window.addEventListener("pagehide", () => stopOkiVoiceMic());
  try {
    void navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((st) => {
        st.onchange = () => {
          if (st.state === "denied") stopOkiVoiceMic();
        };
      })
      .catch(() => {});
  } catch {
    /* permissions API без «microphone» (Safari до 16) - ничего не отслеживаем */
  }
}

/** Принять поток от getUserMedia как общий. Если общий уже есть и жив, лишний поток закрываем. */
function adoptMic(stream: MediaStream): MediaStream {
  if (sharedMic && sharedMic !== stream && streamAlive(sharedMic)) {
    stream.getTracks().forEach((t) => t.stop());
    return sharedMic;
  }
  sharedMic = stream;
  watchMic();
  return stream;
}

/** Микрофон больше не нужен сейчас: дорожки глушим, но поток держим - следующее включение без запроса. */
export function parkOkiVoiceMic(stream: MediaStream | null | undefined) {
  if (!stream) return;
  if (stream !== sharedMic) {
    // Чужой поток (не общий) никому не пригодится.
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  for (const track of stream.getAudioTracks()) {
    gatedTracks.delete(track);
    track.enabled = false;
  }
  clearParkTimer();
  parkTimer = window.setTimeout(() => {
    parkTimer = 0;
    // За это время микрофон могли включить снова - тогда дорожки уже enabled.
    if (sharedMic && sharedMic.getAudioTracks().every((t) => !t.enabled)) stopOkiVoiceMic();
  }, OKI_MIC_PARK_MS);
}

export function primeOkiVoiceMic() {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
  if (primedMic) return;
  // Общий поток уже есть: спрашивать микрофон второй раз не нужно.
  if (streamAlive(sharedMic)) return;
  try {
    primedMic = navigator.mediaDevices.getUserMedia({ audio: OKI_MIC_CONSTRAINTS });
    // Отказ в доступе обработает движок, когда заберёт поток.
    primedMic.catch(() => {});
  } catch {
    primedMic = null;
  }
}

/** Поток микрофона: общий (если жив), прогретый нажатием или, в последнюю очередь, новый запрос. */
export async function acquireOkiVoiceMic(): Promise<MediaStream> {
  clearParkTimer();
  if (streamAlive(sharedMic)) {
    sharedMic.getAudioTracks().forEach((t) => {
      if (t.readyState === "live") t.enabled = true;
    });
    return sharedMic;
  }
  const primed = primedMic;
  primedMic = null;
  if (primed) {
    try {
      const stream = await primed;
      if (streamAlive(stream)) return adoptMic(stream);
    } catch {
      /* спросим ещё раз ниже */
    }
  }
  return adoptMic(await navigator.mediaDevices.getUserMedia({ audio: OKI_MIC_CONSTRAINTS }));
}

/** OKI выключили: прогретый, но не использованный поток не закрываем, а прячем в общий (микрофон выключен). */
export function releasePrimedOkiVoiceMic() {
  const primed = primedMic;
  primedMic = null;
  primed
    ?.then((s) => {
      if (!streamAlive(s)) return;
      parkOkiVoiceMic(adoptMic(s));
    })
    .catch(() => {});
}

export function startOkiVoiceSession(handler: (text: string) => void, source: OkiVoiceSource = "chat") {
  onTranscript = handler;
  preview = null;
  session = {
    open: true,
    state: "idle",
    muted: false,
    transcriptOpen: false,
    settingsOpen: false,
    level: 0,
    turns: [],
    source,
  };
  emit();
}

export function endOkiVoiceSession() {
  if (session.open) scheduleOkiEndSfx();
  releasePrimedOkiVoiceMic();
  onTranscript = null;
  preview = null;
  session = { ...INITIAL, turns: [] };
  emit();
}

export function setOkiCallState(state: OkiCallState) {
  if (!getOkiVoiceSession().open && !preview) return;
  patch({ state, level: state === "idle" || state === "thinking" ? 0 : getOkiVoiceSession().level });
}

export function setOkiMuted(muted: boolean) {
  patch({ muted, ...(muted && getOkiVoiceSession().state === "listening" ? { state: "idle" as const, level: 0 } : {}) });
}

export function toggleOkiTranscript() {
  const cur = getOkiVoiceSession();
  patch({ transcriptOpen: !cur.transcriptOpen, settingsOpen: !cur.transcriptOpen ? false : cur.settingsOpen });
}

export function toggleOkiVoiceSettings() {
  const cur = getOkiVoiceSession();
  patch({ settingsOpen: !cur.settingsOpen, transcriptOpen: !cur.settingsOpen ? false : cur.transcriptOpen });
}

export function setOkiVoiceSettingsOpen(open: boolean) {
  patch({ settingsOpen: open, ...(open ? { transcriptOpen: false } : {}) });
}

export function setOkiTranscriptOpen(open: boolean) {
  patch({ transcriptOpen: open, ...(open ? { settingsOpen: false } : {}) });
}

export function setOkiVoiceLevel(level: number) {
  const n = Math.max(0, Math.min(1, level));
  if (Math.abs(n - getOkiVoiceSession().level) < 0.02 && n !== 0 && n !== 1) return;
  patch({ level: n });
}

function nextId(): string {
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function upsertRecordingTurn() {
  const cur = getOkiVoiceSession();
  const existing = cur.turns.find((t) => t.recording);
  if (existing) return;
  patch({ turns: [...cur.turns, { id: nextId(), role: "user", text: "", recording: true }] });
}

export function clearRecordingTurn() {
  const cur = getOkiVoiceSession();
  if (!cur.turns.some((t) => t.recording)) return;
  patch({ turns: cur.turns.filter((t) => !t.recording) });
}

export function finalizeRecordingTurn(text: string) {
  const trimmed = text.replace(/\s+/g, " ").trim();
  const cur = getOkiVoiceSession();
  const idx = cur.turns.findIndex((t) => t.recording);
  if (!trimmed) {
    if (idx >= 0) patch({ turns: cur.turns.filter((_, i) => i !== idx) });
    return;
  }
  if (idx >= 0) {
    const next = cur.turns.slice();
    next[idx] = { id: next[idx]!.id, role: "user", text: trimmed };
    patch({ turns: next });
    return;
  }
  patch({ turns: [...cur.turns, { id: nextId(), role: "user", text: trimmed }] });
}

export function appendOkiTurn(text: string) {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return;
  const cur = getOkiVoiceSession();
  const last = cur.turns[cur.turns.length - 1];
  if (last && last.role === "oki" && last.text === trimmed) return;
  patch({ turns: [...cur.turns, { id: nextId(), role: "oki", text: trimmed }] });
}

export function resetOkiVoiceSession() {
  stopOkiVoiceMic();
  primedMic = null;
  onTranscript = null;
  preview = null;
  session = { ...INITIAL, turns: [] };
  emit();
}

/** Только для страницы предпросмотра и тестов: показать панель без микрофона. */
export function applyOkiVoicePreview(next: Partial<OkiVoiceSession> & { open?: boolean }) {
  const base = preview ?? { ...INITIAL, open: true, turns: [] };
  preview = {
    ...base,
    ...next,
    open: next.open ?? true,
    turns: next.turns ?? base.turns,
  };
  emit();
}

export const OKI_VOICE_RECORD_MAX_MS = OKI_STT_MAX_SECONDS * 1000;
