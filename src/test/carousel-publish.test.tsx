// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CAROUSEL_MAX_MEDIA_ITEMS,
  createCarouselPost,
  validateCarouselMediaUrls,
} from "@/lib/zernio.server";
import {
  carouselPublishStatusLabel,
  readCarouselPublishMeta,
  summarizeCarouselPublishStatus,
  writeCarouselPublishMeta,
} from "@/lib/carousel-publish";
import {
  autopilotPublishScheduledCarousels,
  publishCarouselItem,
  syncCarouselPublishStatusForItem,
} from "@/lib/carousel-publish.server";
import { CarouselPublishDialog } from "@/components/cabinet/CarouselPublishDialog";
import { MediaplanGenerated } from "@/components/cabinet/MediaplanGenerated";
import type { CarouselDoc } from "@/lib/carousel";
import type { GeneratedItem } from "@/lib/content.functions";

vi.mock("@/lib/carousel-publish.functions", () => ({
  getCarouselPublishAccounts: vi.fn(async () => ({ ok: true, hasKey: true, accounts: [] })),
  publishCarouselNow: vi.fn(async () => ({ ok: true, status: "published", postId: "p1", scheduledFor: null, publications: [], params: {} })),
  scheduleCarouselPublish: vi.fn(async () => ({ ok: true, status: "scheduled", postId: "p2", scheduledFor: "2026-12-21T12:00:00.000Z", publications: [], params: {} })),
  syncCarouselPublishStatus: vi.fn(async () => ({ ok: true, status: "published", params: {} })),
}));

vi.mock("@/lib/content.functions", async (orig) => {
  const actual = await orig<typeof import("@/lib/content.functions")>();
  return {
    ...actual,
    listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: true })),
  };
});

const SAMPLE_DOC: CarouselDoc = {
  v: 1,
  format: "designer",
  palette: "night",
  font: "inter",
  topic: "Охваты в карусели",
  angle: "checklist",
  label: "СЕРИЯ",
  caption: "Пять приёмов для охватов в карусели",
  slides: [
    { title: "5 приёмов для карусели", subtitle: "Короткий разбор", cta: "", username: "@author", alignV: "center", alignH: "left", showNumber: true },
    { title: "Первый слайд - хук", subtitle: "Цепляй с первой секунды", cta: "", username: "@author", alignV: "center", alignH: "left", showNumber: true },
    { title: "Один тезис на экран", subtitle: "Не перегружай текстом", cta: "Сохрани", username: "@author", alignV: "center", alignH: "left", showNumber: true },
  ],
  bgIds: [],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("zernio.server createCarouselPost & validation", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return {
          status: 201,
          json: async () => ({
            post: {
              _id: "post_carousel_1",
              status: body["scheduledFor"] ? "scheduled" : "published",
              scheduledFor: body["scheduledFor"] ?? null,
              platforms: (body["platforms"] as Array<{ platform: string; accountId: string }>).map((p) => ({
                platform: p.platform,
                accountId: p.accountId,
                status: body["scheduledFor"] ? "scheduled" : "published",
              })),
            },
          }),
        } as unknown as Response;
      }),
    );
  });

  it("validates slide count (1..10) and URL protocol", () => {
    expect(() => validateCarouselMediaUrls([])).toThrow(/at least 1/);
    expect(() =>
      validateCarouselMediaUrls(Array.from({ length: CAROUSEL_MAX_MEDIA_ITEMS + 1 }, (_, i) => `https://cdn.example.com/${i}.png`)),
    ).toThrow(/maximum 10/);
    expect(() => validateCarouselMediaUrls(["ftp://bad.example.com/1.png"])).toThrow(/invalid image url/);
    expect(validateCarouselMediaUrls(["https://cdn.example.com/1.png", "https://cdn.example.com/2.png"])).toHaveLength(2);
  });

  it("sends mediaItems with type=image and no reel contentType for publishNow", async () => {
    const res = await createCarouselPost("test-key", {
      accounts: [
        { id: "acc-ig", platform: "instagram" },
        { id: "acc-tt", platform: "tiktok" },
      ],
      imageUrls: ["https://cdn.example.com/s1.png", "https://cdn.example.com/s2.png", "https://cdn.example.com/s3.png"],
      caption: "Заголовок — с длинным тире",
      idempotencyKey: "idem-1",
    });

    expect(res.id).toBe("post_carousel_1");
    const fetchMock = vi.mocked(fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(payload["content"]).toBe("Заголовок - с длинным тире");
    expect(payload["publishNow"]).toBe(true);
    expect(payload["scheduledFor"]).toBeUndefined();
    expect(payload["mediaItems"]).toEqual([
      { type: "image", url: "https://cdn.example.com/s1.png" },
      { type: "image", url: "https://cdn.example.com/s2.png" },
      { type: "image", url: "https://cdn.example.com/s3.png" },
    ]);
    expect(payload["platforms"]).toEqual([
      { platform: "instagram", accountId: "acc-ig" },
      { platform: "tiktok", accountId: "acc-tt" },
    ]);
  });

  it("sends scheduledFor without publishNow when scheduling", async () => {
    await createCarouselPost("test-key", {
      accounts: [{ id: "acc-ig", platform: "instagram" }],
      imageUrls: ["https://cdn.example.com/s1.png", "https://cdn.example.com/s2.png"],
      caption: "Отложенный пост",
      scheduledFor: "2026-12-22T15:00:00.000Z",
      idempotencyKey: "idem-2",
    });

    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(payload["scheduledFor"]).toBe("2026-12-22T15:00:00.000Z");
    expect(payload["publishNow"]).toBeUndefined();
  });
});

