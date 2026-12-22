import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { isAudioAttachmentFile } from "@/lib/audio-refs";
import { convertAudioForRef, isAlreadySupportedAudio } from "@/lib/audio-refs.server";

const execFileAsync = promisify(execFile);

describe("аудио-референсы: распознавание и серверная автоконвертация в mp3", () => {
  it("определяет аудиофайлы по MIME и расширению (включая .ogg и .m4a без MIME)", () => {
    expect(isAudioAttachmentFile({ name: "voice.ogg", type: "" })).toBe(true);
    expect(isAudioAttachmentFile({ name: "memo.m4a", type: "" })).toBe(true);
    expect(isAudioAttachmentFile({ name: "clip.webm", type: "audio/webm" })).toBe(true);
    expect(isAudioAttachmentFile({ name: "track.mp3", type: "audio/mpeg" })).toBe(true);
    expect(isAudioAttachmentFile({ name: "photo.jpg", type: "image/jpeg" })).toBe(false);
    expect(isAudioAttachmentFile({ name: "video.mp4", type: "video/mp4" })).toBe(false);
  });

  it("isAlreadySupportedAudio пропускает только mp3 и wav", () => {
    expect(isAlreadySupportedAudio("voice.mp3", "audio/mpeg")).toBe("mp3");
    expect(isAlreadySupportedAudio("voice.wav", "audio/wav")).toBe("wav");
    expect(isAlreadySupportedAudio("voice.ogg", "audio/ogg")).toBeNull();
    expect(isAlreadySupportedAudio("voice.m4a", "audio/mp4")).toBeNull();
  });

  it("конвертирует реальный .ogg (opus/vorbis) в .mp3 через ffmpeg", async () => {
    const dir = await mkdtemp(join(tmpdir(), "xreels-test-ogg-"));
    const oggPath = join(dir, "sample.ogg");
    try {
      await execFileAsync(
        "ffmpeg",
        ["-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.4", "-c:a", "libopus", oggPath],
        { timeout: 15_000 },
      );
      const oggBytes = await readFile(oggPath);
      const blob = { type: "audio/ogg", arrayBuffer: async () => oggBytes.buffer.slice(oggBytes.byteOffset, oggBytes.byteOffset + oggBytes.byteLength) } as unknown as Blob;
      const converted = await convertAudioForRef(blob, "2026-12-22_12.49.38.ogg", "audio/ogg");
      expect(converted).not.toBeNull();
      expect(converted?.ext).toBe("mp3");
      expect(converted?.contentType).toBe("audio/mpeg");
      expect((converted?.bytes.byteLength ?? 0) > 100).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});
