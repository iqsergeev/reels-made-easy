import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AutopilotMusicUiApi } from "@/components/cabinet/autopilot-music-context";
import { AutopilotMusicSettings } from "@/components/cabinet/AutopilotMusicSettings";
import { AutopilotMusicApiContext } from "@/components/cabinet/autopilot-music-context";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { DEFAULT_AUTOPILOT_MUSIC } from "@/lib/autopilot-music";

afterEach(cleanup);

const catalog = { search: vi.fn(), reconnectFacebook: vi.fn() };

function renderMusic(patch: Partial<AutopilotMusicUiApi> = {}) {
  const save = vi.fn(async () => ({ ok: true }));
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotMusicApiContext.Provider
        value={{
          value: DEFAULT_AUTOPILOT_MUSIC,
          editable: true,
          save,
          catalog,
          needFacebook: false,
          tiktokConnected: false,
          ...patch,
        }}
      >
        <AutopilotMusicSettings />
      </AutopilotMusicApiContext.Provider>
    </LangProvider>,
  );
  return save;
}

describe("AutopilotMusicSettings", () => {
  it("shows a Без музыки / Трендовая музыка switch like Reels mode and saves immediately", async () => {
    const save = renderMusic({
      value: { mode: "none", keepVideoSound: false, track: null },
    });
    expect(screen.getByTestId("autopilot-music")).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotMusic.none)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotMusic.trending)).toBeInTheDocument();
    expect(screen.queryByText("Мой трек")).not.toBeInTheDocument();
    expect(screen.queryByText(ru.backings.autopilotMusic.keepVideoSound)).not.toBeInTheDocument();
    const toggle = screen.getByLabelText(ru.backings.autopilotMusic.toggleAria(false));
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ mode: "trending", keepVideoSound: false, track: null }),
    );
  });

  it("defaults to trending music with the reel sound off", () => {
    expect(DEFAULT_AUTOPILOT_MUSIC).toEqual({ mode: "trending", keepVideoSound: false, track: null });
    renderMusic();
    expect(screen.getByLabelText(ru.backings.autopilotMusic.toggleAria(true))).toBeChecked();
    expect(screen.getByText(ru.backings.autopilotMusic.keepVideoSound)).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("shows keep-video-sound only when trending is on", () => {
    renderMusic({
      value: { mode: "trending", keepVideoSound: true, track: null },
    });
    expect(screen.getByLabelText(ru.backings.autopilotMusic.toggleAria(true))).toBeChecked();
    expect(screen.getByText(ru.backings.autopilotMusic.keepVideoSound)).toBeInTheDocument();
    expect(screen.queryByText(/TikTok/i)).not.toBeInTheDocument();
  });

  it("hides the block when the migration is missing", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotMusicApiContext.Provider value={null}>
          <AutopilotPanel
            state={{ enabled: true, available: true, tomorrowReady: 1, tomorrowNeeded: 3, shortage: false }}
            onToggle={vi.fn()}
          />
        </AutopilotMusicApiContext.Provider>
      </LangProvider>,
    );
    expect(screen.queryByTestId("autopilot-music")).not.toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilot)).toBeInTheDocument();
  });
});
