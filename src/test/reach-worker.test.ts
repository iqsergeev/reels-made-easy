import { describe, expect, it, vi } from "vitest";
import { handleReachWorker, reachObjectPaths, reachPathAllowed, type ReachWorkerStore } from "@/lib/reach-worker.server";
import { handleRenderWorker, reachInsertSegment, type WorkerStore } from "@/lib/render-worker.server";
import { insertSegmentUpdate, isMissingColumnError } from "@/lib/reach-worker-store.server";

const token = "fixture-worker-credential";
const templateId = "33333333-3333-4333-8333-333333333333";
const owner = "22222222-2222-4222-8222-222222222222";
const batchId = "11111111-1111-4111-8111-111111111111";

const row = {
  id: templateId,
  source_key: "lib-demo-1",
  origin: "library",
  owner_user_id: null,
  status: "analyzing",
  source_path: `library/${templateId}/source.mp4`,
  tail_path: null,
  audio_path: null,
  preview_path: null,
  manual_layers: [{ content: "Привет", x: 0.5, y: 0.2 }],
  hook_type: "person",
  cut_point_sec: null,
  cut_frame: null,
  duration_sec: null,
  fps: null,
  width: null,
  height: null,
  hook_duration_sec: null,
};

function reachSetup(action: "reach-claim-analysis" | "reach-complete-analysis", body: unknown = {}, credential = token) {
  const store = {
    claimAnalysis: vi.fn<ReachWorkerStore["claimAnalysis"]>().mockResolvedValue(row),
    failAnalysis: vi.fn().mockResolvedValue(true),
    template: vi.fn().mockResolvedValue(row),
    layers: vi.fn().mockResolvedValue([]),
    download: vi.fn().mockResolvedValue("https://storage.example/source"),
    upload: vi.fn().mockImplementation(async (path: string) => `https://storage.example/upload?p=${path}`),
    completeAnalysis: vi.fn().mockResolvedValue(true),
  } satisfies ReachWorkerStore;
  const deps = { token, store: vi.fn().mockResolvedValue(store), log: vi.fn() };
  const request = new Request(`https://example.test/api/public/worker/${action}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${credential}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { store, deps, run: () => handleReachWorker(request, action, deps) };
}

describe("reach worker API", () => {
  it("denies invalid credentials before loading the store", async () => {
    const s = reachSetup("reach-claim-analysis", {}, "wrong");
    expect((await s.run()).status).toBe(401);
    expect(s.deps.store).not.toHaveBeenCalled();
  });

  it("returns null when the analysis queue is empty", async () => {
    const s = reachSetup("reach-claim-analysis");
    s.store.claimAnalysis.mockResolvedValue(null);
    expect(await (await s.run()).json()).toEqual({ template: null });
  });

  it("signs source download and tail/audio/preview uploads", async () => {
    const s = reachSetup("reach-claim-analysis");
    const body = await (await s.run()).json();
    const paths = reachObjectPaths(row);
    expect(body.template.id).toBe(templateId);
    expect(body.template.download_url).toBe("https://storage.example/source");
    expect(body.template.manual_layers[0].content).toBe("Привет");
    expect(body.template.uploads.tail.object_path).toBe(paths.tail);
    expect(s.store.download).toHaveBeenCalledWith(row.source_path, 3600);
    expect(s.store.upload).toHaveBeenCalledWith(paths.tail);
  });

  it("completes analysis with text layers", async () => {
    const payload = {
      template_id: templateId,
      status: "ready",
      cut_point_sec: 3.133,
      cut_frame: 94,
      duration_sec: 38.73,
      fps: 30,
      width: 1080,
      height: 1920,
      hook_type: "person",
      hook_duration_sec: 3.133,
      tail_path: `library/${templateId}/tail.mp4`,
      audio_path: `library/${templateId}/audio.m4a`,
      preview_path: `library/${templateId}/preview.png`,
      text_layers: [{ content: "на каком языке", x: 0.5, y: 0.2, start_sec: 0, end_sec: 3.133 }],
    };
    const s = reachSetup("reach-complete-analysis", payload);
    expect(await (await s.run()).json()).toEqual({ ok: true });
    expect(s.store.completeAnalysis).toHaveBeenCalledOnce();
  });

  it("rejects a complete payload that points outside the template folder", async () => {
    const s = reachSetup("reach-complete-analysis", {
      template_id: templateId,
      status: "ready",
      tail_path: "other/uuid/tail.mp4",
    });
    expect((await s.run()).status).toBe(400);
    expect(s.store.completeAnalysis).not.toHaveBeenCalled();
  });

  it("rejects complete when the template is not analyzing", async () => {
    const s = reachSetup("reach-complete-analysis", { template_id: templateId, status: "ready" });
    s.store.template.mockResolvedValue({ ...row, status: "ready" });
    expect((await s.run()).status).toBe(409);
  });

  it("allows library paths and rejects traversal", () => {
    expect(reachPathAllowed(row, `library/${templateId}/tail.mp4`)).toBe(true);
    expect(reachPathAllowed(row, `library/${templateId}/../secret`)).toBe(false);
    expect(reachPathAllowed({ ...row, owner_user_id: owner, origin: "user_upload" }, `${owner}/${templateId}/audio.m4a`)).toBe(true);
  });
});

describe("claim enrichment for a reach batch", () => {
  it("adds reach media URLs and text layers to a kind=reach claim", async () => {
    const store = {
      claim: vi.fn<WorkerStore["claim"]>().mockResolvedValue({ id: batchId, user_id: owner }),
      assets: vi.fn().mockResolvedValue([
        { object_path: `${owner}/face.mp4`, file_name: "face.mp4", backing_kind: "talking_head" },
      ]),
      download: vi.fn().mockResolvedValue("https://storage.example/source"),
      batch: vi.fn().mockResolvedValue({ id: batchId, user_id: owner, status: "processing", kind: "reach", template_id: templateId }),
      upload: vi.fn(),
      complete: vi.fn(),
      fail: vi.fn(),
      reachTemplate: vi.fn().mockResolvedValue({
        id: templateId,
        hook_type: "person",
        cut_point_sec: 3.133,
        cut_frame: 94,
        duration_sec: 38.73,
        fps: 30,
        hook_duration_sec: 3.133,
        tail_path: `library/${templateId}/tail.mp4`,
        audio_path: `library/${templateId}/audio.m4a`,
        text_layers: [{ content: "Хук", x: 0.5, y: 0.2 }],
      }),
      downloadReach: vi.fn().mockImplementation(async (path: string) => `https://storage.example/reach/${path}`),
    } satisfies WorkerStore;
    const request = new Request("https://example.test/api/public/worker/claim", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    const response = await handleRenderWorker(request, "claim", { token, store: async () => store, log: vi.fn() });
    const body = await response.json();
    expect(body.batch).toEqual({ id: batchId, user_id: owner, kind: "reach", template_id: templateId });
    expect(body.assets[0].backing_kind).toBe("talking_head");
    expect(body.reach.cut_frame).toBe(94);
    expect(body.reach.hook_type).toBe("person");
    expect(body.reach.tail_download_url).toContain("/tail.mp4");
    expect(body.reach.text_layers[0].content).toBe("Хук");
    expect(store.downloadReach).toHaveBeenCalledTimes(2);
    expect(body.reach).toMatchObject({ insert_position: "start", insert_start_sec: 0, insert_end_sec: 3.133 });
    expect(body.reach.head_download_url).toBeUndefined();
  });
});

