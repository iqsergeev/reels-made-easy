import { describe, expect, it } from "vitest";
import { pickOwnAvatarPortrait, pickOwnAvatarVoice, speechLanguage } from "@/lib/expert-own";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

const f = (kind: string, name: string) => ({ kind, name, path: "u/" + name });

describe("expert own voice and avatars", () => {
  it("uses the original photo, not the 16:9 passport sheet", () => {
    const files = [f("image", "passport"), f("video", "video-passport"), f("image", "photo-2"), f("image", "photo-1"), f("audio", "voice")];
    expect(pickOwnAvatarPortrait(files)?.name).toBe("photo-1");
    expect(pickOwnAvatarPortrait([f("image", "passport")])?.name).toBe("passport");
    expect(pickOwnAvatarPortrait([f("audio", "voice")])).toBeNull();
  });

  it("finds the recorded voice of an avatar", () => {
    expect(pickOwnAvatarVoice([f("image", "photo-1"), f("audio", "voice")])?.name).toBe("voice");
    expect(pickOwnAvatarVoice([f("image", "photo-1")])).toBeNull();
  });

  it("detects Russian speech for stress placement", () => {
    expect(speechLanguage("Привет всем")).toBe("ru");
    expect(speechLanguage("Hello there")).toBe("en");
  });

  it("new copy stays informal, short-dash and without service names", () => {
    const keys = ["ownAvatars", "ownAvatarsEmpty", "myAvatarNote", "moduleAvatarNote", "avatarModuleHint", "ownVoices", "ownVoicesEmpty", "voiceModuleHint", "listenVoice", "moduleAvatarCost"] as const;
    const blob = JSON.stringify(keys.map((k) => [ru.expertVideo[k], en.expertVideo[k]]));
    expect(blob).not.toMatch(/[—–]|тариф|HeyGen|ElevenLabs|Kling|Kie/i);
    expect(blob).not.toMatch(/undefined/);
  });
});
