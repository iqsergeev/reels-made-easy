import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  canPublishGenerationAsTemplate,
  formatRemixCount,
  normalizeTemplateTitle,
  resolveInitialTemplateStatus,
  suggestTemplateTitle,
  toCommunityPromptTemplate,
} from "@/lib/community-templates";
import {
  moderateCommunityTemplateCore,
  publishCommunityTemplateCore,
  recordTemplateRemixCore,
  type CommunityTemplateRow,
  type GenerationForTemplate,
} from "@/lib/community-templates.server";
import { YAPPING_RECORDING_MODEL } from "@/lib/yapping-recording";

const READY_VIDEO: GenerationForTemplate = {
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "22222222-2222-4222-8222-222222222222",
  kind: "video",
  model: "kling-3.0",
  prompt: "Киношный кадр: вечерний город в неоновых огнях. Плавный пролёт камеры.",
  params: { duration: 10 },
  status: "ready",
  file_path: "22222222-2222-4222-8222-222222222222/video.mp4",
  aspect: "9:16",
  hidden: false,
};

function fakeRow(overrides: Partial<CommunityTemplateRow> = {}): CommunityTemplateRow {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    author_user_id: READY_VIDEO.user_id,
    source_generation_id: READY_VIDEO.id,
    title: "Неоновый город",
    prompt: READY_VIDEO.prompt,
    video_path: READY_VIDEO.file_path!,
    poster_path: null,
    model: READY_VIDEO.model,
    aspect_ratio: "9:16",
    duration_sec: 10,
    category: "community",
    status: "pending",
    remix_count: 0,
    created_at: "2026-12-22T18:00:00.000Z",
    approved_at: null,
    approved_by: null,
    ...overrides,
  };
}

describe("community templates helpers", () => {
  it("normalizes and suggests titles cleanly", () => {
    expect(normalizeTemplateTitle("   Мой   шаблон   ")).toBe("Мой шаблон");
    expect(suggestTemplateTitle("Закатный переход. Второе предложение.")).toBe("Закатный переход");
    expect(suggestTemplateTitle("Очень длинный промпт без точек и знаков препинания который нужно аккуратно обрезать для заголовка")).toMatch(/...$/);
  });

  it("allows publishing only ready non-hidden AI videos with prompt", () => {
    expect(canPublishGenerationAsTemplate(READY_VIDEO)).toBe(true);
    expect(canPublishGenerationAsTemplate({ ...READY_VIDEO, kind: "image" })).toBe(false);
    expect(canPublishGenerationAsTemplate({ ...READY_VIDEO, status: "processing" })).toBe(false);
    expect(canPublishGenerationAsTemplate({ ...READY_VIDEO, hidden: true })).toBe(false);
    expect(canPublishGenerationAsTemplate({ ...READY_VIDEO, model: YAPPING_RECORDING_MODEL })).toBe(false);
    expect(canPublishGenerationAsTemplate({ ...READY_VIDEO, prompt: "   " })).toBe(false);
  });

  it("resolves initial status by admin flag and formats Russian remix counts", () => {
    expect(resolveInitialTemplateStatus(true)).toBe("approved");
    expect(resolveInitialTemplateStatus(false)).toBe("pending");
    expect(formatRemixCount(1, "ru")).toBe("1 ремикс");
    expect(formatRemixCount(2, "ru")).toBe("2 ремикса");
    expect(formatRemixCount(5, "ru")).toBe("5 ремиксов");
    expect(formatRemixCount(11, "ru")).toBe("11 ремиксов");
    expect(formatRemixCount(21, "ru")).toBe("21 ремикс");
    expect(formatRemixCount(1, "en")).toBe("1 remix");
    expect(formatRemixCount(3, "en")).toBe("3 remixes");
  });

  it("converts community template to PromptTemplate with communityTemplateId", () => {
    const pt = toCommunityPromptTemplate({
      id: "33333333-3333-4333-8333-333333333333",
      authorUserId: READY_VIDEO.user_id,
      sourceGenerationId: READY_VIDEO.id,
      title: "Неоновый город",
      prompt: READY_VIDEO.prompt,
      videoUrl: "https://example.com/v.mp4",
      posterUrl: "/api/content/poster?id=1",
      model: "kling-3.0",
      aspectRatio: "9:16",
      durationSec: 10,
      category: "community",
      status: "approved",
      remixCount: 4,
      createdAt: "2026-12-22T18:00:00.000Z",
      approvedAt: "2026-12-22T18:05:00.000Z",
      isOwn: false,
    });
    expect(pt.communityTemplateId).toBe("33333333-3333-4333-8333-333333333333");
    expect(pt.model).toBe("kling-3.0");
    expect(pt.duration).toBe(10);
    expect(pt.prompt.ru).toBe(READY_VIDEO.prompt);
  });
});

