import { describe, expect, it } from "vitest";
import {
  EXPERT_VIDEO_COST,
  cleanExpertScript,
  expertCaptionCues,
  expertCaptionsSrt,
  expertSpeechSeconds,
  expertWordCount,
  fallbackExpertScript,
  resolveExpertVoiceId,
} from "@/lib/expert-video";
import { OKI_DEFAULT_VOICE_ID } from "@/lib/oki-voices";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

describe("expert video helpers", () => {
  it("counts words and estimates speech length", () => {
    expect(expertWordCount("  Сегодня коротко про консультацию  ")).toBe(4);
    expect(expertSpeechSeconds("а".repeat(113))).toBe(10);
  });

  it("cleans long dashes and builds a fallback script", () => {
    expect(cleanExpertScript("Привет — мир")).toBe("Привет - мир");
    const script = fallbackExpertScript("первая консультация", "ru", "Помогаю экспертам");
    expect(script).toMatch(/первая консультация/);
    expect(script).not.toMatch(/[—–]/);
    expect(script.length).toBeGreaterThan(80);
  });

  it("builds timed captions and keeps a known voice", () => {
    const cues = expertCaptionCues("Первая фраза. Вторая фраза.", 10);
    expect(cues).toHaveLength(2);
    expect(cues[0]?.start).toBe(0);
    expect(cues[1]?.end).toBe(10);
    expect(expertCaptionsSrt("Первая фраза. Вторая фраза.", 10)).toMatch(/-->/);
    expect(resolveExpertVoiceId("nope")).toBe(OKI_DEFAULT_VOICE_ID);
    expect(EXPERT_VIDEO_COST).toBe(32);
  });

  it("studio copy stays informal, short-dash and without service names", () => {
    const blob = JSON.stringify({ ru: ru.expertVideo, en: en.expertVideo, lead: ru.myContent.createLeadOpen });
    expect(blob).not.toMatch(/[—–]|тариф|Цех|HeyGen|ElevenLabs|Kling|Kie|OpenAI|Grok/i);
    expect(ru.expertVideo.create).toBe("Создать экспертное видео");
    expect(ru.myContent.kindCreate).toBe("Создать");
  });
});
