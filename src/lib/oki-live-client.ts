/**
 * Клиент «Живого разговора» OKI: микрофон потоком (PCM16 24 кГц через AudioWorklet), ответ играет сразу кусками,
 * при перебивании (сервер прислал speech_started) звук останавливается и ответ отменяется.
 * Голос и скорость задаёт релей; на клиенте ничего не ускоряем.
 */
export type OkiLiveState = "connecting" | "listening" | "thinking" | "speaking" | "ended" | "error";
export type OkiLiveEnd = "user" | "limit" | "error" | "busy" | "daily_limit";

export const OKI_LIVE_RATE = 24000;

export function pcm16ToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function base64ToFloat32(b64: string): Float32Array<ArrayBuffer> {
  const bin = atob(b64);
  const n = bin.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    if (v >= 0x8000) v -= 0x10000;
    out[i] = v / 0x8000;
  }
  return out;
}

export type OkiLiveHandlers = {
  onState: (s: OkiLiveState) => void;
  onEnd: (reason: OkiLiveEnd) => void;
  onLevel?: (level: number) => void;
  onMaxSeconds?: (sec: number) => void;
};

export class OkiLiveSession {
  private ws: WebSocket | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private sources = new Set<AudioBufferSourceNode>();
  private playHead = 0;
  private itemId: string | null = null;
  private itemStartedAt = 0;
  private responding = false;
  private muted = false;
  private ended = false;
  private state: OkiLiveState = "connecting";

  constructor(private h: OkiLiveHandlers) {}

  private set(s: OkiLiveState) {
    if (this.state === s) return;
    this.state = s;
    this.h.onState(s);
  }

  private micPromise: Promise<MediaStream> | null = null;

  /**
   * Вызывать синхронно в обработчике нажатия, до любых await (1.419): Safari и iOS запускают звук и микрофон
   * только по жесту. Контекст - на родной частоте устройства (на iOS 48 кГц), до 24 кГц пережимает ворклет.
   */
  prepare(): void {
    if (this.ctx) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    void ctx.resume().catch(() => undefined);
    const p = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    p.catch(() => undefined);
    this.micPromise = p;
  }

  async start(url: string): Promise<void> {
    this.set("connecting");
    this.prepare();
    const ctx = this.ctx!;
    this.stream = await this.micPromise!;
    if (ctx.state !== "running") await ctx.resume().catch(() => undefined);
    await ctx.audioWorklet.addModule("/oki-live-worklet.js");
    const ratio = ctx.sampleRate / OKI_LIVE_RATE;
    this.node = new AudioWorkletNode(ctx, "oki-live-mic", { processorOptions: { ratio } });
    this.src = ctx.createMediaStreamSource(this.stream);
    this.src.connect(this.node);
    const ws = new WebSocket(url);
    this.ws = ws;
    this.node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (this.muted || ws.readyState !== WebSocket.OPEN) return;
      const pcm = new Int16Array(e.data);
      let peak = 0;
      for (let i = 0; i < pcm.length; i += 8) peak = Math.max(peak, Math.abs(pcm[i]!));
      this.h.onLevel?.(peak / 0x8000);
      ws.send(JSON.stringify({ type: "input_audio_buffer.append", audio: pcm16ToBase64(e.data) }));
    };
    ws.onmessage = (e) => this.onEvent(typeof e.data === "string" ? e.data : "");
    ws.onclose = (e) => {
      if (this.ended) return;
      const reason: OkiLiveEnd =
        e.code === 4000 ? "limit" : e.code === 4429 ? "daily_limit" : e.code === 4409 ? "busy" : e.code === 1000 || e.code === 1005 ? "user" : "error";
      this.finish(reason);
    };
    ws.onerror = () => {
      if (!this.ended && this.state === "connecting") this.finish("error");
    };
  }

  private onEvent(raw: string) {
    let ev: { type?: string; [k: string]: unknown };
    try {
      ev = JSON.parse(raw);
    } catch {
      return;
    }
    switch (ev.type) {
      case "oki.session":
        if (typeof ev["max_seconds"] === "number") this.h.onMaxSeconds?.(ev["max_seconds"]);
        break;
      case "session.updated":
        this.set("listening");
        break;
      case "oki.limit":
        this.finish("limit");
        break;
      case "input_audio_buffer.speech_started":
        this.bargeIn();
        this.set("listening");
        break;
      case "input_audio_buffer.speech_stopped":
        this.set("thinking");
        break;
      case "response.created":
        this.responding = true;
        break;
      case "response.output_item.added": {
        const item = ev["item"] as { id?: string } | undefined;
        if (item?.id) this.itemId = item.id;
        break;
      }
      case "response.output_audio.delta":
      case "response.audio.delta": {
        const d = ev["delta"];
        if (typeof d === "string") this.play(d);
        if (typeof ev["item_id"] === "string") this.itemId = ev["item_id"];
        break;
      }
      case "response.done":
        this.responding = false;
        break;
      case "oki.error":
        // Связь с голосом пропала - запасных голосов нет (1.419), показываем «Голос временно недоступен».
        this.finish("error");
        break;
      case "error":
        if (this.state === "connecting") this.finish("error");
        break;
    }
  }

  private play(b64: string) {
    const ctx = this.ctx;
    if (!ctx) return;
    const data = base64ToFloat32(b64);
    if (!data.length) return;
    const buf = ctx.createBuffer(1, data.length, OKI_LIVE_RATE);
    buf.copyToChannel(data, 0);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(ctx.destination);
    const now = ctx.currentTime;
    if (this.playHead < now + 0.02) {
      this.playHead = now + 0.05;
      if (this.sources.size === 0) this.itemStartedAt = this.playHead;
    }
    s.start(this.playHead);
    this.playHead += buf.duration;
    this.sources.add(s);
    this.set("speaking");
    s.onended = () => {
      this.sources.delete(s);
      if (this.sources.size === 0 && !this.responding && this.state === "speaking") this.set("listening");
    };
  }

  /** Человек заговорил поверх ответа: глушим звук, отменяем ответ и обрезаем его до услышанного. */
  private bargeIn() {
    const playing = this.sources.size > 0;
    const ctx = this.ctx;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* уже остановлен */
      }
    }
    this.sources.clear();
    if (ctx) this.playHead = ctx.currentTime;
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (this.responding) ws.send(JSON.stringify({ type: "response.cancel" }));
    if (playing && this.itemId && ctx) {
      const ms = Math.max(0, Math.round((ctx.currentTime - this.itemStartedAt) * 1000));
      ws.send(JSON.stringify({ type: "conversation.item.truncate", item_id: this.itemId, content_index: 0, audio_end_ms: ms }));
    }
    this.responding = false;
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !m));
  }

  stop() {
    this.finish("user");
  }

  private finish(reason: OkiLiveEnd) {
    if (this.ended) return;
    this.ended = true;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* ignore */
      }
    }
    this.sources.clear();
    try {
      this.ws?.close(1000);
    } catch {
      /* ignore */
    }
    this.node?.disconnect();
    this.src?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => undefined);
    this.set(reason === "error" ? "error" : "ended");
    this.h.onEnd(reason);
  }
}
