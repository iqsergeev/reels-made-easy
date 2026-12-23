import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { evaluateAutopilotSupply } from "@/lib/autopilot-supply";
import { AutopilotDot } from "@/components/cabinet/AutopilotDot";
import { SubscriptionStatus } from "@/components/cabinet/SubscriptionStatus";
import { AutopilotSupplyBanner } from "@/components/cabinet/AutopilotSupplyBanner";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(cleanup);

function wrap(ui: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      {ui}
    </LangProvider>,
  );
}

describe("evaluateAutopilotSupply", () => {
  it("returns no warning when autopilot is off, locked, or waiting for subscription", () => {
    expect(evaluateAutopilotSupply({ enabled: false, backingsCount: 0, tomorrowReady: 0, tomorrowNeeded: 3 }).warning).toBe(false);
    expect(evaluateAutopilotSupply({ enabled: true, locked: true, backingsCount: 0, tomorrowReady: 0, tomorrowNeeded: 3 }).warning).toBe(false);
    expect(evaluateAutopilotSupply({ enabled: true, waitingForPlan: true, backingsCount: 0, tomorrowReady: 0, tomorrowNeeded: 3 }).warning).toBe(false);
  });

  it("returns no warning when backings >= 3 and upcoming content >= 2", () => {
    const res = evaluateAutopilotSupply({ enabled: true, backingsCount: 3, tomorrowReady: 2, tomorrowNeeded: 3 });
    expect(res.warning).toBe(false);
    expect(res.reason).toBeNull();
  });

  it("detects 0 backings and 0 upcoming content", () => {
    const res = evaluateAutopilotSupply({ enabled: true, backingsCount: 0, shortage: true, tomorrowReady: 0, tomorrowNeeded: 3 });
    expect(res.warning).toBe(true);
    expect(res.reason).toBe("no_backings_and_content");
    expect(res.missingBackings).toBe(true);
    expect(res.missingContent).toBe(true);
  });

  it("detects 0 backings when tomorrow content is filled", () => {
    const res = evaluateAutopilotSupply({ enabled: true, backingsCount: 0, tomorrowReady: 3, tomorrowNeeded: 3 });
    expect(res.warning).toBe(true);
    expect(res.reason).toBe("no_backings");
  });

  it("detects low backings (1-2)", () => {
    const res = evaluateAutopilotSupply({ enabled: true, backingsCount: 2, tomorrowReady: 3, tomorrowNeeded: 3 });
    expect(res.warning).toBe(true);
    expect(res.reason).toBe("low_backings");
    expect(res.lowBackings).toBe(true);
  });

  it("detects missing or low upcoming content even when backings >= 3", () => {
    const none = evaluateAutopilotSupply({ enabled: true, backingsCount: 5, tomorrowReady: 0, tomorrowNeeded: 3 });
    expect(none.warning).toBe(true);
    expect(none.reason).toBe("no_content");

    const low = evaluateAutopilotSupply({ enabled: true, backingsCount: 5, tomorrowReady: 1, tomorrowNeeded: 3 });
    expect(low.warning).toBe(true);
    expect(low.reason).toBe("low_content");
  });
});

describe("AutopilotDot & SubscriptionStatus yellow warning state", () => {
  it("renders amber dot when on and warning is true", () => {
    render(<AutopilotDot on warning />);
    const dot = screen.getByTestId("autopilot-dot");
    expect(dot.getAttribute("data-on")).toBe("true");
    expect(dot.getAttribute("data-warning")).toBe("true");
    expect(dot.innerHTML).toContain("bg-amber-400");
  });

  it("renders yellow warning state on compact and full SubscriptionStatus pills", () => {
    const onOpen = vi.fn();
    wrap(
      <SubscriptionStatus
        active
        compact
        autopilotOn
        autopilotWarning
        autopilotWarningLabel={ru.subStatus.autopilotWarningBackings}
        onSubscribe={vi.fn()}
        onOpenAutopilot={onOpen}
      />,
    );
    const pill = screen.getByTestId("subscription-status-compact");
    expect(pill.getAttribute("data-autopilot")).toBe("warning");
    expect(pill.textContent).toBe(ru.subStatus.autopilotWarningBackings);
    expect(pill.className).toContain("border-amber-400/55");
    expect(screen.getByTestId("autopilot-dot").getAttribute("data-warning")).toBe("true");
    fireEvent.click(pill);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(document.body.textContent ?? "").not.toMatch(/тариф|контент-завод/i);
  });
});

