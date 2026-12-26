import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AutopilotSheet } from "@/components/cabinet/AutopilotSheet";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

const base = {
  enabled: true,
  available: true,
  tomorrowReady: 2,
  tomorrowNeeded: 3,
  shortage: false,
  locked: false,
  publish: false,
  onToggle: vi.fn(),
};

function sheet(patch: Record<string, unknown>, onTogglePublish = vi.fn()) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotSheet open onClose={() => undefined} state={{ ...base, ...patch }} onToggle={vi.fn()} onTogglePublish={onTogglePublish} />
    </LangProvider>,
  );
  return onTogglePublish;
}

describe("«Публиковать сам» в окне автопилота", () => {
  it("виден при включённом автопилоте, даже если режим не «только в медиаплан»", () => {
    sheet({ planOnly: false });
    expect(screen.getByTestId("autopilot-publish-switch")).toBeInTheDocument();
  });

  it("не блокируется, пока автопилот занят сборкой; включение - после подтверждения", () => {
    const onTogglePublish = sheet({ planOnly: true, busy: true });
    const sw = screen.getByTestId("autopilot-publish-switch");
    expect(sw).not.toBeDisabled();
    fireEvent.click(sw);
    fireEvent.click(screen.getByTestId("autopilot-publish-confirm-yes"));
    expect(onTogglePublish).toHaveBeenCalledWith(true);
  });

  it("досборка автопилота всегда снимает «занято», даже если эффект перезапустился", () => {
    const src = readFileSync(join(__dirname, "..", "routes", "_authenticated", "cabinet.tsx"), "utf8");
    expect(src).toContain("if (autopilotResumeGen.current === gen) setAutopilotBusy(false);");
    expect(src).not.toContain("if (!cancelled) setAutopilotBusy(false);");
  });
});
