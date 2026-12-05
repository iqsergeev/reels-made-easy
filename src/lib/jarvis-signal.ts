/**
 * «Jarvis» на странице «Работа агентов» (только админ): состояние голосового ввода чата.
 *
 * Микрофон чата шлёт сюда фазу (слушаю / обрабатываю / тишина), громкость 0-1 и хвост распознанного
 * текста. Доставка:
 *  - в этой же вкладке - напрямую слушателям;
 *  - в других вкладках этого браузера - BroadcastChannel;
 *  - на другие устройства владельца - Supabase Realtime broadcast в канале jarvis-<user_id>.
 * Отправка включается только для админа (setJarvisBroadcaster), у остальных emitJarvis ничего не делает.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type JarvisPhase = "idle" | "listening" | "processing";
export type JarvisSource = "chat" | "page" | "demo";
export type JarvisSignal = {
  phase: JarvisPhase;
  /** Громкость 0-1. */
  level: number;
  /** Хвост распознанного текста, до 160 символов. */
  text: string;
  source: JarvisSource;
  /** Время отправки, мс. */
  at: number;
};

export const JARVIS_EVENT = "voice";
export const JARVIS_BC_NAME = "xreels-jarvis";
/** Сколько длится «Обрабатываю…» после того, как человек замолчал. */
export const JARVIS_PROCESSING_MS = 2600;
/** Если «Слушаю» давно не обновлялось - считаем, что микрофон закрыли без сигнала. */
export const JARVIS_STALE_MS = 9000;
/** Не чаще раза в столько мс шлём громкость по сети (смена фазы уходит сразу). */
export const JARVIS_REMOTE_THROTTLE_MS = 140;

const PHASES: readonly JarvisPhase[] = ["idle", "listening", "processing"];
const SOURCES: readonly JarvisSource[] = ["chat", "page", "demo"];

export function jarvisTopic(userId: string): string {
  return `jarvis-${userId}`;
}

/** Мусор с сети -> сигнал или null. */
export function normalizeJarvisSignal(raw: unknown): JarvisSignal | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!PHASES.includes(r["phase"] as JarvisPhase)) return null;
  const level = Number(r["level"]);
  const at = Number(r["at"]);
  return {
    phase: r["phase"] as JarvisPhase,
    level: Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0,
    text: typeof r["text"] === "string" ? r["text"].replace(/\s+/g, " ").trim().slice(-160) : "",
    source: SOURCES.includes(r["source"] as JarvisSource) ? (r["source"] as JarvisSource) : "chat",
    at: Number.isFinite(at) ? at : Date.now(),
  };
}

/** Что показывать сейчас: «Обрабатываю» гаснет само, зависшее «Слушаю» - тоже. */
export function effectiveJarvisPhase(s: JarvisSignal | null, now: number): JarvisPhase {
  if (!s) return "idle";
  if (s.phase === "processing" && now - s.at > JARVIS_PROCESSING_MS) return "idle";
  if (s.phase === "listening" && now - s.at > JARVIS_STALE_MS) return "idle";
  return s.phase;
}

type Listener = (s: JarvisSignal) => void;

const listeners = new Set<Listener>();
let broadcasterUid: string | null = null;
let subscriberUid: string | null = null;
let channel: RealtimeChannel | null = null;
let channelUid: string | null = null;
let channelReady = false;
let bc: BroadcastChannel | null = null;
let lastRemoteAt = 0;
let lastRemotePhase: JarvisPhase | null = null;
let trailing: ReturnType<typeof setTimeout> | null = null;
let pending: JarvisSignal | null = null;

function deliver(s: JarvisSignal) {
  for (const l of [...listeners]) {
    try {
      l(s);
    } catch {
      /* слушатель упал - остальные живут */
    }
  }
}

function getBc(): BroadcastChannel | null {
  if (bc) return bc;
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  try {
    bc = new BroadcastChannel(JARVIS_BC_NAME);
    bc.onmessage = (ev) => {
      const s = normalizeJarvisSignal(ev.data);
      if (s) deliver(s);
    };
  } catch {
    bc = null;
  }
  return bc;
}

function wantedUid(): string | null {
  return broadcasterUid ?? subscriberUid;
}

function syncChannel() {
  const uid = wantedUid();
  if (channel && channelUid === uid) return;
  if (channel) {
    void supabase.removeChannel(channel);
    channel = null;
    channelUid = null;
    channelReady = false;
  }
  if (!uid || typeof window === "undefined") return;
  try {
    const ch = supabase.channel(jarvisTopic(uid), { config: { broadcast: { self: false, ack: false } } });
    ch.on("broadcast", { event: JARVIS_EVENT }, (msg: { payload?: unknown }) => {
      const s = normalizeJarvisSignal(msg?.payload);
      if (s) deliver(s);
    });
    ch.subscribe((status) => {
      if (channel === ch) channelReady = status === "SUBSCRIBED";
    });
    channel = ch;
    channelUid = uid;
  } catch {
    channel = null;
    channelUid = null;
  }
}

function sendRemote(s: JarvisSignal) {
  if (!channel || !channelReady) return;
  lastRemoteAt = Date.now();
  lastRemotePhase = s.phase;
  void channel.send({ type: "broadcast", event: JARVIS_EVENT, payload: s }).catch(() => {});
}

/** Включает отправку для админа (id пользователя) или выключает (null). */
export function setJarvisBroadcaster(userId: string | null) {
  broadcasterUid = userId || null;
  if (!broadcasterUid && trailing) {
    clearTimeout(trailing);
    trailing = null;
  }
  syncChannel();
}

export function isJarvisBroadcasting(): boolean {
  return broadcasterUid !== null;
}

/**
 * Отправить состояние голоса. Без включённой отправки ничего не делает, кроме force:
 * сигналы самой страницы (демо, свой микрофон) всегда доходят до слушателей вкладки.
 */
export function emitJarvis(
  partial: Pick<JarvisSignal, "phase"> & Partial<Omit<JarvisSignal, "phase">>,
  opts: { force?: boolean } = {},
) {
  if (!broadcasterUid && !opts.force) return;
  const s = normalizeJarvisSignal({ level: 0, text: "", source: "chat", ...partial, at: Date.now() });
  if (!s) return;
  deliver(s);
  if (!broadcasterUid) return;
  try {
    getBc()?.postMessage(s);
  } catch {
    /* закрытый канал */
  }
  const now = Date.now();
  if (s.phase !== lastRemotePhase || now - lastRemoteAt >= JARVIS_REMOTE_THROTTLE_MS) {
    if (trailing) {
      clearTimeout(trailing);
      trailing = null;
    }
    sendRemote(s);
    return;
  }
  pending = s;
  if (!trailing) {
    trailing = setTimeout(() => {
      trailing = null;
      if (pending) sendRemote(pending);
      pending = null;
    }, JARVIS_REMOTE_THROTTLE_MS);
  }
}

/** Подписка страницы на сигналы: эта вкладка, другие вкладки и другие устройства пользователя. */
export function subscribeJarvis(userId: string | null, cb: Listener): () => void {
  listeners.add(cb);
  getBc();
  if (userId) {
    subscriberUid = userId;
    syncChannel();
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) {
      subscriberUid = null;
      syncChannel();
    }
  };
}

/** Только для тестов. */
export function __resetJarvisForTests() {
  listeners.clear();
  broadcasterUid = null;
  subscriberUid = null;
  if (trailing) clearTimeout(trailing);
  trailing = null;
  pending = null;
  lastRemoteAt = 0;
  lastRemotePhase = null;
  syncChannel();
}
