import { describe, expect, it } from "vitest";
import { MAX_FAILURE_LENGTH, formatFailure } from "./failure.mjs";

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
