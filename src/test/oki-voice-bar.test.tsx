import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { applyOkiVoicePreview, resetOkiVoiceSession } from "@/lib/oki-voice-session";
import {
  forceOkiVoiceAvailable,
  resetOkiVoiceAvailability,
} from "@/components/cabinet/OkiVoiceControls";

vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: true })),
  getOkiVoicePrefs: vi.fn(async () => ({ voiceId: "SAz9YHcvj6GT2YYXdXww" })),
  saveOkiVoicePrefs: vi.fn(async () => ({ ok: true, voiceId: "SAz9YHcvj6GT2YYXdXww" })),
  transcribeOkiSpeech: vi.fn(),
}));

const ctl = vi.hoisted(() => ({ mic: false, level: 0 }));

vi.mock("@/lib/oki-voice-analyser", () => ({
  createMicAnalyser: () => (ctl.mic ? { analyser: {}, stop: () => {} } : null),
  hookTtsAnalyser: () => null,
  readAnalyserLevel: () => ctl.level,
  resumeAudioContext: async () => {},
}));

import { OkiVoiceBar } from "@/components/cabinet/OkiVoiceBar";
import { transcribeOkiSpeech } from "@/lib/oki-voice.functions";
import {
  startOkiVoiceSession,
  endOkiVoiceSession,
  getOkiVoiceSession,
  stopOkiVoiceMic,
} from "@/lib/oki-voice-session";
import { waitFor, act } from "@testing-library/react";

afterEach(() => {
  ctl.mic = false;
  ctl.level = 0;
  cleanup();
  resetOkiVoiceSession();
  resetOkiVoiceAvailability();
  document.getElementById("oki-voice-bar-slot")?.remove();
});

function wrap() {
  forceOkiVoiceAvailable(true);
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OkiVoiceBar />
    </LangProvider>,
  );
}

