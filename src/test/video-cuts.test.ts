import { describe, expect, it } from "vitest";
import {
  composeCutCaption,
  cutClipPath,
  fallbackCutCaption,
  formatClipTime,
  parseYoutubeId,
  plainDashes,
} from "@/lib/video-cuts";
import {
  handleCutsWorker,
  type CutJobRow,
  type CutsWorkerStore,
} from "@/lib/video-cuts-worker.server";

describe("video cuts helpers", () => {
  it("parses YouTube links", () => {
    expect(parseYoutubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("youtu.be/dQw4w9WgXcQ?si=x")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://m.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://www.youtube.com/live/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://vimeo.com/123")).toBeNull();
    expect(parseYoutubeId("https://www.youtube.com/playlist?list=PL1")).toBeNull();
    expect(parseYoutubeId("javascript:alert(1)")).toBeNull();
  });

  it("builds captions with hashtags and no long dashes", () => {
    const c = composeCutCaption("Смотри — это важно", ["#Бизнес", "бизнес", "a", "мысли вслух"]);
    expect(c).toBe("Смотри - это важно\n\n#бизнес #мысливслух");
    expect(plainDashes("a—b–c")).toBe("a-b-c");
    expect(fallbackCutCaption("Видео", 2)).toContain("#reels");
    expect(formatClipTime(75)).toBe("1:15");
    expect(formatClipTime(3725)).toBe("1:02:05");
    expect(cutClipPath("u", "j", 3)).toBe("u/cuts/j/clip-3.mp4");
  });
});

function fakeStore(job: CutJobRow | null) {
  const calls: { complete: unknown[]; fail: unknown[] } = { complete: [], fail: [] };
  const store: CutsWorkerStore = {
    claim: async () => job,
    job: async () => job,
    upload: async (p) => `https://signed/${p}`,
    existing: async (paths) => new Set(paths),
    complete: async (_j, input, captions) => {
      calls.complete.push({ input, captions });
      return true;
    },
    fail: async (id, error, code) => {
      calls.fail.push({ id, error, code });
      return true;
    },
  };
  return { store, calls };
}

const req = (body?: unknown, token = "secret") =>
  new Request("https://x/api", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });

const JOB: CutJobRow = {
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "22222222-2222-4222-8222-222222222222",
  source_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  video_id: "dQw4w9WgXcQ",
  status: "processing",
  attempts: 1,
};

describe("cuts worker API", () => {
  it("rejects a wrong token", async () => {
    const { store } = fakeStore(JOB);
    const res = await handleCutsWorker(req(undefined, "bad"), "cuts-claim", {
      token: "secret",
      store: async () => store,
    });
    expect(res.status).toBe(401);
  });

  it("claims a job with upload slots inside the user folder", async () => {
    const { store } = fakeStore(JOB);
    const res = await handleCutsWorker(req(), "cuts-claim", {
      token: "secret",
      store: async () => store,
    });
    const body = await res.json();
    expect(body.job.id).toBe(JOB.id);
    expect(body.uploads).toHaveLength(5);
    expect(body.uploads[0].object_path).toBe(`${JOB.user_id}/cuts/${JOB.id}/clip-1.mp4`);
  });

  it("completes with AI captions and falls back when AI fails", async () => {
    const { store, calls } = fakeStore(JOB);
    const clips = [
      { sequence: 1, start_sec: 10, end_sec: 30, transcript: "a" },
      { sequence: 2, start_sec: 60, end_sec: 75, transcript: "b" },
    ];
    const res = await handleCutsWorker(
      req({ job_id: JOB.id, title: "T", clips }),
      "cuts-complete",
      {
        token: "secret",
        store: async () => store,
        captions: async () => ({
          captions: new Map([[1, "Первый\n\n#a1"]]),
          usage: null,
          model: "m",
        }),
        log: () => {},
      },
    );
    expect(res.status).toBe(200);
    const { captions } = calls.complete[0] as { captions: Map<number, string> };
    expect(captions.get(1)).toBe("Первый\n\n#a1");
    expect(captions.get(2)).toContain("#reels");
  });

  it("rejects gaps in clip numbers and too long clips", async () => {
    const { store } = fakeStore(JOB);
    const bad = await handleCutsWorker(
      req({ job_id: JOB.id, clips: [{ sequence: 2, start_sec: 0, end_sec: 10 }] }),
      "cuts-complete",
      { token: "secret", store: async () => store },
    );
    expect(bad.status).toBe(400);
    const long = await handleCutsWorker(
      req({ job_id: JOB.id, clips: [{ sequence: 1, start_sec: 0, end_sec: 60 }] }),
      "cuts-complete",
      { token: "secret", store: async () => store },
    );
    expect(long.status).toBe(400);
  });

  it("records a failure with its code", async () => {
    const { store, calls } = fakeStore(JOB);
    const res = await handleCutsWorker(
      req({ job_id: JOB.id, code: "download_blocked", error: "bot check" }),
      "cuts-fail",
      {
        token: "secret",
        store: async () => store,
      },
    );
    expect(res.status).toBe(200);
    expect(calls.fail[0]).toMatchObject({ code: "download_blocked" });
  });

  it("refuses to complete a job that is not processing", async () => {
    const { store } = fakeStore({ ...JOB, status: "ready" });
    const res = await handleCutsWorker(
      req({ job_id: JOB.id, clips: [{ sequence: 1, start_sec: 0, end_sec: 10 }] }),
      "cuts-complete",
      {
        token: "secret",
        store: async () => store,
      },
    );
    expect(res.status).toBe(409);
  });
});
