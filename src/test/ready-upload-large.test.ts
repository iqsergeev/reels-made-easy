import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_LINK_UPLOAD_MAX_BYTES, MCP_UPLOAD_MAX_BYTES } from "../lib/mcp-references";
import { readyDirectMax, readyLimit, readyLimitMb } from "../lib/ready-upload";
import { cleanMetadataFile, probeVideoFile, sha256File } from "../lib/ready-video-file.server";

describe("XR-MEDIA-016: единый лимит готового видео", () => {
  it("один лимит 300 МБ для кабинета, import_reel и загрузки по ссылке", () => {
    expect(readyLimitMb).toBe(300);
    expect(readyLimit).toBe(300 * 1024 * 1024);
    expect(MCP_LINK_UPLOAD_MAX_BYTES).toBe(readyLimit);
    // Референсы генерации остаются со своим прежним лимитом.
    expect(MCP_UPLOAD_MAX_BYTES).toBe(100 * 1024 * 1024);
    // Файл Кости 82,6 МБ проходит, прежний лимит 64 МБ больше не действует.
    expect(82.6 * 1024 * 1024).toBeLessThan(readyLimit);
    expect(readyDirectMax).toBeLessThan(readyLimit);
  });

  it("описания MCP называют 300 МБ и не называют сторонние сервисы", async () => {
    const src = readFileSync(join(__dirname, "../lib/mcp.server.ts"), "utf8");
    expect(src).not.toContain("до 64 МБ");
    expect(src).toContain("до 300 МБ");
    const ui = readFileSync(join(__dirname, "../components/cabinet/ReadyUpload.tsx"), "utf8");
    expect(ui).not.toContain("64 МБ");
    expect(ui).not.toMatch(/zernio|kie\.ai/i);
    for (const line of src.split("\n").filter((l) => l.includes("300 МБ")))
      expect(line).not.toMatch(/zernio|kie\.ai/i);
  });

  it("ffprobe возвращает размер, разрешение, fps, битрейт, длительность и кодеки", async () => {
    const dir = mkdtempSync(join(tmpdir(), "xr-probe-"));
    try {
      const file = join(dir, "v.mp4");
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc=size=1080x1920:rate=24",
        "-f",
        "lavfi",
        "-i",
        "sine",
        "-t",
        "2",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        file,
      ]);
      const p = await probeVideoFile(file);
      expect(p?.isMp4).toBe(true);
      expect(p?.width).toBe(1080);
      expect(p?.height).toBe(1920);
      expect(p?.fps).toBe(24);
      expect(p?.videoCodec).toBe("h264");
      expect(p?.audioCodec).toBe("aac");
      expect(p?.durationSec).toBeGreaterThan(1.5);
      expect(p?.bitrateKbps).toBeGreaterThan(0);
      expect(p?.sizeBytes).toBe(statSync(file).size);
      expect(await sha256File(file)).toHaveLength(64);
      const clean = await cleanMetadataFile(file, dir, "test");
      const q = await probeVideoFile(clean);
      expect(q?.width).toBe(1080);
      expect(q?.videoCodec).toBe("h264");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("XR-MEDIA-016: upload_media по ссылке", () => {
  it("отклоняет не-https и закрытые адреса до скачивания", async () => {
    const { storeUploadFromUrl } = await import("../lib/mcp-references.server");
    for (const url of [
      "http://example.com/a.mp4",
      "https://localhost/a.mp4",
      "https://127.0.0.1/a.mp4",
      "https://10.0.0.5/a.mp4",
      "https://192.168.1.2/a.mp4",
    ]) {
      const r = await storeUploadFromUrl("u", url);
      expect(r.ok).toBe(false);
    }
  });
  it("описание upload_media объясняет fileUrl для файлов от 100 до 300 МБ", () => {
    const src = readFileSync(join(__dirname, "../lib/mcp.server.ts"), "utf8");
    expect(src).toContain("fileUrl");
    expect(src).toContain("от 100 до 300 МБ");
  });
});
