import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutopilotPanel, type AutopilotPanelState } from "@/components/cabinet/AutopilotPanel";
import { AutopilotSheet } from "@/components/cabinet/AutopilotSheet";
import { DEFAULT_AUTOPILOT_FLAGS } from "@/lib/autopilot-flags";
import { shouldAutopilotGenerateCover } from "@/lib/auto-schedule.server";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

const baseState: AutopilotPanelState = {
  enabled: true,
  available: true,
  tomorrowReady: 3,
  tomorrowNeeded: 3,
  shortage: false,
  backingsCount: 6,
  planOnly: false,
  publish: true,
  generateCover: false,
};

describe("autopilot cover generation rules", () => {
  it("defaults generateCover flag to false", () => {
    expect(DEFAULT_AUTOPILOT_FLAGS.generateCover).toBe(false);
  });

  it("generates cover in autopilot only when toggle is on and cover is missing", () => {
    expect(shouldAutopilotGenerateCover({ existingCoverPath: null, autopilotGenerateCover: false })).toBe(false);
    expect(shouldAutopilotGenerateCover({ existingCoverPath: undefined, autopilotGenerateCover: false })).toBe(false);
    expect(
      shouldAutopilotGenerateCover({
        existingCoverPath: "u/o-cover-1.jpg",
        autopilotGenerateCover: false,
      }),
    ).toBe(false);
    expect(
      shouldAutopilotGenerateCover({
        existingCoverPath: "u/o-cover-1.jpg",
        autopilotGenerateCover: true,
      }),
    ).toBe(false);
    expect(shouldAutopilotGenerateCover({ existingCoverPath: null, autopilotGenerateCover: true })).toBe(true);
    expect(shouldAutopilotGenerateCover({ existingCoverPath: "   ", autopilotGenerateCover: true })).toBe(true);
  });

  it("never auto-generates covers in manual/scheduled publish (cabinet.functions.ts)", () => {
    const src = readFileSync(resolve(process.cwd(), "src/lib/cabinet.functions.ts"), "utf8");
    expect(src).not.toMatch(/generateAndSaveReelCover|generateReelCover/);
  });
});

describe("AutopilotPanel & AutopilotSheet cover toggle", () => {
  it("renders cover toggle directly in Autopilot settings even when planOnly is false", () => {
    const onToggleGenerateCover = vi.fn();
    render(
      <LangProvider initialLang="ru">
        <AutopilotPanel
          state={baseState}
          planOnly={false}
          onToggle={vi.fn()}
          onToggleGenerateCover={onToggleGenerateCover}
        />
      </LangProvider>,
    );

    const sw = screen.getByTestId("autopilot-generate-cover-switch");
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/Генерировать обложку|Generate cover/)).toBeTruthy();

    fireEvent.click(sw);
    expect(onToggleGenerateCover).toHaveBeenCalledWith(true);
  });

  it("renders cover toggle inside AutopilotSheet and reflects enabled state", () => {
    const onToggleGenerateCover = vi.fn();
    render(
      <LangProvider initialLang="ru">
        <AutopilotSheet
          open
          onClose={vi.fn()}
          state={{ ...baseState, generateCover: true, onToggle: vi.fn() }}
          onToggle={vi.fn()}
          onToggleGenerateCover={onToggleGenerateCover}
        />
      </LangProvider>,
    );

    const sw = screen.getByTestId("autopilot-generate-cover-switch");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(sw);
    expect(onToggleGenerateCover).toHaveBeenCalledWith(false);
  });

  it("hides cover toggle when autopilot is locked", () => {
    render(
      <LangProvider initialLang="ru">
        <AutopilotPanel
          state={{ ...baseState, locked: true }}
          onToggle={vi.fn()}
          onToggleGenerateCover={vi.fn()}
        />
      </LangProvider>,
    );
    expect(screen.queryByTestId("autopilot-generate-cover-switch")).toBeNull();
  });
});