describe("start or middle segment on reach templates", () => {
  const base = {
    template_id: templateId,
    status: "ready",
    cut_point_sec: 9.8,
    cut_frame: 294,
    tail_path: `library/${templateId}/tail.mp4`,
    audio_path: `library/${templateId}/audio.m4a`,
  };

  it("hands out a head upload next to tail/audio/preview and passes a manual segment", async () => {
    const s = reachSetup("reach-claim-analysis");
    s.store.claimAnalysis.mockResolvedValue({ ...row, insert_position: "middle", insert_start_sec: "6.4", insert_end_sec: "9.8" });
    const body = await (await s.run()).json();
    expect(body.template.uploads.head.object_path).toBe(`library/${templateId}/head.mp4`);
    expect(s.store.upload).toHaveBeenCalledWith(`library/${templateId}/head.mp4`);
    expect(body.template).toMatchObject({ insert_position: "middle", insert_start_sec: 6.4, insert_end_sec: 9.8 });
  });

  it("claims of templates without the new fields send null (start)", async () => {
    const s = reachSetup("reach-claim-analysis");
    const body = await (await s.run()).json();
    expect(body.template).toMatchObject({ insert_position: null, insert_start_sec: null, insert_end_sec: null });
  });

  it("accepts a middle segment with a head clip inside the template folder", async () => {
    const s = reachSetup("reach-complete-analysis", {
      ...base,
      insert_position: "middle",
      insert_start_sec: 6.4,
      insert_end_sec: 9.8,
      head_path: `library/${templateId}/head.mp4`,
    });
    expect(await (await s.run()).json()).toEqual({ ok: true });
    expect(s.store.completeAnalysis.mock.calls[0]?.[0]).toMatchObject({ insert_position: "middle", head_path: `library/${templateId}/head.mp4` });
  });

  it("rejects a middle segment without head, with bad times or a foreign head path", async () => {
    const noHead = reachSetup("reach-complete-analysis", { ...base, insert_position: "middle", insert_start_sec: 6.4, insert_end_sec: 9.8 });
    expect((await noHead.run()).status).toBe(400);
    const badTimes = reachSetup("reach-complete-analysis", {
      ...base, insert_position: "middle", insert_start_sec: 9.8, insert_end_sec: 6.4, head_path: `library/${templateId}/head.mp4`,
    });
    expect((await badTimes.run()).status).toBe(400);
    const foreign = reachSetup("reach-complete-analysis", {
      ...base, insert_position: "middle", insert_start_sec: 6.4, insert_end_sec: 9.8, head_path: "other/uuid/head.mp4",
    });
    expect((await foreign.run()).status).toBe(400);
    expect(foreign.store.completeAnalysis).not.toHaveBeenCalled();
  });

  it("maps the payload to columns and detects a missing-column error (0019 not applied)", () => {
    expect(insertSegmentUpdate({ ...base, status: "ready" } as never)).toEqual({});
    expect(insertSegmentUpdate({ ...base, status: "ready", insert_position: "start", insert_end_sec: 3.1 } as never))
      .toEqual({ insert_position: "start", insert_start_sec: 0, insert_end_sec: 3.1, head_path: null });
    expect(isMissingColumnError({ code: "PGRST204", message: "Could not find the 'insert_position' column" })).toBe(true);
    expect(isMissingColumnError({ code: "42703", message: "column reach_templates.head_path does not exist" })).toBe(true);
    expect(isMissingColumnError({ code: "23514", message: "check constraint" })).toBe(false);
  });

  it("falls back to the start for old or incomplete templates", () => {
    expect(reachInsertSegment({ cut_point_sec: 3.133 })).toEqual({ position: "start", start_sec: 0, end_sec: 3.133 });
    expect(reachInsertSegment({ cut_point_sec: 9.8, insert_position: "middle", insert_start_sec: 6.4, insert_end_sec: 9.8 }).position).toBe("start");
    expect(reachInsertSegment({
      cut_point_sec: 9.8, insert_position: "middle", insert_start_sec: 6.4, insert_end_sec: 9.8, head_path: `library/${templateId}/head.mp4`,
    })).toEqual({ position: "middle", start_sec: 6.4, end_sec: 9.8 });
  });

  it("adds the head URL and segment to a kind=reach claim", async () => {
    const store = {
      claim: vi.fn<WorkerStore["claim"]>().mockResolvedValue({ id: batchId, user_id: owner }),
      assets: vi.fn().mockResolvedValue([{ object_path: `${owner}/pod.mp4`, file_name: "pod.mp4" }]),
      download: vi.fn().mockResolvedValue("https://storage.example/source"),
      batch: vi.fn().mockResolvedValue({ id: batchId, user_id: owner, status: "processing", kind: "reach", template_id: templateId }),
      upload: vi.fn(),
      complete: vi.fn(),
      fail: vi.fn(),
      reachTemplate: vi.fn().mockResolvedValue({
        id: templateId,
        hook_type: "other",
        cut_point_sec: 9.8,
        cut_frame: 294,
        duration_sec: 30,
        fps: 30,
        hook_duration_sec: 3.4,
        tail_path: `library/${templateId}/tail.mp4`,
        audio_path: `library/${templateId}/audio.m4a`,
        insert_position: "middle",
        insert_start_sec: 6.4,
        insert_end_sec: 9.8,
        head_path: `library/${templateId}/head.mp4`,
        text_layers: [],
      }),
      downloadReach: vi.fn().mockImplementation(async (path: string) => `https://storage.example/reach/${path}`),
    } satisfies WorkerStore;
    const request = new Request("https://example.test/api/public/worker/claim", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    const body = await (await handleRenderWorker(request, "claim", { token, store: async () => store, log: vi.fn() })).json();
    expect(body.reach).toMatchObject({ insert_position: "middle", insert_start_sec: 6.4, insert_end_sec: 9.8 });
    expect(body.reach.head_download_url).toContain("/head.mp4");
    expect(store.downloadReach).toHaveBeenCalledTimes(3);
  });
});