describe("панель голоса OKI", () => {
  it("в режиме прослушивания показывает аватар и волну, без расшифровки", () => {
    applyOkiVoicePreview({
      open: true,
      state: "listening",
      transcriptOpen: false,
      settingsOpen: false,
      level: 0.5,
      turns: [],
    });
    wrap();
    const bar = screen.getByTestId("oki-voice-bar");
    expect(bar.getAttribute("data-state")).toBe("listening");
    expect(screen.getByTestId("oki-voice-avatar").getAttribute("data-state")).toBe("listening");
    expect(screen.getByTestId("oki-voice-wave")).toBeTruthy();
    expect(screen.getAllByLabelText("OKI слушает").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("oki-voice-transcript")).toBeNull();
  });

  it("в режиме речи аватар в состоянии speaking, расшифровка дублирует реплики и «Записываю…»", () => {
    applyOkiVoicePreview({
      open: true,
      state: "speaking",
      transcriptOpen: true,
      settingsOpen: false,
      level: 0.7,
      turns: [
        { id: "u1", role: "user", text: "Привет" },
        { id: "o1", role: "oki", text: "Начни с Цеха" },
        { id: "r1", role: "user", text: "", recording: true },
      ],
    });
    wrap();
    expect(screen.getByTestId("oki-voice-bar").getAttribute("data-state")).toBe("speaking");
    expect(screen.getByTestId("oki-voice-avatar").getAttribute("data-state")).toBe("speaking");
    expect(screen.getByTestId("oki-voice-turn-user").textContent).toBe("Привет");
    expect(screen.getByTestId("oki-voice-turn-oki").textContent).toBe("Начни с Цеха");
    expect(screen.getByTestId("oki-voice-recording").textContent).toBe("Записываю…");
  });

  it("в капсуле порядок слева направо: аватар и волна, микрофон, чат, красная «завершить»; шестерёнки нет", () => {
    applyOkiVoicePreview({
      open: true,
      state: "idle",
      transcriptOpen: false,
      settingsOpen: false,
      turns: [],
    });
    wrap();
    expect(screen.getByTestId("oki-voice-blob")).toBeTruthy();
    expect(screen.queryByTestId("oki-voice-gear")).toBeNull();
    expect(screen.queryByTestId("oki-voice-speaker")).toBeNull();
    const row = screen.getByTestId("oki-voice-row");
    const ids = [...row.querySelectorAll("[data-testid]")].map((e) =>
      e.getAttribute("data-testid"),
    );
    const want = [
      "oki-voice-avatar",
      "oki-voice-wave",
      "oki-voice-mic",
      "oki-voice-chat",
      "oki-voice-hangup",
    ];
    expect(ids.filter((id) => want.includes(id ?? ""))).toEqual(want);
    for (const id of ["oki-voice-mic", "oki-voice-chat", "oki-voice-hangup"]) {
      expect(screen.getByTestId(id).className).toContain("size-11");
    }
    expect(screen.getByTestId("oki-voice-hangup-tip").textContent).toContain("Завершить разговор");
  });

  it("крестик звонка закрывает панель", async () => {
    applyOkiVoicePreview({ open: true, state: "idle", turns: [] });
    wrap();
    fireEvent.click(screen.getByTestId("oki-voice-hangup"));
    expect(screen.getByTestId("oki-voice-bar")).toHaveAttribute("data-leaving", "true");
    await waitFor(() => expect(screen.queryByTestId("oki-voice-bar")).toBeNull());
  });

  it("сказанное уходит на распознавание: запись не обрывается до последнего куска", async () => {
    class FakeRecorder {
      static isTypeSupported() {
        return true;
      }
      state: "inactive" | "recording" = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        // как в браузере: последний кусок и onstop приходят позже, асинхронно
        setTimeout(() => {
          this.ondataavailable?.({
            data: new Blob([new Uint8Array(4000)], { type: "audio/webm" }),
          });
          this.onstop?.();
        }, 5);
      }
    }
    const track = { stop: vi.fn(), readyState: "live" };
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [track],
          getAudioTracks: () => [track],
        })),
      },
    });
    const mocked = vi.mocked(transcribeOkiSpeech);
    mocked.mockResolvedValue({ ok: true, text: "привет" } as never);
    act(() => startOkiVoiceSession(() => {}));
    wrap();
    ctl.mic = true;
    await waitFor(() => expect(getOkiVoiceSession().state).toBe("listening"));
    // Человек говорит около секунды, затем пауза: фраза уходит на распознавание целиком.
    ctl.level = 0.5;
    await new Promise((r) => setTimeout(r, 900));
    ctl.level = 0;
    await waitFor(() => expect(mocked).toHaveBeenCalled(), { timeout: 5000 });
    const arg = mocked.mock.calls[0]![0] as unknown as { data: { audio: string } };
    expect(arg.data.audio.length).toBeGreaterThan(1000);
    vi.unstubAllGlobals();
  });

  it("короткий щелчок или вдох (меньше 0,4 с звука) на распознавание не уходит", async () => {
    class FakeRecorder {
      static isTypeSupported() {
        return true;
      }
      state: "inactive" | "recording" = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        setTimeout(() => {
          this.ondataavailable?.({
            data: new Blob([new Uint8Array(4000)], { type: "audio/webm" }),
          });
          this.onstop?.();
        }, 5);
      }
    }
    const track = { stop: vi.fn(), readyState: "live" };
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [track],
          getAudioTracks: () => [track],
        })),
      },
    });
    const mocked = vi.mocked(transcribeOkiSpeech);
    mocked.mockClear();
    ctl.mic = true;
    act(() => startOkiVoiceSession(() => {}));
    wrap();
    await waitFor(() => expect(getOkiVoiceSession().state).toBe("listening"));
    ctl.level = 0.5;
    await new Promise((r) => setTimeout(r, 120));
    ctl.level = 0;
    await new Promise((r) => setTimeout(r, 2200));
    expect(mocked).not.toHaveBeenCalled();
    expect(getOkiVoiceSession().open).toBe(true);
    vi.unstubAllGlobals();
  });

  it("в слоте кабинета стоит сверху и не позиционируется снизу", () => {
    const slot = document.createElement("div");
    slot.id = "oki-voice-bar-slot";
    document.body.appendChild(slot);
    applyOkiVoicePreview({
      open: true,
      state: "listening",
      transcriptOpen: true,
      settingsOpen: false,
      level: 0.4,
      turns: [{ id: "u1", role: "user", text: "Принял" }],
    });
    wrap();
    const root = screen.getByTestId("oki-voice-bar-root");
    expect(root.getAttribute("data-docked")).toBe("true");
    expect(root.className).not.toMatch(/bottom-/);
    expect(root.className).toContain("absolute");
    expect(root.className).toContain("top-0");
    expect(root.className).not.toMatch(/\brelative\b/);
    expect(slot.contains(root)).toBe(true);
    expect(screen.getByTestId("oki-voice-transcript")).toBeTruthy();
    // пузыри идут после строки кнопок
    const bar = screen.getByTestId("oki-voice-bar");
    const chatBtn = screen.getByTestId("oki-voice-chat");
    const transcript = screen.getByTestId("oki-voice-transcript");
    expect(bar.compareDocumentPosition(transcript) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      chatBtn.compareDocumentPosition(transcript) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    slot.remove();
  });

  it("в слоте панель плавает поверх и не занимает место в потоке", () => {
    const column = document.createElement("div");
    column.setAttribute("data-testid", "cabinet-column");
    column.className = "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden";
    column.style.height = "600px";
    const slot = document.createElement("div");
    slot.id = "oki-voice-bar-slot";
    slot.className = "pointer-events-none h-0 overflow-visible";
    const feed = document.createElement("div");
    feed.setAttribute("data-testid", "cabinet-feed-stub");
    feed.style.minHeight = "200px";
    column.append(slot, feed);
    document.body.appendChild(column);
    applyOkiVoicePreview({
      open: true,
      state: "listening",
      transcriptOpen: true,
      settingsOpen: false,
      level: 0.4,
      turns: [{ id: "u1", role: "user", text: "Принял" }],
    });
    wrap();
    const root = screen.getByTestId("oki-voice-bar-root");
    expect(root.className).toContain("absolute");
    expect(slot.getBoundingClientRect().height).toBe(0);
    // лента начинается там же, где колонка, панель её не сдвигает
    expect(Math.round(feed.getBoundingClientRect().top)).toBe(
      Math.round(column.getBoundingClientRect().top),
    );
    expect(screen.getByTestId("oki-voice-transcript")).toBeTruthy();
    column.remove();
  });

  it("без слота запасной режим тоже сверху, не снизу", () => {
    applyOkiVoicePreview({ open: true, state: "idle", turns: [] });
    wrap();
    const root = screen.getByTestId("oki-voice-bar-root");
    expect(root.getAttribute("data-docked")).toBe("false");
    expect(root.className).toMatch(/top-\[/);
    expect(root.className).not.toMatch(/bottom-/);
  });

  it("шестерёнка в панели открывает меню: выбор голоса, звук, «Новый чат»; у кнопки aria-label «Настройки»", () => {
    applyOkiVoicePreview({
      open: true,
      state: "idle",
      transcriptOpen: false,
      settingsOpen: false,
      turns: [],
    });
    wrap();
    const btn = screen.getByTestId("oki-voice-menu-btn");
    expect(btn.getAttribute("aria-label")).toBe("Настройки");
    // Порядок в панели (1.385): микрофон, шестерёнка, чат, сброс.
    const order = [...screen.getByTestId("oki-voice-row").querySelectorAll("button[data-testid]")].map((b) => b.getAttribute("data-testid"));
    expect(order.indexOf("oki-voice-mic")).toBeLessThan(order.indexOf("oki-voice-menu-btn"));
    expect(order.indexOf("oki-voice-menu-btn")).toBeLessThan(order.indexOf("oki-voice-chat"));
    expect(order.indexOf("oki-voice-chat")).toBeLessThan(order.indexOf("oki-voice-hangup"));
    // Подсказки поверх соседних кнопок у шестерёнки нет (1.387).
    expect(screen.queryByTestId("oki-voice-menu-tip")).toBeNull();
    expect(screen.queryByTestId("oki-voice-settings")).toBeNull();
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByTestId("oki-voice-settings");
    const items = [...menu.querySelectorAll("button[data-testid]")].map((b) =>
      b.getAttribute("data-testid"),
    );
    expect(items).toEqual([
      "oki-voice-menu-voice",
      "oki-voice-menu-sound",
      "oki-voice-menu-new-chat",
    ]);
    expect(screen.getByTestId("oki-voice-menu-voice").textContent).toContain("Выбор голоса");
    expect(screen.getByTestId("oki-voice-menu-new-chat").textContent).toContain("Новый чат");
    expect(screen.queryByTestId("oki-voice-menu-disconnect")).toBeNull();
    // «Выбор голоса» раскрывает список голосов.
    fireEvent.click(screen.getByTestId("oki-voice-menu-voice"));
    expect(screen.getAllByTestId("oki-voice-menu-voice-option").length).toBeGreaterThan(0);
    // Звук (озвучка ответов) переключается из меню.
    const sound = screen.getByTestId("oki-voice-menu-sound");
    const before = sound.getAttribute("aria-checked");
    fireEvent.click(sound);
    expect(screen.getByTestId("oki-voice-menu-sound").getAttribute("aria-checked")).not.toBe(
      before,
    );
    // Кнопка «Чат» в панели закрывает меню и открывает переписку.
    fireEvent.click(screen.getByTestId("oki-voice-chat"));
    expect(screen.queryByTestId("oki-voice-settings")).toBeNull();
    expect(screen.getByTestId("oki-voice-transcript")).toBeTruthy();
  });

  it("меню «⋯» закрывается по Escape и по нажатию снаружи; «Новый чат» шлёт событие чату", () => {
    applyOkiVoicePreview({
      open: true,
      state: "idle",
      transcriptOpen: false,
      settingsOpen: false,
      turns: [],
    });
    wrap();
    const btn = screen.getByTestId("oki-voice-menu-btn");
    fireEvent.click(btn);
    expect(screen.getByTestId("oki-voice-settings")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("oki-voice-settings")).toBeNull();
    fireEvent.click(btn);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId("oki-voice-settings")).toBeNull();
    fireEvent.click(btn);
    const onNew = vi.fn();
    window.addEventListener("oki-new-chat", onNew);
    fireEvent.click(screen.getByTestId("oki-voice-menu-new-chat"));
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("oki-voice-settings")).toBeNull();
    window.removeEventListener("oki-new-chat", onNew);
  });

  it("шестерёнка стоит в самой панели, отдельной строки «⋯» над чатом нет", () => {
    const slot = document.createElement("div");
    slot.id = "oki-voice-menu-slot";
    document.body.appendChild(slot);
    applyOkiVoicePreview({ open: true, state: "idle", turns: [] });
    wrap();
    expect(slot.contains(screen.getByTestId("oki-voice-menu-btn"))).toBe(false);
    expect(screen.getByTestId("oki-voice-row").contains(screen.getByTestId("oki-voice-menu-btn"))).toBe(true);
    expect(screen.queryByTestId("oki-voice-menu-fallback")).toBeNull();
    slot.remove();
  });

  it("кнопка «Чат» раскрывает переписку вниз под строкой кнопок, повторное нажатие закрывает", () => {
    applyOkiVoicePreview({
      open: true,
      state: "listening",
      transcriptOpen: false,
      turns: [
        { id: "u1", role: "user", text: "Принял" },
        { id: "r1", role: "user", text: "", recording: true },
      ],
    });
    wrap();
    const chat = screen.getByTestId("oki-voice-chat");
    expect(screen.queryByTestId("oki-voice-transcript")).toBeNull();
    expect(chat.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(chat);
    const transcript = screen.getByTestId("oki-voice-transcript");
    expect(transcript).toBeTruthy();
    expect(chat.getAttribute("aria-expanded")).toBe("true");
    expect(transcript.textContent).toContain("Принял");
    const row = screen.getByTestId("oki-voice-row");
    expect(row.compareDocumentPosition(transcript) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const rowBox = row.getBoundingClientRect();
    const trBox = transcript.getBoundingClientRect();
    expect(trBox.top).toBeGreaterThanOrEqual(rowBox.bottom - 1);
    fireEvent.click(chat);
    expect(screen.queryByTestId("oki-voice-transcript")).toBeNull();
    expect(chat.getAttribute("aria-expanded")).toBe("false");
  });
  function installMic() {
    const tracks: { stop: ReturnType<typeof vi.fn>; readyState: string; enabled: boolean }[] = [];
    class FakeRecorder {
      static instances: FakeRecorder[] = [];
      static isTypeSupported() {
        return true;
      }
      state: "inactive" | "recording" = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor() {
        FakeRecorder.instances.push(this);
      }
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        setTimeout(() => {
          this.ondataavailable?.({
            data: new Blob([new Uint8Array(4000)], { type: "audio/webm" }),
          });
          this.onstop?.();
        }, 5);
      }
    }
    const getUserMedia = vi.fn(async () => {
      const track = { stop: vi.fn(), readyState: "live", enabled: true };
      tracks.push(track);
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    });
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
    return { tracks, getUserMedia, FakeRecorder };
  }

  it("после «Завершить» повторное «Включить OKI» снова показывает панель (анимация ухода сброшена)", async () => {
    installMic();
    wrap();
    act(() => startOkiVoiceSession(() => {}));
    await waitFor(() =>
      expect(screen.getByTestId("oki-voice-bar")).toHaveAttribute("data-state", "listening"),
    );
    fireEvent.click(screen.getByTestId("oki-voice-hangup"));
    await waitFor(() => expect(getOkiVoiceSession().open).toBe(false));
    act(() => startOkiVoiceSession(() => {}));
    const bar = await screen.findByTestId("oki-voice-bar");
    expect(bar).toHaveAttribute("data-leaving", "false");
    await waitFor(() => expect(bar).toHaveAttribute("data-state", "listening"));
    await new Promise((r) => setTimeout(r, 350));
    expect(getOkiVoiceSession().open).toBe(true);
    expect(screen.getByTestId("oki-voice-bar")).toHaveAttribute("data-leaving", "false");
    vi.unstubAllGlobals();
  });

  it("гонка: два запуска подряд берут микрофон один раз, конец фразы не отпускает поток и не выключает OKI", async () => {
    const { tracks, getUserMedia, FakeRecorder } = installMic();
    wrap();
    act(() => {
      startOkiVoiceSession(() => {});
      startOkiVoiceSession(() => {});
    });
    await waitFor(() => expect(getOkiVoiceSession().state).toBe("listening"));
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(tracks).toHaveLength(1);
    // Микрофон в панели - переключатель: выключили, записи нет, поток жив, разговор не завершён.
    const mic = screen.getByTestId("oki-voice-mic");
    expect(mic).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(mic);
    await waitFor(() => expect(getOkiVoiceSession().muted).toBe(true));
    expect(screen.getByTestId("oki-voice-mic")).toHaveAttribute("aria-pressed", "true");
    expect(getOkiVoiceSession().open).toBe(true);
    await waitFor(() =>
      expect(FakeRecorder.instances.filter((r) => r.state === "recording")).toHaveLength(0),
    );
    expect(vi.mocked(transcribeOkiSpeech)).not.toHaveBeenCalled();
    // Выключенный микрофон не закрываем (иначе браузер спросит доступ заново): дорожка только заглушена.
    expect(tracks[0]!.stop).not.toHaveBeenCalled();
    expect(tracks[0]!.enabled).toBe(false);
    // Включили: слушает снова на том же потоке, без нового запроса микрофона.
    fireEvent.click(screen.getByTestId("oki-voice-mic"));
    await waitFor(() => expect(getOkiVoiceSession().muted).toBe(false));
    await waitFor(() =>
      expect(FakeRecorder.instances.filter((r) => r.state === "recording")).toHaveLength(1),
    );
    expect(getOkiVoiceSession().open).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(tracks[0]!.enabled).toBe(true);
    vi.unstubAllGlobals();
  });

  it("гонка: OKI выключили, пока браузер ещё выдавал микрофон - поздний поток гасится и OKI не включается", async () => {
    const { FakeRecorder } = installMic();
    let resolveMic: (s: unknown) => void = () => {};
    const track = { stop: vi.fn(), readyState: "live", enabled: true };
    const getUserMedia = vi.fn(() => new Promise((res) => (resolveMic = res)));
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
    wrap();
    act(() => startOkiVoiceSession(() => {}));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    act(() => endOkiVoiceSession());
    await act(async () => {
      resolveMic({ getTracks: () => [track], getAudioTracks: () => [track] });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(getOkiVoiceSession().open).toBe(false);
    // Поздний поток глушим (микрофон не снимает звук), но не закрываем: он пригодится при следующем включении.
    expect(track.enabled).toBe(false);
    expect(FakeRecorder.instances.filter((r) => r.state === "recording")).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it("микрофон спрашивается один раз: выключили, завершили разговор, включили снова - тот же поток, getUserMedia один", async () => {
    const { tracks, getUserMedia } = installMic();
    wrap();
    act(() => startOkiVoiceSession(() => {}));
    await waitFor(() => expect(getOkiVoiceSession().state).toBe("listening"));
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getByTestId("oki-voice-mic"));
      await waitFor(() => expect(getOkiVoiceSession().muted).toBe(true));
      expect(tracks[0]!.enabled).toBe(false);
      fireEvent.click(screen.getByTestId("oki-voice-mic"));
      await waitFor(() => expect(getOkiVoiceSession().state).toBe("listening"));
      expect(tracks[0]!.enabled).toBe(true);
    }
    fireEvent.click(screen.getByTestId("oki-voice-hangup"));
    await waitFor(() => expect(getOkiVoiceSession().open).toBe(false));
    expect(tracks[0]!.stop).not.toHaveBeenCalled();
    expect(tracks[0]!.enabled).toBe(false);
    act(() => startOkiVoiceSession(() => {}));
    await waitFor(() => expect(getOkiVoiceSession().state).toBe("listening"));
    expect(tracks[0]!.enabled).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(tracks).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it("поток закрывается при уходе со страницы и если доступ отозвали (мёртвая дорожка - новый запрос)", async () => {
    const { tracks, getUserMedia } = installMic();
    wrap();
    act(() => startOkiVoiceSession(() => {}));
    await waitFor(() => expect(getOkiVoiceSession().state).toBe("listening"));
    act(() => stopOkiVoiceMic());
    expect(tracks[0]!.stop).toHaveBeenCalled();
    (tracks[0] as { readyState: string }).readyState = "ended";
    act(() => endOkiVoiceSession());
    act(() => startOkiVoiceSession(() => {}));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    vi.unstubAllGlobals();
  });
});
