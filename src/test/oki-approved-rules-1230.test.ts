import { describe, expect, it } from "vitest";
import {
  isPhotoAnimationRequest,
  isRepeatedPhotoFollowUp,
  isVideoModelChoiceRequest,
  isVideoStylingRequest,
  okiDecember30ContextRule,
  okiDecember30Rules,
  type OkiRuleHistoryTurn,
} from "@/lib/oki-approved-rules";
import { appGuideRu } from "@/lib/cabinet-help";
import { detectOkiAction } from "@/lib/oki-act";
import { shouldRouteVideosToOkiAnalysis } from "@/lib/oki-video-analysis";
import { okiChipGuideAnswer } from "@/lib/oki-next-steps";

const photo = "Вложение: hero.png [image]: storage://chat-attachments/u/hero.png";
const video = "Вложение: clip.mp4 [video]: storage://chat-attachments/u/clip.mp4";
const original: OkiRuleHistoryTurn[] = [
  {
    role: "user",
    text: "Сделай видео этим персонажем, он танцует и поёт «В лесу родилась ёлочка»\n" + photo,
  },
  { role: "assistant", text: "Хочешь сделать сам, или сделать мне?" },
];

describe("Одобренные правила обучения OKI (2026-12-30)", () => {
  it("добавляет пять правил в русские и английские инструкции", () => {
    const ru = okiDecember30Rules("ru");
    const en = okiDecember30Rules("en");
    expect(ru.split("\n")).toHaveLength(5);
    expect(en.split("\n")).toHaveLength(5);
    for (const line of ru.split("\n")) expect(appGuideRu()).toContain(line);
    expect(ru).toContain("сразу в первом предложении честно скажи");
    expect(ru).toContain("Не спрашивай «Хочешь сделать сам, или сделать мне?»");
    expect(en).toContain("Do not ask 'Want to do it yourself, or should I do it?'");
    expect(ru).toContain("В лесу родилась ёлочка");
    expect(ru).toContain("Не переключайся на хуки");
    expect(ru).toContain("не добавляй «за каждую купленную подписку»");
    expect(en).toContain("for every purchased subscription");
    for (const block of [ru, en]) {
      expect(block).not.toMatch(/[—–]/);
      expect(block).not.toMatch(/тариф|цех|производств|контент-завод/i);
    }
  });

  it("направляет запросы на оживление фото и выбор модели к содержательному ответу", () => {
    for (const q of [
      "Оживи аватара",
      "Сделай видео этим персонажем\n" + photo,
      "Сделай видео из этого фото, где она танцует и поёт\n" + photo,
      "Animate this photo",
    ]) {
      expect(isPhotoAnimationRequest(q), q).toBe(true);
      expect(detectOkiAction(q), q).toBeNull();
      expect(okiDecember30ContextRule(q), q).toContain("13.");
    }
    for (const q of [
      "Выбери модель которая сгенерирует мне видео прямо тут",
      "Подбери нейросеть для видео",
      "Pick a model that will generate a video for me right here",
    ]) {
      expect(isVideoModelChoiceRequest(q), q).toBe(true);
      expect(detectOkiAction(q), q).toBeNull();
      expect(okiChipGuideAnswer(q, null, "ru", true), q).toBeNull();
      expect(okiDecember30ContextRule(q), q).toContain("14.");
    }
    expect(detectOkiAction("Сделай видео")).toBe("collect");
    expect(isPhotoAnimationRequest("Сделай видео из моих фото")).toBe(false);
    expect(okiDecember30ContextRule("Расскажи о моём профиле")).toBeNull();
  });

  it("сохраняет исходный запрос при повторной отправке фото с «Делай»", () => {
    for (const q of [
      "Делай\n" + photo,
      "Сделай\n" + photo,
      "Делай!",
      "Сделай ты\n" + photo,
      photo,
    ]) {
      expect(isRepeatedPhotoFollowUp(q, original), q).toBe(true);
      const rule = okiDecember30ContextRule(q, original);
      expect(rule, q).toContain("15.");
      expect(rule, q).toContain("ёлочка");
    }
    expect(isRepeatedPhotoFollowUp("Напиши другой сценарий про лето", original)).toBe(false);
    expect(isRepeatedPhotoFollowUp("Делай", [])).toBe(false);
  });

  it("отправляет оформление видео и субтитры к речи в OKI вместо карточки хуков", () => {
    const q =
      "Добавь к видео 3D-графику, визуальные эффекты, полупрозрачный текст и субтитры к моей речи";
    expect(isVideoStylingRequest(q)).toBe(true);
    expect(shouldRouteVideosToOkiAnalysis(q, 1)).toBe(true);
    expect(detectOkiAction(q + "\n" + video)).toBeNull();
    expect(okiDecember30ContextRule(q + "\n" + video)).toContain("16.");
    expect(shouldRouteVideosToOkiAnalysis("Add subtitles for my speech", 1)).toBe(true);
    expect(shouldRouteVideosToOkiAnalysis("", 1)).toBe(false);
    expect(shouldRouteVideosToOkiAnalysis("Сделай видео с подложкой", 1)).toBe(false);
  });
});