describe("AutopilotSupplyBanner & AutopilotPanel", () => {
  it("shows clear Russian warning and wires CTA buttons & dismiss", () => {
    const onAdd = vi.fn();
    const onOki = vi.fn();
    const onDismiss = vi.fn();
    const supply = evaluateAutopilotSupply({ enabled: true, backingsCount: 0, tomorrowReady: 0, tomorrowNeeded: 3 });

    wrap(
      <AutopilotSupplyBanner
        supply={supply}
        tomorrowReady={0}
        tomorrowNeeded={3}
        onAddBackings={onAdd}
        onOpenChat={onOki}
        onDismiss={onDismiss}
      />,
    );

    const banner = screen.getByTestId("autopilot-supply-banner");
    expect(banner.textContent).toContain("Подложек 0");
    expect(banner.textContent).not.toContain("—");
    expect(banner.textContent).not.toMatch(/контент-завод|тариф/i);

    fireEvent.click(screen.getByTestId("autopilot-supply-add-backings"));
    expect(onAdd).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("autopilot-supply-open-oki"));
    expect(onOki).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("autopilot-supply-dismiss"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("shows yellow warning box in AutopilotPanel when backings are low", () => {
    const onUpload = vi.fn();
    const onChat = vi.fn();
    wrap(
      <AutopilotPanel
        state={{
          enabled: true,
          available: true,
          tomorrowReady: 3,
          tomorrowNeeded: 3,
          shortage: false,
          backingsCount: 2,
        }}
        onToggle={vi.fn()}
        onUploadMore={onUpload}
        onOpenChat={onChat}
      />,
    );
    expect(screen.getByTestId("autopilot-dot").getAttribute("data-warning")).toBe("true");
    const box = screen.getByTestId("autopilot-supply-warning");
    expect(box.textContent).toContain("Подложек осталось 2");
    fireEvent.click(screen.getByRole("button", { name: ru.backings.autopilotCreateInOki }));
    expect(onChat).toHaveBeenCalledTimes(1);
  });
});

describe("AutopilotSupplyBanner direct backing upload", () => {
  it("opens the file picker synchronously on tap and uploads with progress", async () => {
    const supply = evaluateAutopilotSupply({ enabled: true, backingsCount: 2, tomorrowReady: 3, tomorrowNeeded: 3 });
    const onUploaded = vi.fn();
    const onAdd = vi.fn();
    const api = {
      uploadInit: vi.fn(async () => ({ ok: true as const, overlayId: "o1", filePath: "p", uploadUrl: "u", token: "t" })),
      uploadFile: vi.fn(async (_u: string, _f: File, onP?: (p: number) => void) => { onP?.(45); return true; }),
      confirm: vi.fn(async () => ({ ok: true as const, overlay: { id: "o1" } as never })),
      remove: vi.fn(async () => ({ ok: true })),
    };
    wrap(<AutopilotSupplyBanner supply={supply} onAddBackings={onAdd} onBackingsUploaded={onUploaded} uploadApi={api} />);
    const input = screen.getByTestId("autopilot-supply-file-input") as HTMLInputElement;
    expect(input.accept).toBe("video/*");
    expect(input.multiple).toBe(true);
    const clickSpy = vi.spyOn(input, "click");
    fireEvent.click(screen.getByTestId("autopilot-supply-add-backings"));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(onAdd).not.toHaveBeenCalled();
    const file = new File(["x"], "a.mp4", { type: "video/mp4" });
    fireEvent.change(input, { target: { files: [file] } });
    await vi.waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1), { timeout: 8000 });
    expect(api.uploadInit).toHaveBeenCalledTimes(1);
  });
});
