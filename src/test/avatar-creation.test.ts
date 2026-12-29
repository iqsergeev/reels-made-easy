import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  avatarCreationQuote,
  avatarPhotoPrompt,
  avatarVideoPrompt,
  AVATAR_VIDEO_MODEL,
  AVATAR_VIDEO_SECONDS,
} from "@/lib/avatar-creation";
import { isNewAccount } from "@/lib/avatar-creation-events";
import { contentModel } from "@/lib/content-models";
import { buildKieTask } from "@/lib/kie-client.server";

describe("Создать свой аватар", () => {
  it("стоимость складывается из фото-паспорта и видео", () => {
    const q = avatarCreationQuote();
    expect(q.photo).toBeGreaterThan(0);
    expect(q.video).toBeGreaterThan(0);
    expect(q.total).toBe(q.photo + q.video);
    expect(AVATAR_VIDEO_SECONDS).toBeGreaterThanOrEqual(5);
    expect(AVATAR_VIDEO_SECONDS).toBeLessThanOrEqual(10);
  });

  it("видеомодель принимает фото и голос", () => {
    const m = contentModel(AVATAR_VIDEO_MODEL);
    expect(m.slots).toContain("imageRefs");
    expect(m.slots).toContain("audioRefs");
    const built = buildKieTask({
      model: m.id,
      prompt: avatarVideoPrompt("ru"),
      aspect: "16:9",
      params: { duration: 8, quality: "720p", sound: true, _avatar_job: "x" },
      refs: { imageRefs: ["https://e/i.png"], audioRefs: ["https://e/a.mp3"] },
    });
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(JSON.stringify(built.body)).toContain("https://e/a.mp3");
      expect(JSON.stringify(built.body)).not.toContain("_avatar_job");
    }
  });

  it("тексты без длинных тире", () => {
    for (const s of [
      avatarPhotoPrompt("ru", ""),
      avatarVideoPrompt("ru"),
      readFileSync("src/components/cabinet/AvatarCreation.tsx", "utf8"),
      readFileSync("src/components/cabinet/AvatarCreationEntry.tsx", "utf8"),
    ]) {
      expect(s).not.toContain("\u2014");
    }
  });

  it("предложение только новым аккаунтам", () => {
    const now = Date.parse("2026-12-29T12:00:00Z");
    expect(isNewAccount("2026-12-29T11:00:00Z", now)).toBe(true);
    expect(isNewAccount("2026-12-20T11:00:00Z", now)).toBe(false);
    expect(isNewAccount(undefined, now)).toBe(false);
  });
});
