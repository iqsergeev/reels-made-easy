import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-25T09:00:00+03:00"));
});
afterAll(() => {
  vi.useRealTimers();
});
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const importReady = vi.fn(async (_arg: { data: FormData }) => ({ id: "o1", batchId: "b1" }));
vi.mock("@/lib/ready-upload.functions", () => ({ importReady: (arg: { data: FormData }) => importReady(arg) }));
vi.mock("@/lib/instagram-trial.functions", () => ({
  getInstagramReelsMode: vi.fn(async () => ({ setting: { mode: "trial", graduation: "SS_PERFORMANCE" }, editable: true })),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

import { ReadyUpload } from "@/components/cabinet/ReadyUpload";
import { PublishAccessContext } from "@/components/cabinet/publish-access-context";

afterEach(() => {
  cleanup();
  importReady.mockClear();
});

function open(socialAccounts: { id: string; platform: "instagram" | "tiktok"; username: string; autopilot: boolean; primary: boolean; connectedAt: string }[]) {
  const publish = vi.fn(async () => ({ ok: true as const }));
  render(
    <PublishAccessContext.Provider value={{ enforced: false, accounts: {}, socialAccounts }}>
      <ReadyUpload
        day="2026-12-27"
        today="2026-12-25"
        slots={["09:00"]}
        busyTimes={[]}
        connected={{ instagram: socialAccounts.some((a) => a.platform === "instagram") ? { username: "avrora.broker" } : null, tiktok: null }}
        en={false}
        publish={publish}
      />
    </PublishAccessContext.Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Загрузить свой ролик" }));
  return { publish };
}

describe("Загрузка своего MP4: режим Reels в Instagram", () => {
  it("показывает «Пробный» и «В ленту», выбранный режим уходит в загрузку и публикацию", async () => {
    const { publish } = open([
      { id: "avr", platform: "instagram", username: "avrora.broker", autopilot: true, primary: true, connectedAt: "" },
    ]);
    expect(screen.getByTestId("ready-upload-reels-mode")).toBeInTheDocument();
    expect(screen.getByTestId("ready-upload-reels-trial")).toHaveTextContent("Пробный");
    expect(screen.getByTestId("ready-upload-reels-feed")).toHaveTextContent("В ленту");
    await waitFor(() => expect(screen.getByTestId("ready-upload-reels-trial").getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(screen.getByTestId("ready-upload-reels-feed"));
    expect(screen.getByTestId("ready-upload-reels-feed").getAttribute("aria-checked")).toBe("true");

    const file = new File([new Uint8Array(128)], "clip.mp4", { type: "video/mp4" });
    fireEvent.change(screen.getByLabelText("MP4"), { target: { files: [file] } });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Описание" } });
    fireEvent.click(screen.getByRole("button", { name: "09:00" }));
    fireEvent.click(screen.getByRole("button", { name: "Запланировать" }));
    await waitFor(() => expect(publish).toHaveBeenCalled());
    const form = importReady.mock.calls[0]![0].data;
    expect(form.get("reelsMode")).toBe("feed");
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({ reels: { mode: "feed", graduation: "SS_PERFORMANCE" } }),
    );
  });

  it("без Instagram выбора режима нет", () => {
    open([{ id: "tt", platform: "tiktok", username: "avatarsergeev", autopilot: true, primary: true, connectedAt: "" }]);
    expect(screen.queryByTestId("ready-upload-reels-mode")).toBeNull();
  });
});
