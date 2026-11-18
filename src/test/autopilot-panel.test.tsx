import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(cleanup);

function renderPanel(patch: Partial<Parameters<typeof AutopilotPanel>[0]["state"]> = {}, onToggle = vi.fn(), onUploadMore?: () => void) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotPanel
        state={{
          enabled: true,
          available: true,
          tomorrowReady: 3,
          tomorrowNeeded: 3,
          shortage: false,
          ...patch,
        }}
        onToggle={onToggle}
        onUploadMore={onUploadMore}
      />
    </LangProvider>,
  );
  return onToggle;
}

describe("AutopilotPanel", () => {
  it("shows включён / выключен and the tomorrow buffer", () => {
    renderPanel();
    expect(screen.getByText(ru.backings.autopilot)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotOnState)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotTomorrow(3, 3))).toBeInTheDocument();
    expect(screen.getByLabelText(ru.backings.autopilotAria(true))).toBeChecked();
  });

  it("shows the off state and hides the buffer", () => {
    renderPanel({ enabled: false, tomorrowReady: 0, tomorrowNeeded: 3 });
    expect(screen.getByText(ru.backings.autopilotOffState)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotOff)).toBeInTheDocument();
    expect(screen.queryByText(ru.backings.autopilotTomorrow(0, 3))).not.toBeInTheDocument();
  });

  it("asks to upload a clip only when the library is empty", () => {
    const upload = vi.fn();
    renderPanel({ tomorrowReady: 1, shortage: true }, vi.fn(), upload);
    expect(screen.getByText(ru.backings.autopilotShortage)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.backings.uploadMore }));
    expect(upload).toHaveBeenCalledTimes(1);
  });
});
