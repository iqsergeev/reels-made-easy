import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contentModel } from "@/lib/content-models";
import {
  cleanAvatarText,
  isOwnAvatarPath,
  planAvatarReference,
  type UserAvatarFile,
} from "@/lib/user-avatars";

const file = (kind: UserAvatarFile["kind"], n: number): UserAvatarFile => ({
  id: kind + n,
  kind,
  name: kind + n,
  ref: "storage://chat-attachments/u/chat/" + kind + n,
  url: null,
});
const avatar = {
  name: "Аврора",
  description: "Ведущая",
  traits: "Рыжие волосы",
  files: [file("image", 1), file("image", 2), file("video", 1), file("audio", 1)],
};

describe("Мои аватары", () => {
  it("подставляет фото и описание в генерацию изображения", () => {
    const plan = planAvatarReference(avatar, "image", contentModel("muse-video-2"));
    expect(plan.model.group).toBe("image");
    expect(plan.refs.refs).toHaveLength(2);
    expect(plan.refs.videoRefs).toBeUndefined();
    expect(plan.prompt).toContain("Аврора");
    expect(plan.prompt).toContain("Рыжие волосы");
  });

  it("для видео кладёт файлы в референсы, а не в первый кадр", () => {
    const plan = planAvatarReference(avatar, "video", contentModel("google-omni-flash"));
    expect(plan.model.slots).toContain("videoRefs");
    expect(plan.refs.firstFrame).toBeUndefined();
    expect(plan.refs.imageRefs).toHaveLength(2);
    expect(plan.refs.videoRefs).toHaveLength(1);
    expect(plan.refs.audioRefs).toHaveLength(1);
  });

  it("оставляет текущую подходящую модель", () => {
    expect(planAvatarReference(avatar, "video", contentModel("happywan")).model.id).toBe(
      "happywan",
    );
  });

  it("принимает только свои файлы и чистит длинные тире", () => {
    expect(isOwnAvatarPath("u1/chat/a.png", "u1")).toBe(true);
    expect(isOwnAvatarPath("u2/chat/a.png", "u1")).toBe(false);
    expect(isOwnAvatarPath("u1/../u2/a.png", "u1")).toBe(false);
    expect(cleanAvatarText("a \u2014 b", 10)).toBe("a - b");
  });

  it("интерфейс в стиле кабинета", () => {
    const ui = readFileSync("src/components/cabinet/MyAvatars.tsx", "utf8");
    expect(ui).toContain("Использовать как референс");
    expect(ui).not.toContain("\u2014");
    expect(ui).not.toMatch(/\b(bg|text|border)-(green|emerald|purple|violet|yellow|amber)-/);
  });
});
