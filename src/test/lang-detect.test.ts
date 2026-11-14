import { describe, expect, it } from "vitest";
import { validate } from "../lib/auth";
import {
  countryFromHeaders,
  detectLang,
  parseAcceptLanguage,
  parseLangCookie,
  resolveLang,
} from "../lib/lang-detect";

describe("detectLang", () => {
  it("uses Russian for CIS countries even when the browser is English", () => {
    for (const country of ["RU", "BY", "KZ", "KG", "UA", "UZ", "TJ", "AM", "AZ"]) {
      expect(detectLang({ country, languages: ["en-US"] })).toBe("ru");
    }
  });

  it("uses English for everyone else when a country is known", () => {
    expect(detectLang({ country: "US", languages: ["ru-RU"] })).toBe("en");
    expect(detectLang({ country: "DE", languages: ["de-DE"] })).toBe("en");
  });

  it("falls back to Accept-Language when there is no country", () => {
    expect(detectLang({ languages: ["ru-RU"] })).toBe("ru");
    expect(detectLang({ languages: ["en-US"] })).toBe("en");
    expect(detectLang({ languages: ["uk-UA", "en"] })).toBe("ru");
  });

  it("uses the timezone only when language and country are inconclusive", () => {
    expect(detectLang({ languages: ["de-DE"], timeZone: "Europe/Moscow" })).toBe("ru");
    expect(detectLang({ languages: ["de-DE"], timeZone: "America/New_York" })).toBe("en");
    expect(detectLang({ languages: ["en-US"], timeZone: "Europe/Moscow" })).toBe("en");
  });

  it("lets a saved choice win over country and language", () => {
    expect(detectLang({ saved: "en", country: "RU", languages: ["ru-RU"] })).toBe("en");
    expect(detectLang({ saved: "ru", country: "US", languages: ["en-US"] })).toBe("ru");
    expect(resolveLang({ saved: "en", country: "RU" }).source).toBe("saved");
  });

  it("prefers a geo country over Accept-Language", () => {
    expect(detectLang({ country: "RU", languages: ["en-US"] })).toBe("ru");
    expect(detectLang({ country: "US", languages: ["ru-RU", "en"] })).toBe("en");
    expect(resolveLang({ country: "KZ", languages: ["en-US"] }).source).toBe("country");
  });

  it("ignores placeholder geo values and falls through", () => {
    expect(detectLang({ country: "XX", languages: ["en-US"] })).toBe("en");
    expect(detectLang({ country: "T1", languages: ["ru-RU"] })).toBe("ru");
    expect(detectLang({ country: "ZZ", languages: ["de-DE"], timeZone: "Europe/Moscow" })).toBe(
      "ru",
    );
  });

  it("defaults to English when nothing is known", () => {
    expect(detectLang({})).toBe("en");
    expect(resolveLang({}).source).toBe("default");
  });
});

describe("headers and cookies", () => {
  it("reads Cloudflare and other geo headers", () => {
    const headers = (entries: Record<string, string>) => new Headers(entries);
    expect(countryFromHeaders(headers({ "cf-ipcountry": "ru" }))).toBe("RU");
    expect(countryFromHeaders(headers({ "CF-IPCountry": "KZ" }))).toBe("KZ");
    expect(countryFromHeaders(headers({ "x-vercel-ip-country": "DE" }))).toBe("DE");
    expect(countryFromHeaders(headers({ "x-country-code": "UA" }))).toBe("UA");
    expect(countryFromHeaders(headers({ "cloudfront-viewer-country": "US" }))).toBe("US");
    expect(countryFromHeaders(headers({ "cf-ipcountry": "XX" }))).toBe(null);
    expect(
      countryFromHeaders(headers({ "cf-ipcountry": "RU", "x-vercel-ip-country": "US" })),
    ).toBe("RU");
  });

  it("parses Accept-Language by quality", () => {
    expect(parseAcceptLanguage("en-US,en;q=0.9,ru;q=0.8")).toEqual(["en-US", "en", "ru"]);
    expect(parseAcceptLanguage("ru-RU,ru;q=0.9,en;q=0.8")).toEqual(["ru-RU", "ru", "en"]);
    expect(detectLang({ languages: parseAcceptLanguage("en;q=0.8, ru;q=0.9") })).toBe("ru");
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
