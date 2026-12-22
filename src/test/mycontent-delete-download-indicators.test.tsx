import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Images } from "lucide-react";
import {
  handleContentDownload,
  safeDownloadFilename,
  signContentDownloadUrl,
  verifyContentDownloadSignature,
  type ContentDownloadDeps,
} from "@/lib/content-download.server";
import { SAFARI_FIRST_FRAME_TIME, withVideoFirstFrameFragment } from "@/lib/video-preview";
import {
  getMyContentActivitySnapshot,
  markContentItemGenerating,
  markContentItemSeen,
  removeContentItemActivity,
  resetMyContentActivity,
  syncGeneratedItems,
} from "@/lib/my-content-activity";
import { CabinetSidebar } from "@/components/cabinet/CabinetSidebar";
import { MyContent } from "@/components/cabinet/MyContent";
import type { GeneratedItem } from "@/lib/content.functions";

const listGeneratedContent = vi.fn();
const deleteGeneratedContent = vi.fn();
const setGeneratedHidden = vi.fn();
const scheduleGeneratedContent = vi.fn();

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: (...args: unknown[]) => listGeneratedContent(...args),
  deleteGeneratedContent: (...args: unknown[]) => deleteGeneratedContent(...args),
  setGeneratedHidden: (...args: unknown[]) => setGeneratedHidden(...args),
  scheduleGeneratedContent: (...args: unknown[]) => scheduleGeneratedContent(...args),
  updateCarousel: vi.fn(),
}));

vi.mock("@/components/cabinet/ContentGenerationPanel", () => ({
  ContentGenerationPanel: () => <div data-testid="mock-gen-panel" />,
}));

vi.mock("sonner", () => ({
  toast: vi.fn(),
}));

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const USER_ID = "user-abc-123";

describe("same-origin content download handler (/api/content/download)", () => {
  const baseDeps = (overrides: Partial<ContentDownloadDeps> = {}): ContentDownloadDeps => ({
    authorizeBearer: vi.fn(async () => ({ ok: true as const, userId: USER_ID })),
    resolveGen: vi.fn(async (id, uid) =>
      id === UUID_1 && uid === USER_ID
        ? { bucket: "generated-content", filePath: `${uid}/${id}.mp4`, itemKind: "video", title: "Смотрю в зеркало" }
        : null,
    ),
    resolveReel: vi.fn(async (id, uid) =>
      id === UUID_2 && uid === USER_ID
        ? { bucket: "reel-ready-videos", filePath: `${uid}/reel.mp4`, itemKind: "video", title: "Мой рилс" }
        : null,
    ),
    fetchStorageFile: vi.fn(
      async () =>
        new Response("fake-mp4-bytes", {
          status: 200,
          headers: { "content-type": "video/mp4", "content-length": "14" },
        }),
    ),
    secret: "unit-test-secret",
    nowSec: () => 1_700_000_000,
    ...overrides,
  });

  it("returns 401 when unauthenticated (no Bearer token and no valid signature)", async () => {
    const req = new Request(`https://xreels.one/api/content/download?kind=gen&id=${UUID_1}`);
    const res = await handleContentDownload(req, baseDeps());
    expect(res.status).toBe(401);
  });

  it("returns 400 on invalid kind or invalid UUID", async () => {
    const req = new Request("https://xreels.one/api/content/download?kind=other&id=not-a-uuid");
    const res = await handleContentDownload(req, baseDeps());
    expect(res.status).toBe(400);
  });

  it("verifies HMAC signature and rejects tampered or expired URLs", () => {
    const url = signContentDownloadUrl(
      { kind: "gen", id: UUID_1, userId: USER_ID, ttlSeconds: 300, nowSec: 1_700_000_000 },
      "unit-test-secret",
    );
    expect(url.startsWith("/api/content/download?")).toBe(true);
    const q = new URL(url, "https://xreels.one").searchParams;
    expect(
      verifyContentDownloadSignature(
        { kind: "gen", id: UUID_1, userId: q.get("u")!, exp: q.get("exp")!, sig: q.get("sig")!, nowSec: 1_700_000_100 },
        "unit-test-secret",
      ),
    ).toBe(true);
    // Expired
    expect(
      verifyContentDownloadSignature(
        { kind: "gen", id: UUID_1, userId: q.get("u")!, exp: q.get("exp")!, sig: q.get("sig")!, nowSec: 1_700_000_500 },
        "unit-test-secret",
      ),
    ).toBe(false);
    // Tampered user
    expect(
      verifyContentDownloadSignature(
        { kind: "gen", id: UUID_1, userId: "other-user", exp: q.get("exp")!, sig: q.get("sig")!, nowSec: 1_700_000_100 },
        "unit-test-secret",
      ),
    ).toBe(false);
  });

  it("streams video with attachment Content-Disposition and private no-store for signed same-origin URL", async () => {
    const signed = signContentDownloadUrl(
      { kind: "gen", id: UUID_1, userId: USER_ID, ttlSeconds: 600, nowSec: 1_700_000_000 },
      "unit-test-secret",
    );
    const req = new Request(`https://xreels.one${signed}`);
    const res = await handleContentDownload(req, baseDeps());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("video/mp4");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="xreels-smotryu-v-zerkalo.mp4"');
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.text()).toBe("fake-mp4-bytes");
  });

  it("streams reel with Bearer auth and returns 404 when item belongs to another user", async () => {
    const okReq = new Request(`https://xreels.one/api/content/download?kind=reel&id=${UUID_2}`, {
      headers: { Authorization: "Bearer header.payload.sig" },
    });
    const okRes = await handleContentDownload(okReq, baseDeps());
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Content-Disposition")).toBe('attachment; filename="xreels-moy-rils.mp4"');

    const forbiddenReq = new Request(`https://xreels.one/api/content/download?kind=reel&id=${UUID_2}`, {
      headers: { Authorization: "Bearer header.payload.sig" },
    });
    const notFoundRes = await handleContentDownload(
      forbiddenReq,
      baseDeps({ authorizeBearer: vi.fn(async () => ({ ok: true as const, userId: "stranger" })) }),
    );
    expect(notFoundRes.status).toBe(404);
  });

  it("builds safe ASCII filenames", () => {
    expect(safeDownloadFilename("Привет, мир! 123", "mp4")).toBe("xreels-privet-mir-123.mp4");
    expect(safeDownloadFilename("", "png", "image")).toBe("xreels-image.png");
  });
});

