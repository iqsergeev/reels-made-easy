import { describe, expect, it, vi } from "vitest";
import { handleRenderWorker, type WorkerAction, type WorkerStore } from "@/lib/render-worker.server";

const id = "11111111-1111-4111-8111-111111111111";
const owner = "22222222-2222-4222-8222-222222222222";
const token = "fixture-worker-credential";
const output = { sequence: 1, object_path: `${owner}/${id}/reel-1.mp4`, hook_text: "A hook" };
function setup(action: WorkerAction, body: unknown = {}, credential = token) {
  const store = {
    claim: vi.fn<WorkerStore["claim"]>().mockResolvedValue({ id, user_id: owner }),
    assets: vi.fn().mockResolvedValue([{ object_path: `${owner}/source.mp4`, file_name: "source.mp4" }]),
    download: vi.fn().mockResolvedValue("https://storage.example/source"),
    batch: vi.fn().mockResolvedValue({ id, user_id: owner, status: "processing" }),
    upload: vi.fn().mockResolvedValue("https://storage.example/upload"),
    complete: vi.fn().mockResolvedValue(true),
    fail: vi.fn().mockResolvedValue(true),
  } satisfies WorkerStore;
  const deps = { token, store: vi.fn().mockResolvedValue(store), log: vi.fn() };
  const request = new Request(`https://example.test/api/public/worker/${action}`, { method: "POST", headers: { Authorization: `Bearer ${credential}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { store, deps, run: () => handleRenderWorker(request, action, deps) };
}
describe("render worker API", () => {
  for (const action of ["claim", "upload-url", "complete", "fail"] as const) {
    for (const credential of ["", "wrong", "x".repeat(100)]) {
      it(`${action} denies invalid credentials before loading privileged access`, async () => {
        const s = setup(action, {}, credential);
        const response = await s.run();
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: "Unauthorized" });
        expect(s.deps.store).not.toHaveBeenCalled();
      });
    }
  }
  it("rejects an unconfigured token", async () => {
    const s = setup("claim"); s.deps.token = "";
    expect((await s.run()).status).toBe(401);
    expect(s.deps.store).not.toHaveBeenCalled();
  });
  it("returns null for an empty queue", async () => {
    const s = setup("claim"); s.store.claim.mockResolvedValue(null);
    expect(await (await s.run()).json()).toEqual({ batch: null });
    expect(s.store.assets).not.toHaveBeenCalled();
  });
  it("numbers sources from 1 with one-hour download links", async () => {
    const s = setup("claim");
    expect(await (await s.run()).json()).toEqual({ batch: { id, user_id: owner }, assets: [{ sequence: 1, file_name: "source.mp4", download_url: "https://storage.example/source", hook_text: "Я долго молчал об этом. Рассказываю", kind: "video" }] });
    expect(s.store.download).toHaveBeenCalledWith(`${owner}/source.mp4`, 3600);
  });
  it("does not sign cross-user source paths", async () => {
    const s = setup("claim"); s.store.assets.mockResolvedValue([{ object_path: "someone-else/source.mp4", file_name: "source.mp4" }]);
    expect((await s.run()).status).toBe(500);
    expect(s.store.download).not.toHaveBeenCalled();
    expect(s.store.fail).toHaveBeenCalledWith(id);
  });
  it("signs only the batch-owned ready output path", async () => {
    const s = setup("upload-url", { batch_id: id, sequence: 1 });
    expect(await (await s.run()).json()).toEqual({ object_path: output.object_path, upload_url: "https://storage.example/upload" });
    expect(s.store.upload).toHaveBeenCalledWith(output.object_path);
  });
  for (const action of ["upload-url", "complete", "fail"] as const) {
    it(`${action} rejects non-processing batches`, async () => {
      const s = setup(action, { batch_id: id, ...(action === "upload-url" ? { sequence: 1 } : action === "complete" ? { outputs: [output] } : { error: "Render failed" }) });
      s.store.batch.mockResolvedValue({ id, user_id: owner, status: "ready" });
      expect((await s.run()).status).toBe(409);
      expect(s.store.upload).not.toHaveBeenCalled(); expect(s.store.complete).not.toHaveBeenCalled(); expect(s.store.fail).not.toHaveBeenCalled();
    });
  }
  it("completes a batch without the broken sources the worker skipped and logs them", async () => {
    const s = setup("complete", { batch_id: id, outputs: [output], skipped: [{ sequence: 2, error: `moov atom not found ${token}` }] });
    expect(await (await s.run()).json()).toEqual({ ok: true });
    expect(s.store.complete).toHaveBeenCalledWith(id, [output]);
    const logged = String(s.deps.log.mock.calls[0]?.[0]);
    expect(logged).toContain("#2: moov atom not found");
    expect(logged).not.toContain(token);
  });
  it("stores how many distinct videos the worker skipped", async () => {
    const s = setup("complete", { batch_id: id, outputs: [output], skipped: [{ sequence: 2, error: "moov atom not found" }, { sequence: 3, error: "x" }, { sequence: 2, error: "again" }] });
    const markSkipped = vi.fn().mockResolvedValue(undefined);
    Object.assign(s.store, { markSkipped });
    expect(await (await s.run()).json()).toEqual({ ok: true });
    expect(markSkipped).toHaveBeenCalledWith(id, 2);
  });
  it("still answers ok when the skipped count cannot be stored (before migration 0022)", async () => {
    const s = setup("complete", { batch_id: id, outputs: [output], skipped: [{ sequence: 2, error: "broken" }] });
    Object.assign(s.store, { markSkipped: vi.fn().mockRejectedValue(new Error("column does not exist")) });
    const response = await s.run();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(s.deps.log.mock.calls.map((c) => String(c[0])).join("\n")).toContain("could not store skipped count");
  });
  it("does not touch the skipped count when nothing was skipped", async () => {
    const s = setup("complete", { batch_id: id, outputs: [output] });
    const markSkipped = vi.fn().mockResolvedValue(undefined);
    Object.assign(s.store, { markSkipped });
    await s.run();
    expect(markSkipped).not.toHaveBeenCalled();
  });
  it("completes via the atomic store operation", async () => {
    const s = setup("complete", { batch_id: id, outputs: [output] });
    expect(await (await s.run()).json()).toEqual({ ok: true });
    expect(s.store.complete).toHaveBeenCalledWith(id, [output]);
  });
  it("rejects cross-batch outputs", async () => {
    const s = setup("complete", { batch_id: id, outputs: [{ ...output, object_path: `${owner}/other/reel-1.mp4` }] });
    expect((await s.run()).status).toBe(400); expect(s.store.complete).not.toHaveBeenCalled();
  });
  it("rejects duplicate output sequences", async () => {
    const s = setup("complete", { batch_id: id, outputs: [output, output] });
    expect((await s.run()).status).toBe(400); expect(s.store.complete).not.toHaveBeenCalled();
  });
  it("rejects zero sequences", async () => {
    const s = setup("upload-url", { batch_id: id, sequence: 0 });
    expect((await s.run()).status).toBe(400); expect(s.store.upload).not.toHaveBeenCalled();
  });
  it("marks failures and logs their error", async () => {
    const s = setup("fail", { batch_id: id, error: "ffmpeg failed" });
    expect(await (await s.run()).json()).toEqual({ ok: true });
    expect(s.store.fail).toHaveBeenCalledWith(id); expect(s.deps.log).toHaveBeenCalledWith(`Render batch ${id} failed: ffmpeg failed`);
  });
  it("accepts a long ffmpeg failure and truncates it instead of answering 400", async () => {
    const long = `Command failed: ffmpeg -y -i /tmp/x.mp4 -vf ${"drawtext=x:".repeat(600)}\n[Parsed_drawtext_3] Option 'text_align' not found`;
    const s = setup("fail", { batch_id: id, error: long });
    const response = await s.run();
    expect(response.status).toBe(200);
    expect(s.store.fail).toHaveBeenCalledWith(id);
    const logged = String(s.deps.log.mock.calls[0]?.[0]);
    expect(logged.length).toBeLessThanOrEqual(`Render batch ${id} failed: `.length + 2000);
  });
  it("marks a failure with an empty error text as failed too", async () => {
    const s = setup("fail", { batch_id: id, error: "   " });
    expect((await s.run()).status).toBe(200);
    expect(s.deps.log).toHaveBeenCalledWith(`Render batch ${id} failed: Render failed`);
  });
  it("redacts the shared credential from supplied failure text", async () => {
    const s = setup("fail", { batch_id: id, error: `bad ${token}` });
    await s.run(); expect(s.deps.log).toHaveBeenCalledWith(`Render batch ${id} failed: bad [redacted]`);
  });
  it("claim adds an AI hook generated for the batch niche and language", async () => {
    const s = setup("claim");
    s.store.batch.mockResolvedValue({ id, user_id: owner, status: "processing", niche: "beauty", lang: "en" });
    const hooks = vi.fn().mockResolvedValue(["Fresh beauty hook"]);
    const body = await (await handleRenderWorker(new Request("https://x.test", { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "claim", { ...s.deps, hooks })).json();
    expect(hooks).toHaveBeenCalledWith("beauty", "en", 1);
    expect(body.assets[0].hook_text).toBe("Fresh beauty hook");
  });
  it("claim falls back to the niche preset when generation fails", async () => {
    const s = setup("claim");
    s.store.batch.mockResolvedValue({ id, user_id: owner, status: "processing", niche: "realty", lang: "ru" });
    const hooks = vi.fn().mockRejectedValue(new Error("gateway down"));
    const body = await (await handleRenderWorker(new Request("https://x.test", { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "claim", { ...s.deps, hooks })).json();
    expect(body.assets[0].hook_text).toBe("Эту квартиру смотрели сорок раз. Почему не купили");
  });
  it("claim reads an old niche from history as the personal blog / expert direction", async () => {
    const s = setup("claim");
    s.store.batch.mockResolvedValue({ id, user_id: owner, status: "processing", niche: "auto", lang: "ru" });
    const hooks = vi.fn().mockRejectedValue(new Error("gateway down"));
    const body = await (await handleRenderWorker(new Request("https://x.test", { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "claim", { ...s.deps, hooks })).json();
    expect(body.assets[0].hook_text).toBe("Я долго молчал об этом. Рассказываю");
  });
  it("claim replaces generated hooks longer than 60 characters", async () => {
    const s = setup("claim");
    s.store.batch.mockResolvedValue({ id, user_id: owner, status: "processing", niche: "realty", lang: "ru" });
    const hooks = vi.fn().mockResolvedValue(["x".repeat(61)]);
    const body = await (await handleRenderWorker(new Request("https://x.test", { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "claim", { ...s.deps, hooks })).json();
    expect(body.assets[0].hook_text).toBe("Эту квартиру смотрели сорок раз. Почему не купили");
  });
  it("claim prefers the hook the user approved for the asset and skips generation", async () => {
    const s = setup("claim");
    s.store.assets.mockResolvedValue([{ object_path: `${owner}/a.mp4`, file_name: "a.mp4", hook_text: "Свой хук. Напиши «ГАЙД» в комментариях" }]);
    const hooks = vi.fn().mockResolvedValue(["Generated"]);
    const body = await (await handleRenderWorker(new Request("https://x.test", { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "claim", { ...s.deps, hooks })).json();
    expect(hooks).not.toHaveBeenCalled();
    expect(body.assets[0].hook_text).toBe("Свой хук.");
  });
  it("claim does not append a comment call to generated or approved hooks", async () => {
    const s = setup("claim");
    s.store.assets.mockResolvedValue([
      { object_path: `${owner}/a.mp4`, file_name: "a.mp4", code_word: "ПЛАН" },
      { object_path: `${owner}/b.mp4`, file_name: "b.mp4", code_word: "МЕНЮ" },
      { object_path: `${owner}/c.mp4`, file_name: "c.mp4", hook_text: "Свой хук, пиши «ГАЙД»", code_word: "ГАЙД" },
      { object_path: `${owner}/d.mp4`, file_name: "d.mp4" },
    ]);
    const hooks = vi.fn().mockResolvedValue(["Первый хук", "Второй хук", "Третий", "Четвёртый"]);
    const body = await (await handleRenderWorker(new Request("https://x.test", { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "claim", { ...s.deps, hooks })).json();
    expect(body.assets.map((a: { hook_text: string }) => a.hook_text)).toEqual([
      "Первый хук",
      "Второй хук",
      "Свой хук, пиши «ГАЙД»",
      "Четвёртый",
    ]);
  });
  it("claim marks photo sources as images so the worker renders a still reel", async () => {
    const s = setup("claim");
    s.store.assets.mockResolvedValue([
      { object_path: `${owner}/a.jpg`, file_name: "a.jpg", content_type: "image/jpeg" },
      { object_path: `${owner}/b.mov`, file_name: "b.mov", content_type: "video/quicktime" },
    ]);
    const body = await (await handleRenderWorker(new Request("https://x.test", { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "claim", s.deps)).json();
    expect(body.assets.map((a: { kind: string }) => a.kind)).toEqual(["image", "video"]);
  });
  it("returns JSON on database failure", async () => {
    const s = setup("claim"); s.store.claim.mockRejectedValue(new Error("private database detail"));
    const response = await s.run(); expect(response.status).toBe(500); expect(await response.json()).toEqual({ error: "Worker operation failed" });
  });
  it("claim adds watermark_text for a demo account in the batch language", async () => {
    const s = setup("claim");
    s.store.batch.mockResolvedValue({ id, user_id: owner, status: "processing", niche: "auto", lang: "ru" });
    const hasActivePlan = vi.fn().mockResolvedValue(false);
    (s.store as WorkerStore).hasActivePlan = hasActivePlan;
    const body = await (await s.run()).json();
    expect(hasActivePlan).toHaveBeenCalledWith(owner);
    expect(body.watermark_text).toBe("Хитрые Reels · демо");
    expect(body.batch).toEqual({ id, user_id: owner });
  });
  it("claim uses the English demo watermark when the batch language is en", async () => {
    const s = setup("claim");
    s.store.batch.mockResolvedValue({ id, user_id: owner, status: "processing", lang: "en" });
    (s.store as WorkerStore).hasActivePlan = vi.fn().mockResolvedValue(false);
    const body = await (await s.run()).json();
    expect(body.watermark_text).toBe("Clever Reels · demo");
  });
  it("claim omits watermark_text for an active subscription", async () => {
    const s = setup("claim");
    const hasActivePlan = vi.fn().mockResolvedValue(true);
    (s.store as WorkerStore).hasActivePlan = hasActivePlan;
    const body = await (await s.run()).json();
    expect(hasActivePlan).toHaveBeenCalledWith(owner);
    expect(body).not.toHaveProperty("watermark_text");
  });
  it("claim omits watermark_text for the first build from the new-user funnel", async () => {
    const s = setup("claim");
    s.store.assets.mockResolvedValue([{ object_path: `${owner}/funnel/abc-source.mp4`, file_name: "source.mp4" }]);
    (s.store as WorkerStore).hasActivePlan = vi.fn().mockResolvedValue(false);
    const earlierBatches = vi.fn().mockResolvedValue(0);
    (s.store as WorkerStore).earlierBatches = earlierBatches;
    const body = await (await s.run()).json();
    expect(earlierBatches).toHaveBeenCalledWith(owner, id);
    expect(body).not.toHaveProperty("watermark_text");
  });
  it("claim keeps the demo watermark for funnel videos used after the first build", async () => {
    const s = setup("claim");
    s.store.assets.mockResolvedValue([{ object_path: `${owner}/reach/funnel-ab12cd34-source.mp4`, file_name: "source.mp4" }]);
    (s.store as WorkerStore).hasActivePlan = vi.fn().mockResolvedValue(false);
    (s.store as WorkerStore).earlierBatches = vi.fn().mockResolvedValue(1);
    expect((await (await s.run()).json()).watermark_text).toBe("Хитрые Reels · демо");
  });
  it("claim keeps the demo watermark for regular cabinet uploads and does not count batches", async () => {
    const s = setup("claim");
    (s.store as WorkerStore).hasActivePlan = vi.fn().mockResolvedValue(false);
    const earlierBatches = vi.fn().mockResolvedValue(0);
    (s.store as WorkerStore).earlierBatches = earlierBatches;
    expect((await (await s.run()).json()).watermark_text).toBe("Хитрые Reels · демо");
    expect(earlierBatches).not.toHaveBeenCalled();
  });
  it("claim keeps the demo watermark when the batch count read fails", async () => {
    const s = setup("claim");
    s.store.assets.mockResolvedValue([{ object_path: `${owner}/funnel/abc-source.mp4`, file_name: "source.mp4" }]);
    (s.store as WorkerStore).hasActivePlan = vi.fn().mockResolvedValue(false);
    (s.store as WorkerStore).earlierBatches = vi.fn().mockRejectedValue(new Error("db"));
    expect((await (await s.run()).json()).watermark_text).toBe("Хитрые Reels · демо");
  });
});
import { scheduleSlots } from "@/lib/cabinet-content";
describe("publish schedule", () => {
  it("puts 3 reels a day at 09:00, 13:00, 18:00 Moscow time from tomorrow", () => {
    const slots = scheduleSlots(4, 7, new Date("2026-11-13T18:00:00Z"));
    expect(slots).toEqual(["2026-11-14T06:00:00.000Z", "2026-11-14T10:00:00.000Z", "2026-11-14T15:00:00.000Z", "2026-11-15T06:00:00.000Z"]);
  });
  it("never schedules past the chosen period", () => {
    const slots = scheduleSlots(30, 7, new Date("2026-11-13T18:00:00Z"));
    expect(slots.every((s) => s <= "2026-11-20T15:00:00.000Z")).toBe(true);
  });
});
