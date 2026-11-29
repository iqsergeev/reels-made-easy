import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { useContext } from "react";
import { ChatVideoFlow, type ChatVideoFlowProps } from "@/components/cabinet/ChatVideoFlow";
import { ChatVideoTimelineCtx } from "@/components/cabinet/chat-video-timeline-ctx";
import { LangProvider } from "@/lib/i18n";

const batchId = "a6451b26-8210-411e-b204-52b842736297";

vi.mock("@tanstack/react-start", async (orig) => ({ ...(await orig<typeof import("@tanstack/react-start")>()), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/reel-batches.functions", () => ({ createReelBatch: vi.fn() }));
vi.mock("@/lib/chat-videos.functions", () => ({
  getChatVideos: vi.fn(async () => ({
    ok: true,
    batches: [
      {
        id: "a6451b26-8210-411e-b204-52b842736297",
        status: "ready",
        videos: [
          {
            id: "0766519b-37de-4ed9-885e-2fada0d4a331",
            batchId: "a6451b26-8210-411e-b204-52b842736297",
            hook: "Хук",
            caption: "",
            url: "https://example.test/v.mp4?token=a",
            downloadUrl: "https://example.test/v.mp4?token=a&download=",
            publishStatus: "none",
            scheduledFor: null,
          },
        ],
      },
    ],
  })),
}));

afterEach(cleanup);

function Host() {
  const api = useContext(ChatVideoTimelineCtx)!;
  return (
    <div>
      {api.jobs.map((job) => (
        <api.JobBlock key={job.key} job={job} />
      ))}
    </div>
  );
}

function props(extra: Partial<ChatVideoFlowProps> = {}): ChatVideoFlowProps {
  return {
    jobs: [{ key: "1-a", hook: "Хук", caption: "", stage: "queued", batchId }],
    setJobs: () => {},
    store: { backings: [], markUsed: () => {} } as never,
    niche: null,
    paid: false,
    email: null,
    total: 3,
    paywall: false,
    onPaywall: () => {},
    connected: { instagram: null, tiktok: null, facebook: null } as never,
    onPublish: async () => ({ ok: true }),
    onQueued: () => {},
    wrap: <Host />,
    ...extra,
  };
}

describe("ChatVideoFlow keeps the ready video mounted", () => {
  it("a re-render of the chat does not recreate the video element (it used to reload and flash the placeholder)", async () => {
    const view = (p: ChatVideoFlowProps) => (
      <LangProvider initialLang="ru" initialSource="saved">
        <ChatVideoFlow {...p} />
      </LangProvider>
    );
    const { container, rerender } = render(view(props()));
    await waitFor(() => expect(screen.getByTestId("chat-video-card")).toBeInTheDocument());
    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    rerender(view(props({ total: 5, readyReels: 2 })));
    rerender(view(props({ total: 6 })));
    expect(container.querySelector("video")).toBe(video);
  });
});
