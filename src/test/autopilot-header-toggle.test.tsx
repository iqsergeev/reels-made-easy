import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutopilotHeaderToggle } from "@/components/cabinet/AutopilotHeaderToggle";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(cleanup);

function renderToggle(
  patch: Partial<Parameters<typeof AutopilotHeaderToggle>[0]["state"]> = {},
  onToggle = vi.fn(),
  onOpen = vi.fn(),
  onOpenPlan = vi.fn(),
) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotHeaderToggle
        state={{
          enabled: true,
          available: true,
          waitingForPlan: false,
          busy: false,
          ...patch,
        }}
        onToggle={onToggle}
        onOpen={onOpen}
        onOpenPlan={onOpenPlan}
      />
    </LangProvider>,
  );
  return { onToggle, onOpen, onOpenPlan };
}

describe("AutopilotHeaderToggle", () => {
  it("shows the on state as a switch and opens a compact menu from the label", async () => {
    const { onOpen, onToggle } = renderToggle();
    const root = screen.getByTestId("autopilot-header-toggle");
    expect(root).toHaveAttribute("data-state", "on");
    expect(root).toHaveTextContent(ru.backings.autopilotOnLabel);
    expect(root).toHaveTextContent(ru.backings.autopilotShortOn);
    const sw = screen.getByRole("switch", { name: ru.backings.autopilotAria(true) });
    expect(sw).toBeChecked();
    expect(sw).toHaveAttribute("aria-checked", "true");
    const label = screen.getByTestId("autopilot-label");
    label.focus();
    fireEvent.keyDown(label, { key: "Enter" });
    expect(await screen.findByTestId("autopilot-menu")).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotAcceptBackings)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotAutoPublish)).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("makes the label look like a link without touching the switch", () => {
    const { onOpen, onToggle, onOpenPlan } = renderToggle({ enabled: false, waitingForPlan: true });
    const label = screen.getByTestId("autopilot-label");
    expect(label.className).toMatch(/underline/);
    expect(label.className).toMatch(/decoration-dotted/);
    expect(label.querySelector("svg")).toBeTruthy();
    const sw = screen.getByRole("switch");
    expect(sw).not.toBeChecked();
    fireEvent.click(label);
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
    expect(onToggle).not.toHaveBeenCalled();
    expect(sw).not.toBeChecked();
  });

  it("shows the off state and turns on without a confirm", () => {
    const { onToggle } = renderToggle({ enabled: false });
    const root = screen.getByTestId("autopilot-header-toggle");
    expect(root).toHaveAttribute("data-state", "off");
    expect(root).toHaveTextContent(ru.backings.autopilotOffLabel);
    const sw = screen.getByRole("switch", { name: ru.backings.autopilotAria(false) });
    expect(sw).not.toBeChecked();
    fireEvent.click(sw);
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(screen.queryByText(ru.backings.autopilotOffConfirmTitle)).not.toBeInTheDocument();
  });

  it("asks to confirm before turning off, and cancel keeps it on", () => {
    const { onToggle } = renderToggle();
    fireEvent.click(screen.getByRole("switch", { name: ru.backings.autopilotAria(true) }));
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByText(ru.backings.autopilotOffConfirmTitle)).toBeInTheDocument();
    expect(screen.getByText(ru.backings.autopilotOffConfirmText)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.backings.autopilotOffConfirmCancel }));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("turns off after confirm", () => {
    const { onToggle } = renderToggle();
    fireEvent.click(screen.getByRole("switch", { name: ru.backings.autopilotAria(true) }));
    fireEvent.click(screen.getByRole("button", { name: ru.backings.autopilotOffConfirmAction }));
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it("opens the plan picker instead of turning on when the subscription is waiting", () => {
    const { onToggle, onOpen, onOpenPlan } = renderToggle({ enabled: false, waitingForPlan: true });
    const root = screen.getByTestId("autopilot-header-toggle");
    expect(root).toHaveAttribute("data-state", "waiting");
    expect(root).toHaveTextContent(ru.backings.autopilotWaitingLabel);
    const sw = screen.getByRole("switch", { name: ru.backings.autopilotWaitingHeaderAria });
    expect(sw).not.toBeChecked();
    fireEvent.click(sw);
    expect(onToggle).not.toHaveBeenCalled();
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: ru.backings.autopilotWaitingLabel }));
    expect(onOpenPlan).toHaveBeenCalledTimes(2);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("disables the switch while saving", () => {
    renderToggle({ busy: true });
    expect(screen.getByRole("switch")).toBeDisabled();
  });

  it("hides when the setting is not available", () => {
    renderToggle({ available: false });
    expect(screen.queryByTestId("autopilot-header-toggle")).not.toBeInTheDocument();
  });
});