describe("carousel-publish pure helpers", () => {
  it("round-trips metadata in generated_content.params", () => {
    const written = writeCarouselPublishMeta(
      { carousel: JSON.stringify(SAMPLE_DOC) },
      {
        status: "scheduled",
        zernioPostId: "z-123",
        caption: "Моя подпись",
        scheduledFor: "2026-12-22T10:00:00.000Z",
        platforms: ["instagram"],
        accountIds: ["acc-1"],
        publications: [
          {
            platform: "instagram",
            accountId: "acc-1",
            username: "creator",
            status: "scheduled",
            zernioPostId: "z-123",
            scheduledFor: "2026-12-22T10:00:00.000Z",
          },
        ],
        slidePaths: ["u1/carousel-slides/c1/slide-01.png"],
        autopublish: true,
      },
    );
    const meta = readCarouselPublishMeta(written);
    expect(meta.status).toBe("scheduled");
    expect(meta.zernioPostId).toBe("z-123");
    expect(meta.scheduledFor).toBe("2026-12-22T10:00:00.000Z");
    expect(meta.publications).toHaveLength(1);
    expect(meta.publications[0]?.username).toBe("creator");
    expect(meta.autopublish).toBe(true);
  });

  it("summarizes multi-platform statuses accurately", () => {
    expect(
      summarizeCarouselPublishStatus([
        { platform: "instagram", accountId: "a1", status: "published" },
        { platform: "tiktok", accountId: "a2", status: "published" },
      ]),
    ).toBe("published");
    expect(
      summarizeCarouselPublishStatus([
        { platform: "instagram", accountId: "a1", status: "published" },
        { platform: "tiktok", accountId: "a2", status: "failed" },
      ]),
    ).toBe("partial");
    expect(
      summarizeCarouselPublishStatus([
        { platform: "instagram", accountId: "a1", status: "failed" },
      ]),
    ).toBe("failed");
    expect(carouselPublishStatusLabel("scheduled", "ru-RU")).toBe("В плане");
    expect(carouselPublishStatusLabel("published", "ru-RU")).toBe("Опубликовано");
  });
});

function createFakeAdmin(initialRows: Array<Record<string, unknown>>) {
  const rows = initialRows.map((r) => ({ ...r }));
  const admin = {
    rows,
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  subscription_status: "active",
                  subscription_expires_at: "2027-01-01T00:00:00.000Z",
                  autopilot_auto_publish: true,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "user_features") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { is_admin: false }, error: null }),
            }),
          }),
        };
      }
      // generated_content
      return {
        select: () => {
          let filtered = [...rows];
          const builder = {
            eq: (col: string, val: unknown) => {
              filtered = filtered.filter((r) => r[col] === val);
              return builder;
            },
            neq: (col: string, val: unknown) => {
              filtered = filtered.filter((r) => r[col] !== val);
              return builder;
            },
            not: (col: string, _op: string, _val: unknown) => {
              if (col === "params->>mediaplan_at") {
                filtered = filtered.filter((r) => Boolean((r["params"] as Record<string, unknown>)?.["mediaplan_at"]));
              }
              return builder;
            },
            limit: async (n: number) => ({ data: filtered.slice(0, n), error: null }),
            maybeSingle: async () => ({ data: filtered[0] ?? null, error: null }),
          };
          return builder;
        },
        update: (patch: Record<string, unknown>) => ({
          eq: (_c1: string, id: string) => ({
            eq: async (_c2: string, userId: string) => {
              const target = rows.find((r) => r["id"] === id && r["user_id"] === userId);
              if (target) Object.assign(target, patch);
              return { data: target ? [target] : [], error: null };
            },
          }),
        }),
      };
    },
  };
  return admin as unknown as SupabaseClient & { rows: Array<Record<string, unknown>> };
}

