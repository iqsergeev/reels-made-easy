import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DEEP_TOPICS,
  EXPRESS_FREE_LIMIT,
  EXPRESS_MARK,
  FULL_UNPACK_NEEDS_PLAN_EN,
  FULL_UNPACK_NEEDS_PLAN_RU,
  EXPRESS_TOPICS,
  QUICK_TOPICS,
  UNCLEAR,
  applyVerdicts,
  authorToUnpackProfile,
  checkScenario,
  emptyProfile,
  firstToShoot,
  looksVague,
  mergeEdited,
  nextDeepBatch,
  firstQuickQuestion,
  nextTopic,
  nicheFromAuthor,
  isExpressMode,
  parseTopics,
  scenarioNoNicheNote,
  topicById,
  topicQuestion,
  shouldSeedInterviewQuestion,
  parseAuthorProfile,
  parseExpressKit,
  kitComplete,
  kitCaption,
  parseScenario,
  scrubCopy,
  stageProgress,
  verifyProfile,
  type AuthorProfile,
} from "@/lib/author-unpack";
import { unpackPromptBlock } from "@/lib/unpack";
import { planLimitReason } from "@/lib/plan-limit";

const answers = [
  "Я фитнес-тренер, 7 лет в этом, пришёл после травмы колена.",
  "Продаю онлайн-ведение на месяц за 15000 рублей.",
  "Мамы 30-40 лет после декрета, когда в зеркале не узнают себя.",
];

function profile(): AuthorProfile {
  return {
    ...emptyProfile(),
    about: { text: "Фитнес-тренер, 7 лет в профессии", src: [1] },
    offer: { text: "Онлайн-ведение на месяц за 15000 рублей", src: [2] },
    client: { text: "Мамы 30-40 лет после декрета", src: [3] },
    pains: [
      { text: "в зеркале себя не узнаю", src: [3] },
      { text: "нет времени на зал", src: [] },
    ],
    results: [{ text: "Клиентка скинула 12 кг", src: [3] }],
    stories: [{ title: "Травма колена", failure: "", sharp: "", ending: "", src: [1] }],
  };
}

describe("author unpack: interview", () => {
  it("goes through quick topics in order and tracks coverage", () => {
    expect(QUICK_TOPICS).toHaveLength(7);
    expect(nextTopic("quick", {}, [])?.id).toBe("goal");
    expect(nextTopic("quick", { goal: { status: "done", followups: 0 } }, [])?.id).toBe("pain");
    expect(
      nextTopic(
        "quick",
        { goal: { status: "done", followups: 0 }, pain: { status: "done", followups: 0 } },
        [],
      )?.id,
    ).toBe("offer");
    const all = Object.fromEntries(
      QUICK_TOPICS.map((t) => [t.id, { status: "done", followups: 0 }]),
    );
    expect(nextTopic("quick", all, [])).toBeNull();
    expect(stageProgress("quick", all, [])).toEqual({ done: 7, total: 7 });
  });
  it("deep unpacking comes in batches of 5 until topics run out", () => {
    const b1 = nextDeepBatch({});
    expect(b1).toHaveLength(5);
    const done = Object.fromEntries(
      DEEP_TOPICS.slice(0, 12).map((t) => [t.id, { status: "done", followups: 0 }]),
    );
    expect(nextDeepBatch(done)).toHaveLength(DEEP_TOPICS.length - 12);
    expect(nextTopic("deep", {}, b1)?.id).toBe(b1[0]);
  });
  it("short general answers look vague, concrete ones do not", () => {
    expect(looksVague("по-разному")).toBe(true);
    expect(
      looksVague(
        "Однажды клиентка написала мне в 2 ночи: «я снова сорвалась», и мы созвонились утром.",
      ),
    ).toBe(false);
  });
  it("questions are plain, informal and without long dashes", () => {
    for (const t of [...QUICK_TOPICS, ...DEEP_TOPICS]) {
      expect(t.q).not.toMatch(/—|\bвы\b|\bВы\b/);
    }
  });
  it("exposes a static first question and seeds only an empty interview", () => {
    expect(firstQuickQuestion("ru")).toBe(QUICK_TOPICS[0]!.q);
    expect(firstQuickQuestion("en")).toBe(QUICK_TOPICS[0]!.qEn);
    expect(firstQuickQuestion("ru")).not.toMatch(/—/);
    expect(shouldSeedInterviewQuestion("interview", null, 0)).toBe(true);
    expect(
      shouldSeedInterviewQuestion("interview", { topic: "who", text: "q", followup: false }, 0),
    ).toBe(false);
    expect(shouldSeedInterviewQuestion("interview", null, 2)).toBe(false);
    expect(shouldSeedInterviewQuestion("review", null, 0)).toBe(false);
  });
});

