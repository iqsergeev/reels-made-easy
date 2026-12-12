import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } },
}));

const TEXT = "Привет, это ответ OKI.";

async function load() {
  vi.resetModules();
  return import("@/lib/oki-voice-client");
}

function audioResponse() {
  return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { "Content-Type": "audio/mpeg" } });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: () => "blob:test" });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: () => {} });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("озвучка ответа OKI (1.423)", () => {
  it("зависшая разблокировка звука не задерживает запрос озвучки: он уходит сразу", async () => {
    // play() не отвечает совсем: так Safari держит звук до жеста.
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise<void>(() => {}));
    const fetchSpy = vi.fn(async () => audioResponse());
    vi.stubGlobal("fetch", fetchSpy);
    const c = await load();
    void c.speakOkiText(TEXT);
    await vi.advanceTimersByTimeAsync(5);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String((fetchSpy.mock.calls[0] as unknown[])[0])).toBe("/api/oki-speech");
  });

  it("звук не пошёл за 4 с после готовности озвучки - появляется «Прослушать», а когда пошёл - исчезает", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise<void>(() => {}));
    vi.stubGlobal("fetch", vi.fn(async () => audioResponse()));
    const c = await load();
    const seen: Array<string | null> = [];
    c.subscribeOkiPlayPending((t) => seen.push(t));
    void c.speakOkiText(TEXT);
    await vi.advanceTimersByTimeAsync(1000);
    expect(c.getOkiPlayPending()).toBeNull();
    await vi.advanceTimersByTimeAsync(c.OKI_PLAY_WATCHDOG_MS);
    expect(c.getOkiPlayPending()).toBe("Привет, это ответ OKI.");
    // Звук начал играть (например, после возврата на вкладку): кнопка уходит.
    c.getOkiAudioElement()!.dispatchEvent(new Event("playing"));
    expect(c.getOkiPlayPending()).toBeNull();
    expect(seen).toEqual(["Привет, это ответ OKI.", null]);
  });

  it("если звук пошёл быстро, кнопка не появляется", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
      queueMicrotask(() => this.dispatchEvent(new Event("playing")));
      return Promise.resolve();
    });
    vi.stubGlobal("fetch", vi.fn(async () => audioResponse()));
    const c = await load();
    await c.unlockOkiAudio();
    await c.speakOkiText(TEXT);
    await vi.advanceTimersByTimeAsync(c.OKI_PLAY_WATCHDOG_MS + 500);
    expect(c.getOkiPlayPending()).toBeNull();
  });

  it("«Прослушать» сбрасывает зависшее воспроизведение и запускает озвучку заново", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise<void>(() => {}));
    vi.stubGlobal("fetch", vi.fn(async () => audioResponse()));
    const c = await load();
    void c.speakOkiText(TEXT);
    await vi.advanceTimersByTimeAsync(c.OKI_PLAY_WATCHDOG_MS + 1000);
    expect(c.getOkiPlayPending()).toBe("Привет, это ответ OKI.");
    const before = play.mock.calls.length;
    void c.playPendingOkiSpeech();
    expect(c.getOkiPlayPending()).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(play.mock.calls.length).toBeGreaterThan(before);
  });

  it("отбой разговора убирает кнопку и сторож", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise<void>(() => {}));
    vi.stubGlobal("fetch", vi.fn(async () => audioResponse()));
    const c = await load();
    void c.speakOkiText(TEXT);
    await vi.advanceTimersByTimeAsync(1000);
    c.cancelOkiVoice();
    await vi.advanceTimersByTimeAsync(c.OKI_PLAY_WATCHDOG_MS + 1000);
    expect(c.getOkiPlayPending()).toBeNull();
  });

  it("WAV-ответ (голос leo) не идёт через MediaSource: он принимает только MP3, и звук молчал", async () => {
    const created: string[] = [];
    class FakeMediaSource {
      static isTypeSupported() {
        return true;
      }
      constructor() {
        created.push("ms");
      }
    }
    vi.stubGlobal("MediaSource", FakeMediaSource);
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
      queueMicrotask(() => this.dispatchEvent(new Event("playing")));
      return Promise.resolve();
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Uint8Array([82, 73, 70, 70]), { status: 200, headers: { "Content-Type": "audio/wav" } })),
    );
    const c = await load();
    await c.unlockOkiAudio();
    await c.speakOkiText(TEXT);
    expect(created).toEqual([]);
    expect(play.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(c.getOkiPlayPending()).toBeNull();
  });

  it("MP3-ответ по-прежнему может идти потоком через MediaSource", async () => {
    const created: string[] = [];
    class FakeMediaSource {
      static isTypeSupported() {
        return true;
      }
      readyState = "closed";
      addEventListener() {}
      constructor() {
        created.push("ms");
      }
    }
    vi.stubGlobal("MediaSource", FakeMediaSource);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
    vi.stubGlobal("fetch", vi.fn(async () => audioResponse()));
    const c = await load();
    await c.unlockOkiAudio();
    void c.speakOkiText(TEXT);
    await vi.advanceTimersByTimeAsync(50);
    expect(created).toEqual(["ms"]);
  });
});
