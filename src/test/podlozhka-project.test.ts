import { describe, expect, it } from "vitest";
import {
  chatBackingPath,
  currentProject,
  detectHookMode,
  hookTopic,
  isChatProject,
  previewParagraphs,
  projectStage,
  resolveHookMode,
  stubHookSuggestions,
  toggleHookMode,
} from "@/lib/podlozhka-project";
import { draftFromRow, type WorkshopDraft } from "@/lib/workshop-drafts";

const draft = (over: Partial<WorkshopDraft>): WorkshopDraft => ({
  ...draftFromRow({
    id: "d",
    object_path: "u1/reach/a.mp4",
    file_name: "a.mp4",
    file_size: 1,
    content_type: "video/mp4",
    hook_text: "",
    caption: "",
    code_word: "",
    code_word_reward: "",
    status: "draft",
    batch_id: null,
    last_error: null,
    built_at: null,
    created_at: "2026-12-10T10:00:00Z",
  }),
  ...over,
});

it("recognizes the explicit OKI request for a scenario and caption", () => {
  expect(detectHookMode("Напиши сценарий и описание для ролика")).toBe("scenario");
});

describe("hook switch", () => {
  it("toggles between simple and scenario", () => {
    expect(toggleHookMode("simple")).toBe("scenario");
    expect(toggleHookMode("scenario")).toBe("simple");
  });
  it("falls back to simple when scenario is locked", () => {
    expect(resolveHookMode("scenario", false)).toBe("simple");
    expect(resolveHookMode("scenario", true)).toBe("scenario");
  });
  it("always defaults to unified scenario mode for backing requests", () => {
    expect(detectHookMode("сделай ролик из этого видео")).toBe("scenario");
    expect(detectHookMode("сделай сценарный")).toBe("scenario");
    expect(detectHookMode("хочу историю")).toBe("scenario");
  });
  it("preview: one plate for simple, up to 3 paragraphs for scenario", () => {
    const s = stubHookSuggestions("утро без кофе", "scenario")[0]!;
    expect(previewParagraphs(s, "scenario")).toHaveLength(3);
    expect(previewParagraphs(s, "simple")).toHaveLength(1);
    expect(previewParagraphs("  ", "simple")).toEqual([]);
  });
  it("stub hooks: 3 variants, topic inside, no long dash", () => {
    for (const mode of ["simple", "scenario"] as const) {
      const hooks = stubHookSuggestions("утро без кофе", mode);
      expect(hooks).toHaveLength(3);
      expect(hooks.every((h) => h.includes("утро без кофе") && !h.includes("—"))).toBe(true);
    }
    expect(hookTopic("сделай ролик с хуком про утро без кофе!")).toBe("утро без кофе");
  });
});

describe("shared project (chat + «Цех»)", () => {
  it("chat videos live in their own folder of the user", () => {
    const p = chatBackingPath("u1", "my clip.mp4", 0, "abc");
    expect(p.startsWith("u1/oki-chat/")).toBe(true);
    expect(isChatProject(draft({ path: p }))).toBe(true);
    expect(isChatProject(draft({}))).toBe(false);
  });
  it("chat picks the freshest chat project, else the freshest workshop draft", () => {
    const a = draft({ id: "a", createdAt: "2026-12-10T10:00:00Z" });
    const b = draft({ id: "b", path: "u1/oki-chat/x.mp4", createdAt: "2026-12-10T09:00:00Z" });
    const c = draft({ id: "c", status: "built", createdAt: "2026-12-10T11:00:00Z" });
    expect(currentProject([a, b, c])?.id).toBe("b");
    expect(currentProject([a, c])?.id).toBe("a");
    expect(currentProject([a, b], "a")?.id).toBe("a");
    expect(currentProject([c])).toBeNull();
  });
  it("one status set for both entries", () => {
    expect(projectStage(draft({ status: "draft" }))).toBe("draft");
    expect(projectStage(draft({ status: "building" }))).toBe("building");
    expect(projectStage(draft({ status: "built" }))).toBe("review");
  });
});
