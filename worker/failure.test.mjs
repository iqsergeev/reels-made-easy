import { describe, expect, it } from "vitest";
import { MAX_FAILURE_LENGTH, formatFailure, renderEachSkippingBroken } from "./failure.mjs";

describe("worker failure text for /fail", () => {
  it("keeps an ffmpeg failure under the site limit with the cause from stderr", () => {
    const stderr = Array.from({ length: 80 }, (_, i) => `  lib${i} 1.2.3 / 1.2.3`).join("\n");
    const error = new Error(
      `Command failed: ffmpeg -y -i /tmp/reels-worker-1/source-1.mp4 -vf ${"drawtext=fontfile=/a.ttf:".repeat(200)}\n${stderr}\n` +
        "[Parsed_drawtext_3 @ 0x1] Option 'text_align' not found\nError initializing filter 'drawtext'",
    );
    const text = formatFailure(error);
    expect(text.length).toBeGreaterThan(0);
    expect(text.length).toBeLessThanOrEqual(MAX_FAILURE_LENGTH);
    expect(text.startsWith("Command failed: ffmpeg")).toBe(true);
    expect(text).toContain("Option 'text_align' not found");
    expect(text).not.toMatch(/[\r\n]/);
  });

  it("never returns empty text and hides URLs and bearer tokens", () => {
    expect(formatFailure(new Error(""))).toBe("Render failed");
    expect(formatFailure(undefined)).toBe("Render failed");
    const text = formatFailure(new Error("Download failed https://x.supabase.co/storage/v1/object/sign/a?token=abc Bearer secret123"));
    expect(text).not.toContain("token=abc");
    expect(text).not.toContain("secret123");
    expect(text).toContain("[url]");
  });
});

describe("renderEachSkippingBroken (битое видео не роняет партию)", () => {
  const seq = (_a, i) => i + 1;
  it("skips the broken item and keeps the good ones", async () => {
    const log = [];
    const { outputs, skipped } = await renderEachSkippingBroken(
      ["ok1", "bad", "ok2"],
      async (a, i) => {
        if (a === "bad") throw new Error("Command failed: ffmpeg\nmoov atom not found");
        return { sequence: i + 1, object_path: `p/reel-${i + 1}.mp4`, hook_text: a };
      },
      seq,
      (m) => log.push(m),
    );
    expect(outputs.map((o) => o.sequence)).toEqual([1, 3]);
    expect(skipped).toHaveLength(1);
    expect(skipped[0].sequence).toBe(2);
    expect(skipped[0].error).toContain("moov atom not found");
    expect(log[0]).toMatch(/Reel 2 skipped/);
  });

  it("renders concurrently up to concurrency limit and preserves output/skipped order", async () => {
    let active = 0;
    let peak = 0;
    const delays = [40, 10, 30, 5];
    const { outputs, skipped } = await renderEachSkippingBroken(
      ["a", "bad", "c", "d"],
      async (item, i) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, delays[i]));
        active -= 1;
        if (item === "bad") throw new Error("corrupt frame");
        return { sequence: i + 1, object_path: `p/reel-${i + 1}.mp4`, hook_text: item };
      },
      seq,
      () => {},
      { concurrency: 2 },
    );
    expect(peak).toBe(2);
    expect(outputs.map((o) => o.sequence)).toEqual([1, 3, 4]);
    expect(skipped.map((s) => s.sequence)).toEqual([2]);
  });

  it("fails the batch when nothing rendered", async () => {
    await expect(
      renderEachSkippingBroken(["bad"], async () => { throw new Error("broken"); }, seq, () => {}),
    ).rejects.toThrow("broken");
  });
});
