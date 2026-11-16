import { describe, expect, it } from "vitest";
import { validate } from "../lib/auth";
import {
  detectLang,
  parseAcceptLanguage,
  parseLangCookie,
  preferredSupportedLang,
  resolveLang,
} from "../lib/lang-detect";

describe("detectLang", () => {
  it("uses the first system language when nothing is saved", () => {
    expect(detectLang({ languages: ["ru-RU"] })).toBe("ru");
    expect(detectLang({ languages: ["en-US"] })).toBe("en");
    expect(detectLang({ languages: ["en"] })).toBe("en");
    expect(resolveLang({ languages: ["en-GB", "ru"] }).source).toBe("languages");
  });

  it("maps CIS system languages to Russian", () => {
    expect(detectLang({ languages: ["uk-UA", "en"] })).toBe("ru");
    expect(detectLang({ languages: ["be"] })).toBe("ru");
    expect(detectLang({ languages: ["kk-KZ"] })).toBe("ru");
    expect(preferredSupportedLang(["hy-AM"])).toBe("ru");
  });

  it("falls back to Russian when the system language is unsupported", () => {
    expect(detectLang({ languages: ["de-DE"] })).toBe("ru");
    expect(detectLang({ languages: ["fr-FR", "en"] })).toBe("ru");
    expect(detectLang({ languages: ["es-ES", "en-US"] })).toBe("ru");
    expect(resolveLang({ languages: ["de-DE", "en"] }).source).toBe("default");
    expect(preferredSupportedLang(["de-DE", "en"])).toBe(null);
  });
  it("lets a saved choice win over the system language", () => {
    expect(detectLang({ saved: "en", languages: ["ru-RU"] })).toBe("en");
    expect(detectLang({ saved: "ru", languages: ["en-US"] })).toBe("ru");
    expect(detectLang({ saved: "en", languages: ["de-DE"] })).toBe("en");
    expect(resolveLang({ saved: "en", languages: ["ru-RU"] }).source).toBe("saved");
  });

  it("ignores an invalid saved value and uses the system language", () => {
    expect(detectLang({ saved: "de", languages: ["en-US"] })).toBe("en");
    expect(detectLang({ saved: "", languages: ["ru"] })).toBe("ru");
    expect(detectLang({ saved: "fr", languages: ["de"] })).toBe("ru");
  });

  it("defaults to Russian when nothing is known", () => {
    expect(detectLang({})).toBe("ru");
    expect(detectLang({ languages: [] })).toBe("ru");
    expect(resolveLang({}).source).toBe("default");
    expect(resolveLang({ languages: [] }).lang).toBe("ru");
  });
});

describe("headers and cookies", () => {
  it("parses Accept-Language by quality and uses the top tag", () => {
    expect(parseAcceptLanguage("en-US,en;q=0.9,ru;q=0.8")).toEqual(["en-US", "en", "ru"]);
    expect(parseAcceptLanguage("ru-RU,ru;q=0.9,en;q=0.8")).toEqual(["ru-RU", "ru", "en"]);
    expect(detectLang({ languages: parseAcceptLanguage("en;q=0.8, ru;q=0.9") })).toBe("ru");
    expect(detectLang({ languages: parseAcceptLanguage("de-DE,de;q=0.9,en;q=0.8") })).toBe("ru");
    expect(detectLang({ languages: parseAcceptLanguage("en-US,en;q=0.9") })).toBe("en");
    expect(parseAcceptLanguage(null)).toEqual([]);
  });

  it("reads the explicit language cookie", () => {
    expect(parseLangCookie("theme=dark; reels-lang=en; other=1")).toBe("en");
    expect(parseLangCookie("reels-lang=ru")).toBe("ru");
    expect(parseLangCookie("reels-lang=de")).toBe(null);
    expect(parseLangCookie(null)).toBe(null);
  });
});

describe("auth form validation follows the language", () => {
  it("returns Russian or English messages", () => {
    expect(validate("bad@", "short", "ru")).toMatchObject({
      email: "Похоже, в адресе почты опечатка",
      password: "Пароль от 8 символов",
    });
    expect(validate("bad@", "short", "en")).toMatchObject({
      email: "That email address looks like a typo",
      password: "Password must be at least 8 characters",
    });
  });
});