describe("author unpack: express mode (1.273)", () => {
  it("express has 6 short questions, in order, shared topics with the quick one", () => {
    expect(EXPRESS_TOPICS.map((t) => t.id)).toEqual(["goal", "pain", "offer", "who", "client", "now_after"]);
    const b = [EXPRESS_MARK];
    expect(isExpressMode("quick", b)).toBe(true);
    expect(isExpressMode("deep", b)).toBe(false);
    expect(isExpressMode("quick", [])).toBe(false);
    expect(nextTopic("quick", {}, b)?.id).toBe("goal");
    expect(nextTopic("quick", { goal: { status: "done", followups: 0 } }, b)?.id).toBe("pain");
    const all = Object.fromEntries(EXPRESS_TOPICS.map((t) => [t.id, { status: "done", followups: 0 }]));
    expect(nextTopic("quick", all, b)).toBeNull();
    expect(stageProgress("quick", all, b)).toEqual({ done: 6, total: 6 });
    for (const t of EXPRESS_TOPICS) expect(t.q).not.toMatch(/—|\bвы\b|\bВы\b/);
  });
  it("free plan: express stops after 5 questions, the 6th (now_after) is for subscribers", () => {
    const b = [EXPRESS_MARK];
    const five = Object.fromEntries(
      EXPRESS_TOPICS.slice(0, EXPRESS_FREE_LIMIT).map((t) => [t.id, { status: "done", followups: 0 }]),
    );
    expect(EXPRESS_FREE_LIMIT).toBe(5);
    expect(nextTopic("quick", five, b, EXPRESS_FREE_LIMIT)).toBeNull();
    expect(nextTopic("quick", five, b)?.id).toBe("now_after");
    expect(stageProgress("quick", five, b, EXPRESS_FREE_LIMIT)).toEqual({ done: 5, total: 5 });
    expect(stageProgress("quick", five, b)).toEqual({ done: 5, total: 6 });
    expect(FULL_UNPACK_NEEDS_PLAN_RU).not.toMatch(/—/);
    expect(planLimitReason(FULL_UNPACK_NEEDS_PLAN_RU)).toBe("plan");
    expect(planLimitReason(FULL_UNPACK_NEEDS_PLAN_EN)).toBe("plan");
  });
  it("answers given in express are not asked again in the full interview", () => {
    const done = Object.fromEntries(EXPRESS_TOPICS.map((t) => [t.id, { status: "done", followups: 0 }]));
    const parsed = parseTopics(done);
    expect(parsed.goal?.status).toBe("done");
    expect(nextTopic("quick", parsed, [])?.id).toBe("story");
    expect(stageProgress("quick", parsed, [])).toEqual({ done: 6, total: 7 });
  });
  it("question text is the short express wording only in express mode", () => {
    const who = topicById("who")!;
    expect(topicQuestion(topicById("goal")!, "ru", true)).toBe(EXPRESS_TOPICS[0]!.q);
    expect(topicQuestion(who, "ru", true)).toBe(EXPRESS_TOPICS.find((t) => t.id === "who")!.q);
    expect(topicQuestion(who, "ru", false)).toBe(who.q);
    expect(topicById("goal")).toBeTruthy();
  });
  it("draft flag survives parsing and editing of the profile", () => {
    const p = { ...profile(), draft: true };
    expect(parseAuthorProfile(p)?.draft).toBe(true);
    expect(parseAuthorProfile(profile())?.draft).toBeUndefined();
    expect(mergeEdited(p, { ...p })?.draft).toBe(true);
    expect(mergeEdited(profile(), { ...profile(), draft: true }).draft).toBeUndefined();
  });
  it("no-niche note is the same text as for story reels without unpacking", () => {
    expect(scenarioNoNicheNote("ru")).toContain("без привязки к нише");
    expect(scenarioNoNicheNote("ru")).not.toMatch(/—/);
  });
});

