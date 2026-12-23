import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutopilotReelTypeSettings } from "@/components/cabinet/AutopilotReelTypeSettings";
import { AutopilotReelTypeApiContext } from "@/components/cabinet/autopilot-reel-type-context";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import {
  DEFAULT_AUTOPILOT_REEL_TYPE,
  nextAutopilotReelStyle,
  parseAutopilotReelType,
  type AutopilotReelTypeApi,
} from "@/lib/autopilot-reel-type";

afterEach(cleanup);

function renderSetting(patch: Partial<AutopilotReelTypeApi> = {}) {
  const save = vi.fn(async () => ({ ok: true }));
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotReelTypeApiContext.Provider
        value={{ value: DEFAULT_AUTOPILOT_REEL_TYPE, editable: true, save, ...patch }}
      >
        <AutopilotReelTypeSettings />
      </AutopilotReelTypeApiContext.Provider>
    </LangProvider>,
  );
  return save;
}

describe("autopilot reel type", () => {
  it("defaults to scenario and parses unknown values to scenario", () => {
    expect(DEFAULT_AUTOPILOT_REEL_TYPE).toBe("scenario");
    expect(parseAutopilotReelType("scenario")).toBe("scenario");
    expect(parseAutopilotReelType("simple")).toBe("simple");
    expect(parseAutopilotReelType("x")).toBe("scenario");
    expect(parseAutopilotReelType(null)).toBe("scenario");
  });

  it("always picks scenario style for autopilot batches", () => {
    expect(nextAutopilotReelStyle("simple", "simple")).toBe("scenario");
    expect(nextAutopilotReelStyle("scenario", "scenario")).toBe("scenario");
    expect(nextAutopilotReelStyle("alternate", null)).toBe("scenario");
    expect(nextAutopilotReelStyle("alternate", "scenario")).toBe("scenario");
    expect(nextAutopilotReelStyle("alternate", "simple")).toBe("scenario");
  });

  it("shows unified scenario format without template simple toggle", () => {
    renderSetting();
    expect(screen.getByText(ru.backings.autopilotReelType.title)).toBeInTheDocument();
    expect(screen.getByTestId("autopilot-reel-type-scenario")).toBeInTheDocument();
    expect(screen.queryByTestId("autopilot-reel-type-simple")).not.toBeInTheDocument();
    expect(screen.queryByTestId("autopilot-reel-type-alternate")).not.toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotReelType.scenarioHint)).toBeInTheDocument();
  });

  it("is hidden without the migration", () => {
    renderSetting({ editable: false });
    expect(screen.queryByTestId("autopilot-reel-type")).not.toBeInTheDocument();
  });

  it("copy uses only the short dash", () => {
    const copy = JSON.stringify(ru.backings.autopilotReelType);
    expect(copy).not.toMatch(/[—–]/);
    expect(copy).not.toMatch(/парти/i);
  });

  it("autopilot always builds scenario reels and remembers it", () => {
    const src = readFileSync("src/lib/gallery-autopilot.server.ts", "utf8");
    expect(src).toContain('const style: ReelStyle = "scenario"');
    expect(src).toContain('style: "scenario"');
    expect(src).toContain("saveAutopilotReelTypeLast(args.userId, style)");
    const migration = readFileSync("drizzle/migrations/0041_autopilot_reel_type.sql", "utf8");
    expect(migration).toContain("DEFAULT 'alternate'");
    expect(migration).toContain("set_profile_autopilot_reel_type");
  });
});
