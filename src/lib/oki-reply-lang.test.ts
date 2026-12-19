import { describe, expect, it } from "vitest";
import {
  isLanguageNeutralInput,
  resolveOkiReplyLang,
} from "./oki-reply-lang";

const IG_URL =
  "https://www.instagram.com/dmitriy_telenkov?dmpr=share&utm_source=qr";

describe("resolveOkiReplyLang", () => {
  it("keeps Russian UI when the user sends a bare Instagram URL or handle", () => {
    expect(resolveOkiReplyLang({ question: IG_URL, uiLang: "ru" })).toBe("ru");
    expect(resolveOkiReplyLang({ question: "@dmitriy_telenkov", uiLang: "ru" })).toBe("ru");
    expect(resolveOkiReplyLang({ question: "dmitriy_telenkov", uiLang: "ru" })).toBe("ru");
    expect(resolveOkiReplyLang({ question: "user@example.com", uiLang: "ru" })).toBe("ru");
    expect(resolveOkiReplyLang({ question: "12345", uiLang: "ru" })).toBe("ru");
  });

  it("does not switch to English for a URL after a Russian conversation", () => {
    expect(
      resolveOkiReplyLang({
        question: IG_URL,
        prior: ["Сделать разбор аккаунта", "Пришли @ник или ссылку на Instagram"],
      }),
    ).toBe("ru");
  });

  it("defaults to Russian when locale is unknown and the input is neutral", () => {
    expect(isLanguageNeutralInput(IG_URL)).toBe(true);
    expect(resolveOkiReplyLang({ question: IG_URL })).toBe("ru");
    expect(resolveOkiReplyLang({ question: "@brand.shop" })).toBe("ru");
  });

  it("keeps English UI for a URL and switches only on an explicit request", () => {
    expect(resolveOkiReplyLang({ question: IG_URL, uiLang: "en" })).toBe("en");
    expect(resolveOkiReplyLang({ question: "Please speak English", uiLang: "ru" })).toBe("en");
    expect(resolveOkiReplyLang({ question: "Отвечай по-русски", uiLang: "en" })).toBe("ru");
  });

  it("still detects a real English sentence when locale is unknown", () => {
    expect(resolveOkiReplyLang({ question: "How do I start here today?" })).toBe("en");
    expect(resolveOkiReplyLang({ question: "Как собрать ролик?" })).toBe("ru");
  });
});
