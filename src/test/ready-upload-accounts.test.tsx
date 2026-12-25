import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ReadyUpload } from "@/components/cabinet/ReadyUpload";
import { PublishAccessContext } from "@/components/cabinet/publish-access-context";

vi.mock("@/lib/ready-upload.functions", () => ({ importReady: vi.fn() }));
afterEach(() => cleanup());

describe("Загрузка готового MP4 в медиаплан: выбор аккаунтов", () => {
  it("показывает все подключённые Instagram из social_accounts, а не только основной", () => {
    render(
      <PublishAccessContext.Provider
        value={{
          enforced: false,
          accounts: {},
          socialAccounts: [
            { id: "avr", platform: "instagram", username: "avrora.broker", autopilot: true, primary: true, connectedAt: "" },
            { id: "two", platform: "instagram", username: "second.one", autopilot: true, primary: false, connectedAt: "" },
          ],
        }}
      >
        <ReadyUpload
          day="2026-12-27"
          today="2026-12-25"
          slots={["09:00"]}
          busyTimes={[]}
          connected={{ instagram: { username: "avrora.broker" }, tiktok: null }}
          en={false}
          publish={vi.fn()}
        />
      </PublishAccessContext.Provider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Загрузить свой ролик" }));
    expect(screen.getByTestId("ready-upload-account-avr")).toHaveTextContent("@avrora.broker");
    expect(screen.getByTestId("ready-upload-account-two")).toHaveTextContent("@second.one");
    expect(screen.queryByText(/masyana/)).toBeNull();
  });
});