describe("Safari first-frame video fragment helper", () => {
  it("appends #t=0.001 strictly after signed URL query params when poster is absent", () => {
    const signed = "https://xreels.one/storage/v1/object/sign/generated-content/u/v.mp4?token=abc&sig=123";
    expect(withVideoFirstFrameFragment(signed)).toBe(`${signed}#t=${SAFARI_FIRST_FRAME_TIME}`);
  });

  it("does not duplicate an existing hash fragment", () => {
    const withHash = "https://xreels.one/v.mp4?token=abc#t=0.5";
    expect(withVideoFirstFrameFragment(withHash)).toBe(withHash);
  });

  it("leaves URL unchanged when poster is present or url is empty", () => {
    const url = "https://xreels.one/v.mp4?token=abc";
    expect(withVideoFirstFrameFragment(url, "https://xreels.one/poster.jpg")).toBe(url);
    expect(withVideoFirstFrameFragment("")).toBe("");
  });
});

describe("my-content-activity store (generating spinner & blue dot / new badge)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMyContentActivity();
  });

  it("does not mark pre-existing ready items as new on first load", () => {
    syncGeneratedItems([
      { id: "old-1", kind: "video", status: "ready", url: "https://xreels.one/old.mp4" },
    ]);
    const snap = getMyContentActivitySnapshot();
    expect(snap.generatingIds.size).toBe(0);
    expect(snap.unseenReadyIds.size).toBe(0);
  });

  it("tracks generating -> ready transition, marks unseen new, and clears when seen or removed", () => {
    markContentItemGenerating("new-1");
    expect(getMyContentActivitySnapshot().generatingIds.has("new-1")).toBe(true);
    expect(getMyContentActivitySnapshot().unseenReadyIds.has("new-1")).toBe(false);

    syncGeneratedItems([
      { id: "new-1", kind: "video", status: "ready", url: "https://xreels.one/new.mp4" },
    ]);
    expect(getMyContentActivitySnapshot().generatingIds.size).toBe(0);
    expect(getMyContentActivitySnapshot().unseenReadyIds.has("new-1")).toBe(true);

    markContentItemSeen("new-1");
    expect(getMyContentActivitySnapshot().unseenReadyIds.has("new-1")).toBe(false);

    markContentItemGenerating("new-2");
    removeContentItemActivity("new-2");
    expect(getMyContentActivitySnapshot().generatingIds.has("new-2")).toBe(false);
  });
});

