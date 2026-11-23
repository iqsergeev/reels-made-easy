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
  it("defaults to alternate and parses unknown values to the default", () => {
    expect(DEFAULT_AUTOPILOT_REEL_TYPE).toBe("alternate");
    expect(parseAutopilotReelType("scenario")).toBe("scenario");
    expect(parseAutopilotReelType("simple")).toBe("simple");
    expect(parseAutopilotReelType("x")).toBe("alternate");
    expect(parseAutopilotReelType(null)).toBe("alternate");
  });

  it("picks the next batch style round-robin for alternate", () => {
    expect(nextAutopilotReelStyle("simple", "simple")).toBe("simple");
    expect(nextAutopilotReelStyle("scenario", "scenario")).toBe("scenario");
    expect(nextAutopilotReelStyle("alternate", null)).toBe("scenario");
    expect(nextAutopilotReelStyle("alternate", "scenario")).toBe("simple");
    expect(nextAutopilotReelStyle("alternate", "simple")).toBe("scenario");
  });

  it("shows three choices and saves immediately", async () => {
    const save = renderSetting();
    expect(screen.getByText(ru.backings.autopilotReelType.title)).toBeInTheDocument();
    expect(screen.getByTestId("autopilot-reel-type-alternate")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByText(ru.backings.autopilotReelType.alternateHint)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("autopilot-reel-type-scenario"));
    await waitFor(() => expect(save).toHaveBeenCalledWith("scenario"));
    expect(screen.getByTestId("autopilot-reel-type-scenario")).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("rolls back and shows an error when saving fails", async () => {
    const save = vi.fn(async () => ({ ok: false }));
    renderSetting({ value: "simple", save });
    fireEvent.click(screen.getByTestId("autopilot-reel-type-alternate"));
    await waitFor(() =>
      expect(screen.getByText(ru.backings.autopilotSaveError)).toBeInTheDocument(),
    );
    expect(screen.getByTestId("autopilot-reel-type-simple")).toHaveAttribute(
      "aria-checked",
      "true",
    );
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

  it("autopilot builds the chosen style and remembers it for alternation", () => {
    const src = readFileSync("src/lib/gallery-autopilot.server.ts", "utf8");
    expect(src).toContain("nextAutopilotReelStyle(reelType.type, reelType.last)");
    expect(src).toContain('...(style === "scenario" ? { style } : {})');
    expect(src).toContain("saveAutopilotReelTypeLast(args.userId, style)");
    const migration = readFileSync("drizzle/migrations/0041_autopilot_reel_type.sql", "utf8");
    expect(migration).toContain("DEFAULT 'alternate'");
    expect(migration).toContain("set_profile_autopilot_reel_type");
  });
});
