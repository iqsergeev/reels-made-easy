import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const started: string[] = [];
const created: number[] = [];

class FakeBufferSource {
  buffer: unknown = null;
  connect() {}
  start() {
    started.push("buffer");
  }
}
class FakeAudioContext {
  state = "running";
  destination = {};
  constructor() {
    created.push(1);
  }
  resume() {
    return Promise.resolve();
  }
  decodeAudioData() {
    return Promise.resolve({ duration: 0.43 });
  }
  createBufferSource() {
    return new FakeBufferSource();
  }
}

const AUTOPLAY_KEY = "xreels-oki-voice-autoplay";

async function load() {
  vi.resetModules();
  return import("@/lib/oki-sfx");
}

beforeEach(() => {
  started.length = 0;
  created.length = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })),
  );
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("звуки начала и конца голосового режима OKI", () => {
  it("файлы лежат в public/sounds и короткие", () => {
    for (const f of ["public/sounds/oki-start.mp3", "public/sounds/oki-end.mp3"]) {
      expect(existsSync(f), f).toBe(true);
      expect(readFileSync(f).length).toBeLessThan(20_000);
    }
  });

  it("переключатель «Звук» выключен: сигналы начала и конца всё равно играют", async () => {
    localStorage.setItem(AUTOPLAY_KEY, "0");
    const sfx = await load();
    sfx.playOkiStartSfx();
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toHaveLength(1);
    expect(sfx.okiStartSfxRemainingMs()).toBeGreaterThan(300);
    started.length = 0;
    sfx.playOkiEndSfx();
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toHaveLength(1);
  });

  it("настройки «Звук» нет вовсе: сигналы играют", async () => {
    const sfx = await load();
    sfx.playOkiStartSfx();
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toHaveLength(1);
  });

  it("звук включён: стартовый играет и держит микрофон выключенным около 0,46 с", async () => {
    localStorage.setItem(AUTOPLAY_KEY, "1");
    const sfx = await load();
    sfx.playOkiStartSfx();
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toHaveLength(1);
    expect(sfx.okiStartSfxRemainingMs()).toBeGreaterThan(300);
  });

  it("конечный звук играет один раз на закрытие разговора", async () => {
    localStorage.setItem(AUTOPLAY_KEY, "1");
    const sfx = await load();
    sfx.playOkiStartSfx();
    await new Promise((r) => setTimeout(r, 10));
    started.length = 0;
    sfx.playOkiEndSfx();
    sfx.playOkiEndSfx();
    await new Promise((r) => setTimeout(r, 10));
    expect(started).toHaveLength(1);
  });

  it("конечный звук не связан с отменой озвучки: cancelOkiVoice его не трогает", async () => {
    localStorage.setItem(AUTOPLAY_KEY, "1");
    const sfx = await load();
    const client = await import("@/lib/oki-voice-client");
    sfx.playOkiStartSfx();
    await new Promise((r) => setTimeout(r, 10));
    client.cancelOkiVoice();
    started.length = 0;
    sfx.scheduleOkiEndSfx(5);
    await new Promise((r) => setTimeout(r, 40));
    expect(started).toHaveLength(1);
  });

  it("микрофон OKI выключается на время стартового звука и включается после", async () => {
    vi.useFakeTimers();
    const { gateOkiVoiceMic } = await import("@/lib/oki-voice-session");
    const track = { enabled: true, readyState: "live" } as MediaStreamTrack;
    gateOkiVoiceMic({ getAudioTracks: () => [track] } as unknown as MediaStream, 460);
    expect(track.enabled).toBe(false);
    vi.advanceTimersByTime(400);
    expect(track.enabled).toBe(false);
    vi.advanceTimersByTime(100);
    expect(track.enabled).toBe(true);
  });

  it("стартовый звук запускается в нажатии «Включить OKI» (текстовый чат и Распаковка - одна кнопка)", () => {
    const controls = readFileSync("src/components/cabinet/OkiVoiceControls.tsx", "utf8");
    const start = controls.slice(controls.indexOf("function start()"), controls.indexOf("function start()") + 500);
    expect(start).toContain("playOkiStartSfx()");
    const session = readFileSync("src/lib/oki-voice-session.ts", "utf8");
    expect(session).toContain("scheduleOkiEndSfx()");
  });
});