describe("MyContent UI: generating shimmer, Safari #t=0.001, same-origin download, delete & sidebar blue dot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    resetMyContentActivity();
  });

  it("renders sidebar spinner when busy and blue dot (#3B82F6) when new content is ready", () => {
    const { rerender } = render(
      
        <CabinetSidebar
          items={[
            { id: "ready", label: "Мой контент", icon: Images, active: false, busy: true, dot: false, onSelect: () => {} },
          ]}
        />
      ,
    );
    expect(screen.getAllByTestId("nav-busy-ready").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("nav-new-dot-ready")).toBeNull();

    rerender(
      
        <CabinetSidebar
          items={[
            { id: "ready", label: "Мой контент", icon: Images, active: false, busy: false, dot: true, onSelect: () => {} },
          ]}
        />
      ,
    );
    const dots = screen.getAllByTestId("nav-new-dot-ready");
    expect(dots.length).toBeGreaterThan(0);
    expect(dots[0]!.className).toContain("bg-[#3B82F6]");
  });

  it("renders live generating shimmer, #t=0.001 video preview, same-origin download, «Новый» badge, and deletes item with monochrome confirmation", async () => {
    const genItem: GeneratedItem = {
      id: UUID_1,
      kind: "video",
      model: "muse-video-2",
      prompt: "Ночной проспект",
      params: { quality: "720p", duration: 6 },
      status: "ready",
      url: "https://xreels.one/storage/v1/object/sign/generated-content/u/1.mp4?token=abc",
      downloadUrl: `/api/content/download?kind=gen&id=${UUID_1}&u=u&exp=9999999999&sig=abc`,
      live: true,
      aspect: "9:16",
      hidden: false,
      createdAt: "2026-12-22T09:00:00Z",
    };
    const pendingItem: GeneratedItem = {
      id: UUID_2,
      kind: "video",
      model: "muse-video-2",
      prompt: "Закат у моря",
      params: {},
      status: "processing",
      url: null,
      downloadUrl: null,
      live: true,
      aspect: "9:16",
      hidden: false,
      createdAt: "2026-12-22T09:05:00Z",
    };

    // Simulate UUID_1 having just transitioned from generating -> ready
    markContentItemGenerating(UUID_1);
    listGeneratedContent.mockResolvedValue({ ok: true, items: [pendingItem, genItem], live: true });
    deleteGeneratedContent.mockResolvedValue({ ok: true });

    const { container } = render(
      
        <MyContent
          items={[]}
          nowMs={Date.parse("2026-12-22T09:10:00Z")}
          views={new Map()}
          reelCard={() => null}
          onOpenDay={() => {}}
        />
      ,
    );

    // 1. Live generating card with shimmer & status
    const genTile = await screen.findByTestId("content-card-generating");
    expect(genTile.textContent).toContain("Создаётся видео…");
    expect(genTile.querySelector(".xreels-card-shimmer")).not.toBeNull();

    // 2. «Новый» badge on newly completed item
    expect(screen.getByTestId("content-card-new-badge").textContent).toBe("Новый");

    // 3. Same-origin download link without target=_blank
    const dlLink = screen.getByTestId("content-card-download") as HTMLAnchorElement;
    expect(dlLink.getAttribute("href")).toContain("/api/content/download?kind=gen");
    expect(dlLink.getAttribute("target")).toBeNull();

    // 4. Video preview uses #t=0.001 + preload=metadata + playsInline
    const videoEl = container.querySelector("video")!;
    expect(videoEl).not.toBeNull();
    expect(videoEl.getAttribute("src")).toContain("#t=0.001");
    expect(videoEl.getAttribute("preload")).toBe("metadata");

    // 5. Delete via card button -> monochrome confirmation dialog -> item disappears
    fireEvent.click(screen.getByTestId("content-card-delete"));
    expect(screen.getByTestId("delete-confirm-dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("delete-confirm-submit"));

    await waitFor(() => expect(deleteGeneratedContent).toHaveBeenCalledWith({ data: { id: UUID_1 } }));
    await waitFor(() => expect(screen.queryByTestId("content-card-download")).toBeNull());
  });
});
