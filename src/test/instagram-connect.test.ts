import { describe, expect, it } from "vitest";
import {
  connectReturnUrl,
  instagramContext,
  isAllowedOrigin,
  isUserProfile,
  parseConnectReturn,
  parseConnectSelect,
  parseConnectUserProfile,
  stripConnectParams,
  summarizeDemographics,
  userProfileKey,
} from "@/lib/instagram-connect";

describe("instagram connect helpers", () => {
  it("allows only our origins for the OAuth return", () => {
    expect(isAllowedOrigin("https://xreels.one")).toBe(true);
    expect(isAllowedOrigin("https://www.xreels.one")).toBe(true);
    expect(isAllowedOrigin("https://xreels.fun")).toBe(true);
    expect(isAllowedOrigin("https://www.xreels.fun")).toBe(true);
    expect(isAllowedOrigin("https://app.xreels.fun")).toBe(true);
    expect(isAllowedOrigin("http://xreels.fun")).toBe(false);
    expect(isAllowedOrigin("https://xreels.fun.evil.com")).toBe(false);
    expect(isAllowedOrigin("https://trygrowig.com")).toBe(true);
    expect(isAllowedOrigin("https://www.trygrowig.com")).toBe(true);
    expect(isAllowedOrigin("https://reels-made-easy.lovable.app")).toBe(true);
    expect(isAllowedOrigin("https://id-preview--abc.lovableproject.com")).toBe(true);
    expect(isAllowedOrigin("http://localhost:5173")).toBe(true);
    expect(isAllowedOrigin("http://trygrowig.com")).toBe(false);
    expect(isAllowedOrigin("http://xreels.one")).toBe(false);
    expect(isAllowedOrigin("https://xreels.one.evil.com")).toBe(false);
    expect(isAllowedOrigin("https://evilxreels.one")).toBe(false);
    expect(isAllowedOrigin("https://xreels.one/path")).toBe(false);
    expect(isAllowedOrigin("https://evil.com")).toBe(false);
    expect(isAllowedOrigin("https://trygrowig.com.evil.com")).toBe(false);
    expect(isAllowedOrigin("https://trygrowig.com/path")).toBe(false);
    expect(isAllowedOrigin("javascript:alert(1)")).toBe(false);
  });
  it("builds the return url and parses Zernio's answer", () => {
    expect(connectReturnUrl("https://xreels.one", "onboard")).toBe("https://xreels.one/cabinet?ig=onboard");
    expect(connectReturnUrl("https://xreels.one", "studio")).toBe("https://xreels.one/cabinet?ig=studio");
    expect(
      parseConnectReturn("?ig=onboard&connected=instagram&profileId=p1&accountId=acc_1&username=coffee.spb"),
    ).toEqual({ from: "onboard", ok: true, platform: "instagram", accountId: "acc_1", username: "coffee.spb" });
    expect(parseConnectReturn("?ig=calendar&error=access_denied&platform=instagram")).toEqual({
      from: "calendar",
      ok: false,
      platform: "instagram",
      error: "access_denied",
    });
    expect(
      parseConnectReturn("?ig=studio&connected=instagram&accountId=acc_2&username=baker.msk"),
    ).toEqual({ from: "studio", ok: true, platform: "instagram", accountId: "acc_2", username: "baker.msk" });
    expect(parseConnectReturn("?ig=onboard&connected=instagram&accountId=../x")).toMatchObject({ ok: false });
    expect(parseConnectReturn("?payment=success")).toBeNull();
  });
  it("cleans only the connect params from the address", () => {
    expect(stripConnectParams("?ig=onboard&connected=instagram&accountId=a&username=u&profileId=p&lang=en")).toBe("?lang=en");
    expect(stripConnectParams("?ig=onboard&error=x&platform=instagram")).toBe("");
    expect(
      stripConnectParams("?ig=profile&step=select_page&tempToken=tok&connect_token=c&userProfile=%7B%7D&lang=en"),
    ).toBe("?lang=en");
  });

  it("parses a headless Facebook page-selection return and does not treat it as a finished connect", () => {
    const profile = JSON.stringify({ id: "1", username: "cafe", displayName: "Кофейня" });
    const search = `?ig=profile&profileId=prof1&tempToken=tmp_1&userProfile=${encodeURIComponent(profile)}&platform=facebook&step=select_page&connect_token=ctok`;
    expect(parseConnectReturn(search)).toBeNull();
    expect(parseConnectSelect(search)).toEqual({
      from: "profile",
      platform: "facebook",
      step: "select_page",
      profileId: "prof1",
      tempToken: "tmp_1",
      connectToken: "ctok",
      userProfile: { id: "1", username: "cafe", displayName: "Кофейня" },
      scopes: null,
    });
  });

  it("parses a double-encoded userProfile and an Instagram account step", () => {
    const inner = JSON.stringify({ id: "2" });
    expect(parseConnectUserProfile(encodeURIComponent(inner))).toEqual({ id: "2" });
    const search = "?ig=studio&profileId=prof1&tempToken=tmp_2&platform=instagram&step=select_account";
    expect(parseConnectSelect(search)).toMatchObject({
      from: "studio",
      platform: "instagram",
      step: "select_account",
      profileId: "prof1",
      tempToken: "tmp_2",
      connectToken: "",
      userProfile: null,
    });
    expect(parseConnectSelect("?ig=profile&step=select_page")).toBeNull();
  });
  it("tells user profiles from the shared publishing profile", () => {
    expect(userProfileKey("u1")).toBe("reels-u1");
    expect(isUserProfile({ name: "reels-u1" })).toBe(true);
    expect(isUserProfile({ externalId: "reels-u1", name: "Иван" })).toBe(true);
    expect(isUserProfile({ name: "Default" })).toBe(false);
    expect(isUserProfile(null)).toBe(false);
  });
  it("summarizes demographics top entries", () => {
    const body = {
      demographics: {
        age: [
          { dimension: "18-24", value: 10 },
          { dimension: "25-34", value: 50 },
          { dimension: "35-44", value: 30 },
          { dimension: "45-54", value: 5 },
        ],
        gender: [{ dimension: "F", value: 70 }, { dimension: "M", value: 30 }],
        city: [{ dimension: "Moscow", value: 40 }],
      },
    };
    expect(summarizeDemographics(body)).toBe("возраст: 25-34, 35-44, 18-24; пол: F, M; город: Moscow");
    expect(summarizeDemographics({})).toBe("");
    expect(summarizeDemographics(null)).toBe("");
  });
  it("builds the inference input from name, captions and audience; works with name only", () => {
    const full = instagramContext({
      username: "coffee.spb",
      displayName: "Кофейня у Невы",
      followers: 1200,
      captions: ["Новый раф  с лавандой", "", "Завтраки до 12"],
      demographics: "возраст: 25-34",
    });
    expect(full.about).toBe("Кофейня у Невы · @coffee.spb");
    expect(full.context).toContain("Подписчиков: 1200");
    expect(full.context).toContain("1. Новый раф с лавандой");
    expect(full.context).toContain("2. Завтраки до 12");
    expect(full.context).toContain("Аудитория: возраст: 25-34");
    const bare = instagramContext({ username: "coffee.spb" });
    expect(bare.about).toBe("@coffee.spb");
    expect(bare.context).toBe("Instagram: @coffee.spb");
    expect(instagramContext({ username: "", captions: Array(30).fill("x") }).context.split("\n").length).toBe(22);
  });
});
