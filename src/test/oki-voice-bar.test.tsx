import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { applyOkiVoicePreview, resetOkiVoiceSession } from "@/lib/oki-voice-session";
import { forceOkiVoiceAvailable, resetOkiVoiceAvailability } from "@/components/cabinet/OkiVoiceControls";

vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: true })),
  getOkiVoicePrefs: vi.fn(async () => ({ voiceId: "SAz9YHcvj6GT2YYXdXww" })),
  saveOkiVoicePrefs: vi.fn(async () => ({ ok: true, voiceId: "SAz9YHcvj6GT2YYXdXww" })),
  transcribeOkiSpeech: vi.fn(),
}));

vi.mock("@/lib/oki-voice-analyser", () => ({
  createMicAnalyser: () => null,
  hookTtsAnalyser: () => null,
  readAnalyserLevel: () => 0,
  resumeAudioContext: async () => {},
}));

import { OkiVoiceBar } from "@/components/cabinet/OkiVoiceBar";
import { transcribeOkiSpeech } from "@/lib/oki-voice.functions";
import { startOkiVoiceSession, getOkiVoiceSession } from "@/lib/oki-voice-session";
import { waitFor, act } from "@testing-library/react";

afterEach(() => {
  cleanup();
  resetOkiVoiceSession();
  resetOkiVoiceAvailability();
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
    applyOkiVoicePreview({ open: true, state: "listening", transcriptOpen: false, settingsOpen: false, level: 0.5, turns: [] });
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

  it("шестерёнка открывает выбор голоса с кнопкой «Послушать»", () => {
    applyOkiVoicePreview({ open: true, state: "idle", transcriptOpen: false, settingsOpen: false, turns: [] });
    wrap();
    fireEvent.click(screen.getByTestId("oki-voice-gear"));
    expect(screen.getByTestId("oki-voice-settings")).toBeTruthy();
    expect(screen.getByTestId("oki-voice-picker")).toBeTruthy();
    expect(screen.getAllByText("Послушать").length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText("Спокойный").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Энергичный").length).toBeGreaterThan(0);
  });

  it("крестик звонка закрывает панель", () => {
    applyOkiVoicePreview({ open: true, state: "idle", turns: [] });
    wrap();
    fireEvent.click(screen.getByTestId("oki-voice-hangup"));
    expect(screen.queryByTestId("oki-voice-bar")).toBeNull();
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
          this.ondataavailable?.({ data: new Blob([new Uint8Array(4000)], { type: "audio/webm" }) });
          this.onstop?.();
        }, 5);
      }
    }
    const track = { stop: vi.fn() };
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) },
    });
    const mocked = vi.mocked(transcribeOkiSpeech);
    mocked.mockResolvedValue({ ok: true, text: "привет" } as never);
    act(() => startOkiVoiceSession(() => {}));
    wrap();
    await waitFor(() => expect(getOkiVoiceSession().state).toBe("listening"));
    fireEvent.click(screen.getByTestId("oki-voice-mic"));
    await waitFor(() => expect(mocked).toHaveBeenCalled());
    const arg = mocked.mock.calls[0]![0] as unknown as { data: { audio: string } };
    expect(arg.data.audio.length).toBeGreaterThan(1000);
    vi.unstubAllGlobals();
  });
});
