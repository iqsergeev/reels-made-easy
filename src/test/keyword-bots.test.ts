import { describe, expect, it } from "vitest";
import {
  addKeywords,
  botLink,
  buildFunnel,
  buildZernioAutomations,
  defaultKeywordBotDraft,
  effectiveKeywords,
  errorStep,
  followupsDue,
  parseKeywordInput,
  summaryFromStats,
  validateKeywordBotDraft,
  type KeywordBotDraft,
  type KeywordBotLog,
} from "@/lib/keyword-bots";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

const draft = (p: Partial<KeywordBotDraft> = {}): KeywordBotDraft => ({
  ...defaultKeywordBotDraft("ru", { platform: "instagram", id: "acc_1", username: "alex" }),
  keywords: ["ДОСТУП"],
  linkUrl: "https://example.com/guide",
  ...p,
});

const log = (p: Partial<KeywordBotLog> = {}): KeywordBotLog => ({
  id: "l1",
  commenterId: "u1",
  commenterUsername: "anna",
  commenterName: null,
  commentText: "доступ",
  source: "comment",
  status: "sent",
  audienceOutcome: null,
  clickedAt: null,
  createdAt: "2026-11-30T10:00:00.000Z",
  ...p,
});

describe("keyword bots: words", () => {
  it("splits by comma, semicolon and newline, uppercases and dedupes", () => {
    expect(parseKeywordInput("доступ, хочу;цена\n#гайд")).toEqual(["ДОСТУП", "ХОЧУ", "ЦЕНА", "ГАЙД"]);
    expect(addKeywords(["ДОСТУП"], "доступ, хочу")).toEqual(["ДОСТУП", "ХОЧУ"]);
  });
  it("merges workshop words unless the bot answers any message", () => {
    expect(effectiveKeywords({ matchAny: false, keywords: ["ДОСТУП"], useWorkshopWords: true }, ["гайд", "доступ"])).toEqual(["ДОСТУП", "ГАЙД"]);
    expect(effectiveKeywords({ matchAny: false, keywords: ["ДОСТУП"], useWorkshopWords: false }, ["гайд"])).toEqual(["ДОСТУП"]);
    expect(effectiveKeywords({ matchAny: true, keywords: ["ДОСТУП"], useWorkshopWords: true }, ["гайд"])).toEqual([]);
  });
});

describe("keyword bots: validation", () => {
  it("accepts a complete draft and points errors to the right step", () => {
    expect(validateKeywordBotDraft(draft())).toBeNull();
    expect(validateKeywordBotDraft(draft({ accountId: "" }))).toBe("account");
    expect(validateKeywordBotDraft(draft({ keywords: [] }))).toBe("keywords");
    expect(validateKeywordBotDraft(draft({ trigger: "dm", matchAny: true }))).toBe("dm_any");
    expect(validateKeywordBotDraft(draft({ linkUrl: "example" }))).toBe("link_url");
    expect(validateKeywordBotDraft(draft({ postsScope: "selected" }))).toBe("posts");
    expect(validateKeywordBotDraft(draft({ platform: "facebook", checkFollow: true }))).toBe("follow_platform");
    expect(errorStep("keywords")).toBe(1);
    expect(errorStep("link_url")).toBe(2);
    expect(errorStep("extra_text")).toBe(3);
  });
});

describe("keyword bots: Zernio payload", () => {
  it("builds one account-wide comment-to-DM automation with a link button", () => {
    const [body, ...rest] = buildZernioAutomations({ ...draft(), id: "b1" }, { profileId: "p1", keywords: ["ДОСТУП"] });
    expect(rest).toHaveLength(0);
    expect(body).toMatchObject({
      profileId: "p1",
      accountId: "acc_1",
      trigger: "comment",
      keywords: ["ДОСТУП"],
      matchMode: "exact",
      buttons: [{ type: "url", url: "https://example.com/guide" }],
      linkTracking: true,
      alsoMatchInDms: false,
      commentReply: "Отправил в директ!",
      isActive: true,
    });
    expect(body).not.toHaveProperty("platformPostId");
    expect(body).not.toHaveProperty("audience");
  });
  it("one automation per selected post, DM trigger and follow gate", () => {
    const bodies = buildZernioAutomations(
      { ...draft({ postsScope: "selected", postIds: ["m1", "m2"], trigger: "dm", checkFollow: true, exactMatch: false }), id: "b1" },
      { profileId: "p1", keywords: ["ДОСТУП"] },
    );
    expect(bodies.map((b) => b["platformPostId"])).toEqual(["m1", "m2"]);
    expect(bodies[0]).toMatchObject({
      alsoMatchInDms: true,
      matchMode: "word",
      audience: { followerStatus: "follower", whenUnknown: "verify" },
      followGate: { buttonLabel: "Я подписался" },
    });
  });
});