describe("author unpack: profile only from answers", () => {
  it("drops items without a source and marks numbers that are not in the answers", () => {
    const p = profile();
    p.results = [{ text: "Клиентка скинула 12 кг", src: [3] }];
    const v = verifyProfile(p, answers);
    expect(v.pains.map((x) => x.text)).toEqual(["в зеркале себя не узнаю"]);
    expect(v.results[0]!.text).toContain(UNCLEAR);
    expect(v.offer.text).not.toContain(UNCLEAR);
    expect(v.stories[0]!.sharp).toBe(UNCLEAR);
    expect(v.stories[0]!.ending).toBe(UNCLEAR);
  });
  it("ignores sources that point past the answers", () => {
    const p = profile();
    p.about = { text: "Автор книги", src: [9] };
    expect(verifyProfile(p, answers).about.text).toBe("");
  });
  it("second check removes unsupported and marks partial", () => {
    const p = verifyProfile(profile(), answers);
    const r = applyVerdicts(p, { offer: "partial", "pains.0": "no" });
    expect(r.offer.text).toContain(UNCLEAR);
    expect(r.pains).toHaveLength(0);
  });
  it("user edits are kept with source 0 and survive verification", () => {
    const prev = verifyProfile(profile(), answers);
    const edited = { ...prev, pains: [...prev.pains, { text: "стесняюсь идти в зал", src: [] }] };
    const merged = mergeEdited(prev, edited);
    expect(merged.pains[1]).toEqual({ text: "стесняюсь идти в зал", src: [0] });
    expect(merged.pains[0]!.src).toEqual([3]);
    expect(verifyProfile(merged, answers).pains).toHaveLength(2);
  });
  it("parses stored profile and rejects empty", () => {
    expect(parseAuthorProfile({})).toBeNull();
    expect(parseAuthorProfile(profile())?.offer.text).toContain("Онлайн");
  });
  it("feeds prompts and fills the niche", () => {
    const p = verifyProfile(profile(), answers);
    const u = authorToUnpackProfile(p);
    expect(u.pains).toContain("в зеркале себя не узнаю");
    const block = unpackPromptBlock(u);
    expect(block).toContain("Истории автора");
    const n = nicheFromAuthor(p);
    expect(n.product).toContain("Онлайн-ведение");
    expect(n.audience).toContain("Мамы");
    expect(n.notes[0]).toMatch(/^Боли аудитории: /);
  });
});

const goodRaw = {
  title: "Три раза бросал зал",
  pain: "нет сил начать",
  openQuestion: "Какая привычка мешает начать?",
  hooks: [
    {
      phrase: "Я три раза бросал зал.",
      screen: "3 раза бросил",
      action: "Показывает три пальца",
      kind: "trouble",
    },
    {
      phrase: "Стою в раздевалке и плачу.",
      screen: "Раздевалка",
      action: "Шаг к камере",
      kind: "action",
    },
    { phrase: "Почему ты бросаешь спорт?", screen: "Почему?", action: "Кивок", kind: "question" },
  ],
  segments: [
    {
      from: 0,
      to: 3,
      part: "hook",
      text: "Я стою в раздевалке и понимаю, что опять бросаю.",
      screen: "Опять бросаю",
      cut: "крупно",
    },
    {
      from: 3,
      to: 8,
      part: "promise",
      text: "Есть одна привычка, из-за которой все бросают. Скажу в конце.",
      screen: "1 привычка",
      cut: "",
    },
    {
      from: 8,
      to: 15,
      part: "setup",
      text: "А началось всё с того, что я хотел похудеть к лету.",
      screen: "",
      cut: "смена плана",
    },
    {
      from: 15,
      to: 24,
      part: "attempts",
      text: "Я пробовал марафоны, ошибся с нагрузкой и три раза начинал заново.",
      screen: "3 попытки",
      cut: "",
    },
    {
      from: 24,
      to: 32,
      part: "payoff",
      text: "Привычка - начинать с часа. Начни с десяти минут.",
      screen: "10 минут",
      cut: "крупно",
    },
    {
      from: 32,
      to: 36,
      part: "cta",
      text: "Напиши в комментариях СТАРТ.",
      screen: "СТАРТ",
      cut: "",
    },
  ],
  ctaWord: "старт",
  caption: "Почему ты бросаешь спорт\nи что с этим делать",
};

