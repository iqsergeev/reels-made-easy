import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReachBacking } from "@/lib/reach-section.functions";

const api = vi.hoisted(() => ({ add: vi.fn(), story: vi.fn(), build: vi.fn(), update: vi.fn(), hookSource: vi.fn() }));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  addWorkshopDrafts: api.add,
  buildWorkshopDrafts: api.build,
  saveNativeWorkshopReview: api.update,
}));
vi.mock("@/lib/scenario-samples.functions", () => ({ makeScenarioDrafts: api.story }));
vi.mock("@/lib/hook-preview.functions", () => ({ generateHookPreview: api.hookSource }));
vi.mock("@/lib/use-backing-poster", () => ({ sendBackingPoster: vi.fn(), useBackingPosterSaver: () => undefined }));
vi.mock("@/lib/video-preview", () => ({
  VIDEO_PREVIEW_TIME: 0.001,
  videoPreviewSrc: (url: string) => url,
  captureVideoPoster: vi.fn().mockResolvedValue("data:image/jpeg;base64,xx"),
  probeVideoMetadata: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/resumable-upload", () => ({ createVideoUpload: vi.fn() }));
vi.mock("@/lib/reach-section.functions", () => ({
  getUserBackings: vi.fn(),
  saveReachBacking: vi.fn(),
  saveReachBackings: vi.fn(),
  deleteReachBacking: vi.fn(),
}));

import { NativeBackingWizard } from "@/components/cabinet/NativeBackingWizard";
import { SharedBackingsView } from "@/components/cabinet/SharedBackings";
import { LangProvider } from "@/lib/i18n";

function vid(name: string) {
  const head = new Uint8Array(2048);
  head.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
  return new File([head], name, { type: "video/mp4" });
}

const clip: ReachBacking = {
  path: "qa-owner/a.mp4",
  url: "/fixture/a.mp4",
  name: "Видео А",
  size: 20,
  contentType: "video/mp4",
};

afterEach(() => {
  cleanup();
  document.body.style.pointerEvents = "";
  document.body.style.overflow = "";
  vi.resetAllMocks();
});

describe("Подложка: медиатека без выбора не блокирует повторный выбор", () => {
  it("открыть пикер → назад без файла → снова открыть → выбрать видео и хук", async () => {
    api.hookSource.mockResolvedValue({
      hooks: ["Хук 1", "Хук 2", "Хук 3"],
      source: "ai",
      hasMemory: true,
      hasAccountAnalysis: false,
    });
    const onUpload = vi.fn().mockResolvedValue(undefined);
    const onToggle = vi.fn();

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <NativeBackingWizard
          ownerId="qa-owner"
          active
          accounts={[]}
          backings={[clip]}
          selected={[clip]}
          slot={
            <SharedBackingsView
              wizard
              backings={[clip]}
              selectedPaths={[clip.path]}
              canDelete={false}
              onToggle={onToggle}
              onUpload={onUpload}
            />
          }
          onSaved={vi.fn()}
          onQueued={vi.fn()}
        />
      </LangProvider>,
    );

    const openPicker = () => fireEvent.pointerDown(screen.getByTestId("native-backing-upload"));
    openPicker();
    const firstInput = screen.getByTestId("backing-file-input") as HTMLInputElement;
    firstInput.dispatchEvent(new Event("cancel"));
    fireEvent.change(firstInput, { target: { files: [] } });

    document.body.style.pointerEvents = "none";
    document.body.style.overflow = "hidden";

    const reopened = await waitFor(() => {
      const input = screen.getByTestId("backing-file-input") as HTMLInputElement;
      expect(input).not.toBe(firstInput);
      return input;
    });
    expect(screen.getByTestId("native-backing-upload").getAttribute("for")).toBe(reopened.id);

    openPicker();
    fireEvent.change(reopened, { target: { files: [vid("clip.mp4")] } });
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId("native-backing-next"));
    expect(await screen.findByTestId("native-backing-step-2")).toBeVisible();
    expect(screen.getByRole("group", { name: "Варианты хука" })).toBeInTheDocument();
    expect(document.body.style.pointerEvents).not.toBe("none");
  });
});
