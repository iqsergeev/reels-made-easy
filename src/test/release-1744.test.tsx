import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OkiFreeOfferBlock } from "@/components/cabinet/OkiFreeOfferBlock";
import { OverlaySourceCard } from "@/components/cabinet/OverlaySourceCard";
import { exifRotateFilter, normalizeAvatarPhotoBytes } from "@/lib/avatar-photo-normalize.server";
import { avatarPhotoPrompt } from "@/lib/avatar-creation";
import { jpegOrientation } from "@/lib/overlay-photo.server";

vi.mock("@/lib/manual-plans.functions", () => ({
  getManualPlans: vi.fn(async () => ({ backings: true, full: true })),
  createManualPlanInvoice: vi.fn(async ({ data }: { data: { plan: string } }) => ({
    ok: true,
    paymentUrl: "https://app.lava.top/checkout/" + data.plan,
  })),
}));

describe("1.744: аватар, оффер и подложки", () => {
  it("OkiFreeOfferBlock показывает три уровня без слова «тариф» и открывает оплату на месте", async () => {
    const onNavigate = vi.fn();
    render(<OkiFreeOfferBlock lang="ru" onNavigate={onNavigate} />);

    const root = screen.getByTestId("oki-free-offer-block");
    const text = root.textContent ?? "";
    expect(text).toContain("Бесплатно");
    expect(text).toContain("Базовый");
    expect(text).toContain("1 690 ₽");
    expect(text).toContain("Полный доступ");
    expect(text).toContain("4 990 ₽");
    expect(text.toLowerCase()).not.toMatch(/тариф/);
    expect(text).not.toContain("—");

    const payBtn = screen.getByTestId("oki-free-offer-pay-backings");
    await waitFor(() => expect(payBtn).toBeEnabled());
    fireEvent.click(payBtn);
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith("https://app.lava.top/checkout/backings"));
  });

  it("exifRotateFilter и normalizeAvatarPhotoBytes выпрямляют JPEG с EXIF Orientation = 6", async () => {
    expect(exifRotateFilter(6)).toBe("transpose=1,");
    expect(exifRotateFilter(8)).toBe("transpose=2,");
    expect(exifRotateFilter(1)).toBe("");

    // Создаём реальный 120x80 JPEG и вшиваем EXIF Orientation = 6 (как на iPhone).
    const dir = mkdtempSync(join(tmpdir(), "xr-exif-test-"));
    try {
      const jpgPath = join(dir, "raw.jpg");
      execFileSync("ffmpeg", [
        "-y", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=blue:s=120x80:d=1",
        "-frames:v", "1", jpgPath,
      ]);
      const raw = readFileSync(jpgPath);
      const exifApp1 = Buffer.from(
        "ffe100224578696600004d4d002a00000008000101120003000000010006000000000000",
        "hex",
      );
      const withExif = Buffer.concat([raw.subarray(0, 2), exifApp1, raw.subarray(2)]);
      expect(jpegOrientation(withExif)).toBe(6);

      const norm = await normalizeAvatarPhotoBytes(new Uint8Array(withExif), "jpg");
      expect(norm).not.toBeNull();
      expect(jpegOrientation(norm!)).toBe(1);

      const outPath = join(dir, "norm.jpg");
      writeFileSync(outPath, norm!);
      const dims = execFileSync("ffprobe", [
        "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", outPath,
      ], { encoding: "utf8" }).trim();
      // После поворота на 90° 120x80 становится вертикальным 80x120!
      expect(dims).toBe("80,120");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("avatarPhotoPrompt сохраняет геометрию и пропорции лица без длинных тире", () => {
    const ru = avatarPhotoPrompt("ru", "");
    const en = avatarPhotoPrompt("en", "");
    expect(ru).toContain("пропорции");
    expect(ru).toContain("без перекосов");
    expect(ru).not.toContain("—");
    expect(en).toContain("zero facial distortion");
    expect(en).not.toContain("—");
  });

  it("OverlaySourceCard показывает статус подготовки подложки вместо немой неактивной кнопки", () => {
    render(
      <OverlaySourceCard
        lang="ru"
        mode="simple"
        state={{
          scene: "Человек в студии",
          duration: 6,
          hooks: ["Тестовый хук"],
          short: "Тестовый хук",
          long: "Тестовый длинный текст",
          extra: "",
          caption: "Описание",
          length: "short",
        }}
        busy={false}
        failed=""
        locked={false}
        canAct={false}
        canBuild={true}
        saving={false}
        videoUrl={null}
        onChange={() => undefined}
        onRewrite={() => undefined}
        onBuild={() => undefined}
        onSave={() => undefined}
      />,
    );
    expect(screen.getByTestId("oki-source-create-video").textContent).toContain("Готовлю подложку...");
  });
});