describe("carousel-publish.server flows (manual, sync, autopilot)", () => {
  it("publishes carousel now, cancels previous scheduled post, and persists status", async () => {
    const admin = createFakeAdmin([
      {
        id: "11111111-1111-4111-8111-111111111111",
        user_id: "user-1",
        kind: "carousel",
        status: "ready",
        hidden: false,
        prompt: "Карусель",
        params: {
          carousel: JSON.stringify(SAMPLE_DOC),
          publish_status: "scheduled",
          zernio_post_id: "old-post-id",
          mediaplan_at: "2026-12-22T12:00:00.000Z",
        },
      },
    ]);

    const deletePost = vi.fn(async () => "ok" as const);
    const createPost = vi.fn(async () => ({
      id: "new-post-id",
      status: "published",
      scheduledFor: null,
      platforms: [
        {
          platform: "instagram",
          accountId: "acc-ig",
          status: "published",
          platformPostUrl: "https://instagram.com/p/abc",
        },
      ],
    }));
    const renderAndUpload = vi.fn(async () => ({
      paths: ["user-1/carousel-slides/c1/slide-01.png", "user-1/carousel-slides/c1/slide-02.png"],
      urls: ["https://storage.example.com/s1.png", "https://storage.example.com/s2.png"],
    }));

    const res = await publishCarouselItem({
      admin,
      userId: "user-1",
      contentId: "11111111-1111-4111-8111-111111111111",
      mode: "now",
      accountIds: ["acc-ig"],
      caption: "Новая подпись",
      deps: {
        loadUserKey: async () => "user-key",
        loadAccounts: async () => [
          { id: "acc-ig", platform: "instagram", username: "alex", primary: true, autopilot: true, covered: true },
        ],
        renderAndUpload,
        createPost,
        deletePost,
        nowMs: () => Date.parse("2026-12-19T10:00:00.000Z"),
      },
    });

    expect(res.ok).toBe(true);
    expect(deletePost).toHaveBeenCalledWith("user-key", "old-post-id");
    expect(renderAndUpload).toHaveBeenCalledTimes(1);
    expect(createPost).toHaveBeenCalledTimes(1);
    if (res.ok) {
      expect(res.status).toBe("published");
      expect(res.postId).toBe("new-post-id");
      expect(res.publications[0]?.platformPostUrl).toBe("https://instagram.com/p/abc");
    }
  });

  it("schedules and syncs carousels in autopilotPublishScheduledCarousels", async () => {
    const now = Date.parse("2026-12-19T10:00:00.000Z");
    const admin = createFakeAdmin([
      {
        id: "22222222-2222-4222-8222-222222222222",
        user_id: "user-1",
        kind: "carousel",
        status: "ready",
        hidden: false,
        prompt: "Будущая карусель",
        params: {
          carousel: JSON.stringify(SAMPLE_DOC),
          mediaplan_at: "2026-12-20T12:00:00.000Z",
        },
      },
      {
        id: "33333333-3333-4333-8333-333333333333",
        user_id: "user-1",
        kind: "carousel",
        status: "ready",
        hidden: false,
        prompt: "Прошедшая карусель",
        params: {
          carousel: JSON.stringify(SAMPLE_DOC),
          mediaplan_at: "2026-12-19T09:50:00.000Z",
          publish_status: "scheduled",
          zernio_post_id: "post-sync-1",
          publish_platforms: ["instagram"],
          publish_account_ids: ["acc-ig"],
          publish_publications: JSON.stringify([
            { platform: "instagram", accountId: "acc-ig", username: "alex", status: "scheduled" },
          ]),
        },
      },
    ]);

    const report = await autopilotPublishScheduledCarousels(admin, {
      nowMs: now,
      deps: {
        loadUserKey: async () => "user-key",
        loadAccounts: async () => [
          { id: "acc-ig", platform: "instagram", username: "alex", primary: true, autopilot: true, covered: true },
        ],
        renderAndUpload: async () => ({
          paths: ["p1.png", "p2.png"],
          urls: ["https://storage.example.com/1.png", "https://storage.example.com/2.png"],
        }),
        createPost: async (_k, p) => ({
          id: "post-auto-1",
          status: "scheduled",
          scheduledFor: p.scheduledFor ?? null,
          platforms: [{ platform: "instagram", accountId: "acc-ig", status: "scheduled", scheduledFor: p.scheduledFor ?? null }],
        }),
        getPost: async () => ({
          id: "post-sync-1",
          status: "published",
          scheduledFor: "2026-12-19T09:50:00.000Z",
          platforms: [{ platform: "instagram", accountId: "acc-ig", status: "published", publishedAt: "2026-12-19T09:51:00.000Z" }],
        }),
        nowMs: () => now,
      },
    });

    expect(report.checked).toBe(2);
    expect(report.scheduled).toBe(1);
    expect(report.synced).toBe(1);
    expect(report.failed).toBe(0);

    const syncedMeta = readCarouselPublishMeta(admin.rows[1]!["params"] as Record<string, unknown>);
    expect(syncedMeta.status).toBe("published");
  });

  it("syncCarouselPublishStatusForItem updates status from scheduled to published", async () => {
    const admin = createFakeAdmin([
      {
        id: "44444444-4444-4444-8444-444444444444",
        user_id: "user-1",
        kind: "carousel",
        status: "ready",
        hidden: false,
        params: {
          carousel: JSON.stringify(SAMPLE_DOC),
          publish_status: "scheduled",
          zernio_post_id: "z-sync",
          publish_publications: JSON.stringify([
            { platform: "instagram", accountId: "acc-ig", username: "alex", status: "scheduled" },
          ]),
        },
      },
    ]);

    const res = await syncCarouselPublishStatusForItem({
      admin,
      userId: "user-1",
      contentId: "44444444-4444-4444-8444-444444444444",
      deps: {
        loadUserKey: async () => "user-key",
        getPost: async () => ({
          id: "z-sync",
          status: "published",
          platforms: [{ platform: "instagram", accountId: "acc-ig", status: "published" }],
        }),
      },
    });

    expect(res.ok).toBe(true);
    expect(res.status).toBe("published");
  });
});

