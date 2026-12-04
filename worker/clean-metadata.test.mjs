import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLEAN_METADATA_ARGS } from "./clean-metadata.mjs";
import { buildRenderArgs } from "./overlay.mjs";
import { musicMixArgs } from "./music-mix.mjs";

const ffmpeg = spawnSync("ffmpeg", ["-version"]);
const haveFfmpeg = ffmpeg.status === 0;

function tags(file) {
  const out = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format_tags:stream_tags", "-of", "default=nw=1", file]);
  return String(out.stdout);
}

describe("метаданные готового ролика", () => {
  it("финальная сборка чистит теги входа и encoder", () => {
    const args = buildRenderArgs({ input: "in.mp4", output: "out.mp4", filter: "null" });
    const at = args.indexOf("-map_metadata");
    expect(at).toBeGreaterThan(-1);
    expect(args[at + 1]).toBe("-1");
    expect(args.join(" ")).toContain("-fflags +bitexact");
    expect(args.join(" ")).toContain("-flags:v +bitexact");
    // Выходные опции стоят до имени файла.
    expect(args.at(-1)).toBe("out.mp4");
    expect(at).toBeLessThan(args.length - 1);
    expect(CLEAN_METADATA_ARGS).toEqual(expect.arrayContaining(["-map_metadata", "-1"]));
  });

  it("вшивание трека тоже чистит метаданные", () => {
    const args = musicMixArgs({ video: "a.mp4", track: "t.mp3", output: "o.mp4", duration: 10, hasAudio: true });
    expect(args).toEqual(expect.arrayContaining(["-map_metadata", "-1"]));
    expect(args.at(-1)).toBe("o.mp4");
  });

  it.skipIf(!haveFfmpeg)("в настоящем файле нет title, comment, GPS и версий ffmpeg из исходника", () => {
    const dir = mkdtempSync(join(tmpdir(), "meta-"));
    try {
      const src = join(dir, "src.mp4");
      const out = join(dir, "out.mp4");
      const make = spawnSync("ffmpeg", [
        "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x568:rate=30:duration=1", "-f", "lavfi", "-i", "sine=duration=1",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
        "-metadata", "title=IMG_4321", "-metadata", "comment=Shot on phone", "-metadata", "location=+55.7558+037.6173/",
        "-movflags", "use_metadata_tags", src,
      ]);
      expect(make.status).toBe(0);
      expect(tags(src)).toContain("title=IMG_4321");
      const run = spawnSync("ffmpeg", ["-v", "error", ...buildRenderArgs({ input: src, output: out, filter: "scale=320:568" })]);
      expect(run.status, String(run.stderr)).toBe(0);
      const after = tags(out);
      expect(after).not.toMatch(/title=|comment=|location|creation_time/);
      // Версии Lavf/Lavc из тегов уходят, остаётся только безымянное «Lavc libx264» у потока.
      expect(after).not.toMatch(/Lavf|Lavc\d/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
