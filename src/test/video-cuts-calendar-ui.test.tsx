import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { list, place, publish, save } = vi.hoisted(() => ({
  list: vi.fn(),
  place: vi.fn(),
  publish: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => ({}),
}));
vi.mock("@/lib/video-cuts.functions", () => ({
  listVideoCuts: list,
  startVideoCut: vi.fn(),
  saveVideoCutClip: save,
  deleteVideoCut: vi.fn(),
}));
vi.mock("@/lib/video-cuts-calendar.functions", () => ({ placeVideoCutClips: place }));
vi.mock("@/lib/cabinet.functions", () => ({ publishOutputs: publish }));

import { VideoCutsStudio } from "@/components/cabinet/VideoCutsStudio";
import { PublishAccessContext } from "@/components/cabinet/publish-access-context";
import { LangProvider } from "@/lib/i18n";
import type { PublishAccess } from "@/lib/account-addons";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const job = (
  calendar: { outputId: string; scheduledFor: string; publishStatus: string } | null = null,
) => ({
  id: "11111111-1111-4111-8111-111111111111",
  status: "ready",
  sourceUrl: "https://www.youtube.com/watch?v=abcdefghijk",
  title: "Видео",
  createdAt: new Date().toISOString(),
  failCode: null,
  batchId: calendar ? "22222222-2222-4222-8222-222222222222" : null,
  clips: [
    {
      id: "33333333-3333-4333-8333-333333333333",
      sequence: 1,
      startSec: 10,
      endSec: 30,
      caption: "Подпись #тег",
      selected: true,
      url: null,
      downloadUrl: null,
      calendar,
    },
  ],
});

function renderStudio(
  access: PublishAccess = { enforced: false, accounts: {} },
  connected = { instagram: { username: "me" }, tiktok: null },
) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <PublishAccessContext.Provider value={access}>
        <VideoCutsStudio connected={connected} slots={["09:00", "13:00", "18:00"]} />
      </PublishAccessContext.Provider>
    </LangProvider>,
  );
}

describe("video cuts → calendar", () => {
  it("puts picked clips into the nearest free slot and schedules the post for chosen networks", async () => {
    list.mockResolvedValue({ jobs: [job()] });
    place.mockResolvedValue({
      ok: true,
      batchId: "22222222-2222-4222-8222-222222222222",
      placements: [
        {
          clipId: "33333333-3333-4333-8333-333333333333",
          outputId: "44444444-4444-4444-8444-444444444444",
          scheduledFor: "2030-01-01T06:00:00.000Z",
        },
      ],
    });
    publish.mockResolvedValue({ ok: true, published: 1, failed: 0 });
    renderStudio();
    fireEvent.click(await screen.findByTestId("video-cuts-to-calendar"));
    expect(await screen.findByText("Ближайшие свободные слоты")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Поставить в медиаплан" }));
    await waitFor(() => expect(place).toHaveBeenCalledOnce());
    expect(place.mock.calls[0]![0].data).toMatchObject({
      mode: "nearest",
      clipIds: ["33333333-3333-4333-8333-333333333333"],
    });
    await waitFor(() => expect(publish).toHaveBeenCalledOnce());
    expect(publish.mock.calls[0]![0].data).toMatchObject({
      batchId: "22222222-2222-4222-8222-222222222222",
      outputIds: ["44444444-4444-4444-8444-444444444444"],
      mode: "schedule",
      platforms: ["instagram"],
    });
  });

  it("without networks only places into the calendar, nothing is published", async () => {
    list.mockResolvedValue({ jobs: [job()] });
    place.mockResolvedValue({
      ok: true,
      batchId: "22222222-2222-4222-8222-222222222222",
      placements: [],
    });
    renderStudio(undefined, { instagram: null, tiktok: null } as never);
    fireEvent.click(await screen.findByTestId("video-cuts-to-calendar"));
    expect(await screen.findByText(/клип просто встанет в медиаплан/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Поставить в медиаплан" }));
    await waitFor(() => expect(place).toHaveBeenCalledOnce());
    expect(publish).not.toHaveBeenCalled();
  });

  it("without the account add-on hides «Опубликовать сейчас»", async () => {
    list.mockResolvedValue({ jobs: [job()] });
    renderStudio({
      enforced: true,
      accounts: { instagram: { covered: false } },
    } as unknown as PublishAccess);
    expect(await screen.findByTestId("video-cuts-addon-only")).toBeInTheDocument();
    expect(screen.queryByTestId("video-cuts-publish-now")).toBeNull();
    expect(screen.getByTestId("video-cuts-to-calendar")).toBeEnabled();
  });

  it("shows where a clip already stands in the calendar and does not offer it again", async () => {
    list.mockResolvedValue({
      jobs: [
        job({
          outputId: "44444444-4444-4444-8444-444444444444",
          scheduledFor: "2030-01-01T06:00:00.000Z",
          publishStatus: "none",
        }),
      ],
    });
    renderStudio();
    expect(await screen.findByTestId("video-cut-in-calendar")).toHaveTextContent("В медиаплане:");
    expect(screen.getByTestId("video-cuts-to-calendar")).toBeDisabled();
    expect(screen.getByTestId("video-cuts-publish-now")).toBeEnabled();
  });
});