describe("CarouselPublishDialog & MediaplanGenerated UI", () => {
  it("renders monochrome empty state with Modules CTA and zero forbidden words when no accounts connected", () => {
    const onOpenModules = vi.fn();
    render(
      <CarouselPublishDialog
        open={true}
        contentId="11111111-1111-4111-8111-111111111111"
        doc={SAMPLE_DOC}
        onClose={vi.fn()}
        onOpenModules={onOpenModules}
        initialAccounts={{ hasKey: false, accounts: [] }}
      />,
    );

    const dialog = screen.getByTestId("carousel-publish-dialog");
    expect(dialog.textContent).not.toMatch(/zernio|satori|kie|grok|openai|—/i);
    expect(screen.getByTestId("carousel-publish-no-accounts")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("carousel-publish-open-modules"));
    expect(onOpenModules).toHaveBeenCalledTimes(1);
  });

  it("renders account selector, editable caption and schedule picker in strict monochrome", () => {
    render(
      <CarouselPublishDialog
        open={true}
        contentId="11111111-1111-4111-8111-111111111111"
        doc={SAMPLE_DOC}
        onClose={vi.fn()}
        initialAccounts={{
          hasKey: true,
          accounts: [
            { id: "acc-ig", platform: "instagram", username: "alex_live", primary: true, autopilot: true, covered: true },
            { id: "acc-tt", platform: "tiktok", username: "alex_tt", primary: true, autopilot: false, covered: true },
          ],
        }}
      />,
    );

    const dialog = screen.getByTestId("carousel-publish-dialog");
    expect(dialog.innerHTML).not.toMatch(/bg-(green|emerald|yellow|purple|blue|amber|indigo|violet|pink|rose|orange)-/i);
    expect(dialog.textContent).not.toMatch(/zernio|satori|kie|grok|openai|—/i);
    expect(screen.getByTestId("carousel-publish-account-instagram")).toBeInTheDocument();
    expect(screen.getByTestId("carousel-publish-caption")).toHaveValue(SAMPLE_DOC.caption);

    fireEvent.click(screen.getByTestId("carousel-publish-mode-schedule"));
    expect(screen.getByTestId("carousel-publish-schedule-box")).toBeInTheDocument();
  });

  it("shows carousel publish status and publish button in MediaplanGenerated", () => {
    const items: GeneratedItem[] = [
      {
        id: "55555555-5555-4555-8555-555555555555",
        kind: "carousel",
        model: "carousel",
        prompt: "Карусель в плане",
        params: {
          carousel: JSON.stringify(SAMPLE_DOC),
          mediaplan_at: "2026-12-20T15:00:00.000Z",
          publish_status: "failed",
          publish_error: "Не удалось отправить карусель.",
        },
        status: "ready",
        url: null,
        live: true,
        aspect: "4:5",
        hidden: false,
        createdAt: "2026-12-19T08:00:00.000Z",
      },
    ];

    render(
      <MediaplanGenerated
        locale="ru-RU"
        nowMs={Date.parse("2026-12-19T10:00:00.000Z")}
        initialItems={items}
      />,
    );

    expect(screen.getByTestId("mediaplan-carousel-status")).toHaveTextContent("Ошибка");
    expect(screen.getByTestId("mediaplan-carousel-publish")).toHaveTextContent("Повторить");
  });
});
