import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutopilotStatusIndicator } from "@/components/cabinet/AutopilotStatusIndicator";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(cleanup);

function renderIndicator(
  patch: Partial<Parameters<typeof AutopilotStatusIndicator>[0]["state"]> = {},
  onOpen = vi.fn(),
) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotStatusIndicator
        state={{
          enabled: true,
          available: true,
          tomorrowReady: 2,
          tomorrowNeeded: 3,
          ...patch,
        }}
        onOpen={onOpen}
      />
    </LangProvider>,
  );
  return onOpen;
}

describe("AutopilotStatusIndicator", () => {
  it("shows Автопилот включён, the tomorrow buffer, and opens Profile on click", () => {
    const onOpen = renderIndicator();
    expect(screen.getByTestId("autopilot-indicator")).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotOnLabel)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotTomorrow(2, 3))).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("autopilot-indicator"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("shows Автопилот выключен and hides the buffer", () => {
    renderIndicator({ enabled: false });
    expect(screen.getByText(ru.backings.autopilotOffLabel)).toBeInTheDocument();
    expect(screen.queryByText(ru.backings.autopilotTomorrow(2, 3))).not.toBeInTheDocument();
  });
});