describe("author unpack: scenarios checked by code", () => {
  it("passes required laws for a story", () => {
    const s = parseScenario(goodRaw, "story")!;
    expect(s.checks.slice(0, 3)).toEqual(["ok", "ok", "ok"]);
    expect(s.checks[4]).toBe("ok");
    expect(s.ctaWord).toBe("СТАРТ");
    expect(firstToShoot([s])).toBe(0);
  });
  it("fails law 1 on a greeting and law 2 when the answer comes early", () => {
    const bad = {
      ...goodRaw,
      segments: [
        { ...goodRaw.segments[0], text: "Привет, сегодня расскажу про спорт." },
        { from: 3, to: 6, part: "payoff", text: "Ответ сразу.", screen: "", cut: "" },
        ...goodRaw.segments.slice(2, 4),
      ],
    };
    const checks = checkScenario(parseScenario(bad, "myth")!);
    expect(checks[0]).toBe("fail");
    expect(checks[1]).toBe("fail");
  });
  it("scrubs banned words and long dashes", () => {
    expect(scrubCopy("Уникальный метод — давайте разберёмся")).not.toMatch(/—|никальн|разбер/i);
  });
});

describe("author unpack: UI copy rules", () => {
  it("new UI files have no long dashes and no third-party names", () => {
    for (const f of ["src/components/cabinet/AuthorUnpack.tsx", "src/lib/author-unpack.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src).not.toContain("—");
      expect(src).not.toMatch(/Zernio|OpenAI|GPT|Lovable/);
    }
  });
});

describe("express kit (1.285)", () => {
  const good = {
    hooks: [{ title: "Хук раз", desc: "Описание" }, { title: "Хук два", desc: "" }, { title: "Хук три — тире", desc: "" }],
    stories: [
      {
        paragraphs: [
          "Я тренер, и каждый день вижу, как люди бросают занятия на второй неделе, потому что ждут быстрого чуда от зала.",
          "Дело не в зале, а в привычках.",
          "Покажу, как начать с малого и не бросить, даже если времени почти нет и сил тоже совсем нет...",
        ],
      },
      { paragraphs: ["слишком коротко"] },
    ],
    cta: ["Пиши мне слово СТАРТ в директ."],
  };

  it("оставляет только тексты, которые влезают на подложку, и чистит длинное тире", () => {
    const k = parseExpressKit(good);
    expect(k).not.toBeNull();
    expect(k!.stories).toHaveLength(1);
    expect(JSON.stringify(k)).not.toContain("—");
    expect(kitComplete(k)).toBe(true);
  });

  it("пустой или неполный набор не считается готовым", () => {
    expect(parseExpressKit(null)).toBeNull();
    expect(kitComplete(parseExpressKit({ hooks: good.hooks }))).toBe(false);
  });

  it("описание к ролику собирается из хука, описания и призыва", () => {
    const k = parseExpressKit(good)!;
    const c = kitCaption(k, 0);
    expect(c).toContain("Хук раз");
    expect(c).toContain("Описание");
    expect(c).toContain("СТАРТ");
  });

  it("профиль сохраняет набор при разборе", () => {
    const p = parseAuthorProfile({ ...emptyProfile(), about: { text: "Тренер", src: [1] }, draft: true, kit: good });
    expect(p?.kit?.hooks.length).toBe(3);
  });
});