describe("keyword bots: stats", () => {
  it("summary: contacts, conversion by tracked sends, runs", () => {
    expect(summaryFromStats([{ triggered: 10, uniqueContacts: 8, dmsSent: 8, trackedSends: 8, uniqueClicks: 2 }])).toEqual({
      runs: 10,
      contacts: 8,
      conversion: 25,
    });
    expect(summaryFromStats([])).toEqual({ runs: 0, contacts: 0, conversion: 0 });
  });
  it("funnel started - got link - opened and a daily chart for the period", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    const logs = [
      log({ id: "a", commenterId: "u1", clickedAt: "2026-11-30T10:05:00.000Z" }),
      log({ id: "b", commenterId: "u2", status: "gated" }),
      log({ id: "c", commenterId: "u3", createdAt: "2026-11-28T10:00:00.000Z" }),
      log({ id: "d", commenterId: "u4", createdAt: "2026-10-01T10:00:00.000Z" }),
    ];
    const week = buildFunnel(logs, 7, now);
    expect([week.started, week.gotLink, week.opened]).toEqual([3, 2, 1]);
    expect(week.chart).toHaveLength(7);
    expect(week.chart.at(-1)).toEqual({ day: "2026-11-30", clients: 2 });
    expect(buildFunnel(logs, 0, now).started).toBe(4);
  });
});

describe("keyword bots: follow-ups", () => {
  const now = new Date("2026-11-30T10:30:00.000Z");
  it("reminder after 10 minutes only for unopened links, consent from DM or follow tap", () => {
    const due = followupsDue(
      { reminderEnabled: true, extraEnabled: false, extraDelayMinutes: 60 },
      [
        log({ id: "a", source: "dm" }),
        log({ id: "b", audienceOutcome: "gate_passed" }),
        log({ id: "c" }),
        log({ id: "d", clickedAt: "2026-11-30T10:01:00.000Z", source: "dm" }),
        log({ id: "e", createdAt: "2026-11-30T10:25:00.000Z", source: "dm" }),
      ],
      new Set(["b:reminder"]),
      now,
    );
    expect(due.map((d) => [d.logId, d.consent])).toEqual([
      ["a", true],
      ["c", false],
    ]);
  });
  it("extra message after its own delay", () => {
    const due = followupsDue({ reminderEnabled: false, extraEnabled: true, extraDelayMinutes: 30 }, [log({ source: "dm" })], new Set(), now);
    expect(due).toEqual([{ logId: "l1", kind: "extra", commenterId: "u1", consent: true }]);
    expect(followupsDue({ reminderEnabled: false, extraEnabled: true, extraDelayMinutes: 60 }, [log()], new Set(), now)).toEqual([]);
  });
});

describe("keyword bots: copy", () => {
  it("bot link opens the account DMs", () => {
    expect(botLink("instagram", "@alex.sergeev_live")).toBe("https://ig.me/m/alex.sergeev_live");
    expect(botLink("instagram", "")).toBeNull();
  });
  it("UI copy: short dash only, no forbidden words, no third-party names except Zernio", () => {
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (typeof v === "function") strings.push(String((v as (...a: unknown[]) => unknown)("СЛОВО", 1)));
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(ru.keywordBots);
    walk(en.keywordBots);
    const all = strings.join("\n");
    expect(all).not.toMatch(/[—–]/);
    expect(all).not.toMatch(/парти[яюи]|ChatPlace|ManyChat|OpenAI|Meta API|API Meta/i);
    expect(ru.keywordBots.titleComment("ДОСТУП")).toBe("ДОСТУП в Комментарий");
    expect(ru.keywordBots.statusOn).toBe("Включена");
  });
});
