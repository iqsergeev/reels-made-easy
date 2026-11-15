import { describe, expect, it } from "vitest";
import {
  HOOK_GENERATE_CHUNK,
  applyGeneratedHooks,
  canAssembleBatch,
  collectHookChunks,
  hookGenerateChunks,
  hooksAreLoading,
  hooksAreReady,
  idsNeedingHooks,
  markHooksError,
  markHooksLoading,
  queueHooksForRetry,
  rewriteHooksCodeWord,
  type HookDraft,
} from "../lib/hook-queue";

const draft = (id: string, hookStatus: HookDraft["hookStatus"], hookText = ""): HookDraft => ({
  id,
  hookStatus,
  hookText,
});

describe("idsNeedingHooks", () => {
  it("picks only queued drafts", () => {
    expect(
      idsNeedingHooks([
        draft("a", "queued"),
        draft("b", "loading"),
        draft("c", "ready", "Хук"),
        draft("d", "error"),
      ]),
    ).toEqual(["a"]);
  });
});

describe("hooksAreReady / hooksAreLoading", () => {
  it("is ready only when every hook has text", () => {
    expect(hooksAreReady([draft("a", "ready", "Один"), draft("b", "ready", "Два")])).toBe(true);
    expect(hooksAreReady([draft("a", "ready", "Один"), draft("b", "ready", "  ")])).toBe(false);
    expect(hooksAreReady([draft("a", "loading")])).toBe(false);
    expect(hooksAreReady([])).toBe(false);
  });
  it("treats queued and loading as in-flight", () => {
    expect(hooksAreLoading([draft("a", "ready", "Один"), draft("b", "queued")])).toBe(true);
    expect(hooksAreLoading([draft("a", "ready", "Один")])).toBe(false);
  });
});

describe("canAssembleBatch", () => {
  it("requires uploads and hooks, and the exact demo count", () => {
    expect(
      canAssembleBatch({ fileCount: 3, allUploaded: true, hooksReady: true, demo: true, exact: 3 }),
    ).toBe(true);
    expect(
      canAssembleBatch({ fileCount: 2, allUploaded: true, hooksReady: true, demo: true, exact: 3 }),
    ).toBe(false);
    expect(
      canAssembleBatch({
        fileCount: 3,
        allUploaded: false,
        hooksReady: true,
        demo: true,
        exact: 3,
      }),
    ).toBe(false);
    expect(
      canAssembleBatch({
        fileCount: 3,
        allUploaded: true,
        hooksReady: false,
        demo: true,
        exact: 3,
      }),
    ).toBe(false);
  });
  it("after payment any positive count is enough", () => {
    expect(
      canAssembleBatch({
        fileCount: 1,
        allUploaded: true,
        hooksReady: true,
        demo: false,
        exact: null,
      }),
    ).toBe(true);
    expect(
      canAssembleBatch({
        fileCount: 0,
        allUploaded: true,
        hooksReady: true,
        demo: false,
        exact: null,
      }),
    ).toBe(false);
  });
});

describe("applyGeneratedHooks", () => {
  it("assigns hooks by id and skips removed files", () => {
    const next = applyGeneratedHooks(
      [draft("a", "loading"), draft("c", "loading")],
      ["a", "b", "c"],
      ["Первый", "Второй", "Третий"],
    );
    expect(next).toEqual([draft("a", "ready", "Первый"), draft("c", "ready", "Третий")]);
  });
  it("marks a missing hook as an error", () => {
    expect(applyGeneratedHooks([draft("a", "loading")], ["a"], ["  "])).toEqual([
      draft("a", "error", ""),
    ]);
  });
});

describe("mark and retry helpers", () => {
  it("marks only requested ids as loading or error", () => {
    const files = [draft("a", "queued"), draft("b", "queued")];
    const loading = markHooksLoading(files, ["a"]);
    expect(loading[0]?.hookStatus).toBe("loading");
    expect(loading[1]?.hookStatus).toBe("queued");
    expect(markHooksError(loading, ["a"])[0]?.hookStatus).toBe("error");
    expect(markHooksError([draft("a", "ready", "Хук")], ["a"])[0]?.hookStatus).toBe("ready");
  });
  it("re-queues one hook or all of them", () => {
    const files = [draft("a", "ready", "Один"), draft("b", "error", "Два")];
    expect(queueHooksForRetry(files, ["b"])).toEqual([
      draft("a", "ready", "Один"),
      draft("b", "queued", "Два"),
    ]);
    expect(queueHooksForRetry(files, "all")).toEqual([
      draft("a", "queued", ""),
      draft("b", "queued", ""),
    ]);
  });
});

describe("hookGenerateChunks / collectHookChunks", () => {
  it("splits a large request into chunks of ten", () => {
    expect(hookGenerateChunks(0)).toEqual([]);
    expect(hookGenerateChunks(3)).toEqual([3]);
    expect(hookGenerateChunks(10)).toEqual([10]);
    expect(hookGenerateChunks(23)).toEqual([10, 10, 3]);
    expect(hookGenerateChunks(23, 10)).toHaveLength(Math.ceil(23 / HOOK_GENERATE_CHUNK));
  });
  it("preserves order when chunks run concurrently", async () => {
    const calls: number[] = [];
    const result = await collectHookChunks([2, 3, 1], async (count) => {
      calls.push(count);
      await new Promise((resolve) => setTimeout(resolve, count === 2 ? 30 : 5));
      return {
        hooks: count === 2 ? ["a", "b"] : count === 3 ? ["c", "d", "e"] : ["f"],
        source: count === 3 ? "templates" : "ai",
      };
    });
    expect(result.hooks).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(result.source).toBe("templates");
    expect(calls.sort()).toEqual([1, 2, 3]);
  });
});

describe("rewriteHooksCodeWord", () => {
  it("replaces the code word in ready hooks and keeps the comment call off the hook", () => {
    const next = rewriteHooksCodeWord(
      [draft("a", "ready", "Секрет — ГАЙД. Напиши «ГАЙД» в комментариях"), draft("b", "loading")],
      "гайд",
      "план",
    );
    expect(next[0]?.hookText).toContain("ПЛАН");
    expect(next[0]?.hookText).not.toContain("ГАЙД");
    expect(next[0]?.hookText).not.toMatch(/комментари/i);
    expect(next[1]?.hookText).toBe("");
  });
});