describe("community templates server logic", () => {
  it("submits pending template for regular user and requires consent", async () => {
    const upsert = vi.fn(async (p) => fakeRow({ status: p.status, title: p.title, duration_sec: p.duration_sec }));
    const deps = {
      loadGeneration: async () => READY_VIDEO,
      isAdmin: async () => false,
      findExistingByGeneration: async () => null,
      upsertTemplate: upsert,
      nowIso: () => "2026-12-22T18:00:00.000Z",
    };

    const noConsent = await publishCommunityTemplateCore(
      { userId: READY_VIDEO.user_id, generationId: READY_VIDEO.id, title: "Тест", consent: false },
      deps,
    );
    expect(noConsent).toEqual({ ok: false, error: "consent" });

    const ok = await publishCommunityTemplateCore(
      { userId: READY_VIDEO.user_id, generationId: READY_VIDEO.id, title: "Неоновый город", consent: true },
      deps,
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.template.status).toBe("pending");
      expect(ok.template.duration_sec).toBe(10);
    }
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it("auto-approves template when published by admin and blocks duplicate active submission", async () => {
    const upsert = vi.fn(async (p) => fakeRow({ status: p.status, approved_at: p.approved_at, approved_by: p.approved_by }));
    const adminRes = await publishCommunityTemplateCore(
      { userId: READY_VIDEO.user_id, generationId: READY_VIDEO.id, title: "Админ шаблон", consent: true },
      {
        loadGeneration: async () => READY_VIDEO,
        isAdmin: async () => true,
        findExistingByGeneration: async () => null,
        upsertTemplate: upsert,
        nowIso: () => "2026-12-22T18:10:00.000Z",
      },
    );
    expect(adminRes.ok).toBe(true);
    if (adminRes.ok) {
      expect(adminRes.template.status).toBe("approved");
      expect(adminRes.template.approved_by).toBe(READY_VIDEO.user_id);
    }

    const dup = await publishCommunityTemplateCore(
      { userId: READY_VIDEO.user_id, generationId: READY_VIDEO.id, title: "Повтор", consent: true },
      {
        loadGeneration: async () => READY_VIDEO,
        isAdmin: async () => false,
        findExistingByGeneration: async () => fakeRow({ status: "approved" }),
        upsertTemplate: upsert,
      },
    );
    expect(dup).toEqual({ ok: false, error: "already_exists" });
  });

  it("allows only admins to moderate pending templates", async () => {
    const updateStatus = vi.fn(async ({ status, approvedAt, approvedBy }) =>
      fakeRow({ status, approved_at: approvedAt, approved_by: approvedBy }),
    );
    const forbidden = await moderateCommunityTemplateCore(
      { actorUserId: "user-1", templateId: "tpl-1", decision: "approved" },
      { isAdmin: async () => false, updateStatus },
    );
    expect(forbidden).toEqual({ ok: false, error: "forbidden" });
    expect(updateStatus).not.toHaveBeenCalled();

    const approved = await moderateCommunityTemplateCore(
      { actorUserId: "admin-1", templateId: "tpl-1", decision: "approved" },
      { isAdmin: async () => true, updateStatus, nowIso: () => "2026-12-22T18:20:00.000Z" },
    );
    expect(approved.ok).toBe(true);
    if (approved.ok) {
      expect(approved.template.status).toBe("approved");
      expect(approved.template.approved_by).toBe("admin-1");
    }
  });

  it("records original-to-remix link and increments remix_count idempotently", async () => {
    const insertRemix = vi.fn(async () => true);
    const incrementRemixCount = vi.fn(async () => undefined);
    const recorded = await recordTemplateRemixCore(
      { templateId: "tpl-1", remixUserId: "remix-user", generationId: "gen-99" },
      {
        loadApprovedTemplate: async () => ({ id: "tpl-1", author_user_id: "author-1", remix_count: 2 }),
        insertRemix,
        incrementRemixCount,
      },
    );
    expect(recorded).toEqual({ recorded: true });
    expect(insertRemix).toHaveBeenCalledWith({
      template_id: "tpl-1",
      author_user_id: "author-1",
      remix_user_id: "remix-user",
      generation_id: "gen-99",
    });
    expect(incrementRemixCount).toHaveBeenCalledWith("tpl-1", 3);

    // Duplicate generation_id should not double-increment
    const dup = await recordTemplateRemixCore(
      { templateId: "tpl-1", remixUserId: "remix-user", generationId: "gen-99" },
      {
        loadApprovedTemplate: async () => ({ id: "tpl-1", author_user_id: "author-1", remix_count: 3 }),
        insertRemix: async () => false,
        incrementRemixCount,
      },
    );
    expect(dup).toEqual({ recorded: false });
    expect(incrementRemixCount).toHaveBeenCalledTimes(1);
  });

  it("keeps new UI components strictly monochrome without #2E2E2E or em-dash", () => {
    const files = [
      "src/components/cabinet/CommunityTemplatePublishModal.tsx",
      "src/components/cabinet/CommunityTemplatesSection.tsx",
    ];
    for (const f of files) {
      const content = readFileSync(f, "utf8");
      expect(content).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
      expect(content).not.toMatch(/\b(bg|text|border)-(green|emerald|purple|violet|yellow|amber)-/);
      expect(content).not.toContain("—");
    }
  });
});
