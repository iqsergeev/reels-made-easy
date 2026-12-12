import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __setGrokTtsTransport,
  fixWavSizes,
  grokSpeech,
  grokVoiceConfigFrom,
  OKI_GROK_DEFAULT_SPEED,
  OKI_GROK_DEFAULT_VOICE,
  OKI_GROK_TIMEOUT_MS,
  type GrokTtsTransport,
} from "@/lib/oki-grok-voice.server";
import { __setXaiTestDeps } from "@/lib/ai-client.server";
import { streamOkiSpeech } from "@/lib/oki-voice.server";

/** WAV как в потоке xAI: размеры 0xFFFFFFFF в заголовке. */
function streamingWav(dataBytes = 2000): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(44 + dataBytes);
  const v = new DataView(b.buffer);
  const put = (o: number, s: string) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  put(0, "RIFF");
  v.setUint32(4, 0xffffffff, true);
  put(8, "WAVE");
  put(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true);
  v.setUint32(28, 48000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  put(36, "data");
  v.setUint32(40, 0xffffffff, true);
  return b;
}

const cfg = { voice: "leo", speed: 1.12, timeoutMs: 1000 };

describe("настройки голоса leo", () => {
  it("по умолчанию leo, 1.12 и 15 секунд, нужен ключ", () => {
    expect(grokVoiceConfigFrom({ key: "k" })).toEqual({
      voice: OKI_GROK_DEFAULT_VOICE,
      speed: OKI_GROK_DEFAULT_SPEED,
      timeoutMs: OKI_GROK_TIMEOUT_MS,
    });
    expect(OKI_GROK_DEFAULT_VOICE).toBe("leo");
    expect(OKI_GROK_DEFAULT_SPEED).toBe(1.12);
    expect(grokVoiceConfigFrom({ key: "" })).toBeNull();
    expect(grokVoiceConfigFrom({ key: "k", enabled: "off" })).toBeNull();
  });
  it("чужой голос и скорость вне 0.7-1.5 заменяются на значения по умолчанию", () => {
    const c = grokVoiceConfigFrom({ key: "k", voice: "bad", speed: "3", timeout: "1" });
    expect(c).toEqual({ voice: "leo", speed: 1.12, timeoutMs: OKI_GROK_TIMEOUT_MS });
    expect(grokVoiceConfigFrom({ key: "k", voice: "rex", speed: "1.1" })?.voice).toBe("rex");
  });
});

describe("озвучка голосом leo", () => {
  it("шлёт leo, скорость и WAV 24 кГц, чинит размеры в заголовке", async () => {
    let body: Record<string, unknown> | null = null;
    const transport: GrokTtsTransport = async (req) => {
      body = req.body;
      return { status: 200, type: "audio/wav", bytes: streamingWav() };
    };
    const got = await grokSpeech(cfg, " Привет! ", { transport });
    expect(got?.type).toBe("audio/wav");
    expect(body).toEqual({
      text: "Привет!",
      voice_id: "leo",
      language: "ru",
      speed: 1.12,
      output_format: { codec: "wav", sample_rate: 24000 },
    });
    const v = new DataView(got!.bytes.buffer);
    expect(v.getUint32(4, true)).toBe(44 + 2000 - 8);
    expect(v.getUint32(40, true)).toBe(2000);
  });
  it("ошибка, не звук или обрыв - null", async () => {
    expect(await grokSpeech(cfg, "a", { transport: async () => ({ status: 403, type: "application/json", bytes: new Uint8Array(500) }) })).toBeNull();
    expect(await grokSpeech(cfg, "a", { transport: async () => ({ status: 200, type: "application/json", bytes: new Uint8Array(500) }) })).toBeNull();
    expect(await grokSpeech(cfg, "a", { transport: async () => Promise.reject(new Error("timeout")) })).toBeNull();
    expect(await grokSpeech(cfg, "   ")).toBeNull();
  });
  it("не WAV не трогаем", () => {
    const b = new Uint8Array(200);
    expect(fixWavSizes(b)).toBe(b);
  });
});

describe("цепочка озвучки OKI", () => {
  const cloneWav = new Uint8Array(3000);
  let fetchCalls: string[] = [];
  beforeEach(() => {
    vi.stubEnv("OKI_XAI_API_KEY", "test-key-not-real");
    vi.stubEnv("OKI_TTS_URL", "https://clone.example.test");
    vi.stubEnv("OKI_TTS_TOKEN", "t".repeat(40));
    fetchCalls = [];
    vi.stubGlobal("fetch", async (url: string) => {
      fetchCalls.push(String(url));
      return new Response(cloneWav, { status: 200, headers: { "Content-Type": "audio/x-clone" } });
    });
  });
  afterEach(() => {
    __setGrokTtsTransport(null);
    __setXaiTestDeps({ paidCheck: null });
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("платному - leo, к клону не идём", async () => {
    __setXaiTestDeps({ paidCheck: async () => true });
    __setGrokTtsTransport(async () => ({ status: 200, type: "audio/wav", bytes: streamingWav() }));
    const res = await streamOkiSpeech("Первая фраза для теста.", undefined, { userId: "u-paid-1" });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.response.headers.get("Content-Type")).toBe("audio/wav");
    expect(fetchCalls).toHaveLength(0);
  });

  it("xAI недоступен - запасных голосов нет (1.419): 503, клон и свой сервер не вызываются", async () => {
    __setXaiTestDeps({ paidCheck: async () => true });
    __setGrokTtsTransport(async () => Promise.reject(new Error("relay down")));
    const res = await streamOkiSpeech("Вторая фраза для теста.", undefined, { userId: "u-paid-2" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(503);
      expect(res.error).toBe("unavailable");
    }
    expect(fetchCalls).toHaveLength(0);
  });

  it("без подписки xAI не вызывается", async () => {
    __setXaiTestDeps({ paidCheck: async () => false });
    const transport = vi.fn<GrokTtsTransport>(async () => ({ status: 200, type: "audio/wav", bytes: streamingWav() }));
    __setGrokTtsTransport(transport);
    const res = await streamOkiSpeech("Третья фраза для теста.", undefined, { userId: "u-free" });
    expect(transport).not.toHaveBeenCalled();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(402);
    expect(fetchCalls).toHaveLength(0);
  });
});
