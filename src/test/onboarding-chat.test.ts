import { describe, expect, it } from "vitest";
import {
  ONB_START,
  firstPending,
  guessDirection,
  onbBrief,
  onbHistory,
  onbPath,
  onbProgress,
  onbReduce,
  onbVerdict,
  parseLinks,
  parseOnboardingState,
  prevStep,
  type OnbLinkReport,
  type OnbState,
} from "@/lib/onboarding-chat";
import { parseInstagramPage, parseTelegramPreview } from "@/lib/onboarding-chat.server";

function answerAll(): OnbState {
  let s = onbReduce(ONB_START, { type: "answer", step: "who", text: "Риелтор в Казани" });
  s = onbReduce(s, { type: "answer", step: "what", text: "Помогаю купить квартиру" });
  s = onbReduce(s, { type: "answer", step: "whom", text: "Семьи с детьми" });
  s = onbReduce(s, { type: "answer", step: "goal", text: "Заявки" });
  return s;
}

const readReport: OnbLinkReport = {
  results: [
    {
      url: "https://t.me/kazan_flats",
      kind: "telegram",
      handle: "kazan_flats",
      ok: true,
      title: "Квартиры Казани",
    },
  ],
  summary: {
    topic: "Квартиры в Казани",
    tone: "дружелюбно, на ты",
    audience: "семьи",
    points: [{ kind: "plus", text: "Понятно, кто автор" }],
  },
};

describe("onboarding chat flow", () => {
  it("asks one question per topic in order", () => {
    let s = ONB_START;
    expect(s.step).toBe("who");
    s = onbReduce(s, { type: "answer", step: "who", text: "Риелтор" });
    expect(s.step).toBe("what");
    s = answerAll();
    expect(s.step).toBe("links");
  });

  it("with readable links skips tone and goes to direction", () => {
    const s = onbReduce(answerAll(), {
      type: "links",
      links: parseLinks("t.me/kazan_flats"),
      report: readReport,
    });
    expect(s.step).toBe("direction");
    expect(onbPath(s)).not.toContain("tone");
    expect(onbPath(s)).not.toContain("topics");
  });

  it("unreadable links branch to a couple of questions instead of a fake review", () => {
    const failed: OnbLinkReport = {
      results: [
        {
          url: "https://www.instagram.com/me/",
          kind: "instagram",
          handle: "me",
          ok: false,
          reason: "blocked",
        },
      ],
      summary: null,
    };
    let s = onbReduce(answerAll(), {
      type: "links",
      links: parseLinks("instagram.com/me"),
      report: failed,
    });
    expect(s.step).toBe("topics");
    s = onbReduce(s, { type: "answer", step: "topics", text: "Про ипотеку" });
    expect(s.step).toBe("tone");
    s = onbReduce(s, { type: "tone", tone: "vy" });
    expect(s.step).toBe("direction");
  });

  it("skipping most core questions asks one combined question", () => {
    let s = onbReduce(ONB_START, { type: "skip", step: "who" });
    s = onbReduce(s, { type: "skip", step: "what" });
    s = onbReduce(s, { type: "answer", step: "whom", text: "Мамы" });
    s = onbReduce(s, { type: "skip", step: "goal" });
    s = onbReduce(s, { type: "skip", step: "links" });
    expect(s.step).toBe("combined");
    s = onbReduce(s, { type: "skip", step: "combined" });
    expect(s.step).toBe("tone");
  });

  it("confirms or changes the detected direction", () => {
    let s = onbReduce(answerAll(), { type: "links", links: [], report: readReport });
    s = onbReduce(s, {
      type: "detected",
      direction: { niche: "realty", subtype: "realtor", source: "ai" },
    });
    expect(s.step).toBe("direction");
    const confirmed = onbReduce(s, { type: "confirm" });
    expect(confirmed.step).toBe("refine");
    const changing = onbReduce(s, { type: "change" });
    expect(changing.step).toBe("direction_pick");
    const picked = onbReduce(changing, { type: "pick", niche: "blog", subtype: "tarot" });
    expect(picked.direction).toMatchObject({
      niche: "blog",
      subtype: "tarot",
      source: "user",
      confirmed: true,
    });
    expect(picked.step).toBe("refine");
  });

  it("«Уточнить» updates the profile, allows another round and «Всё верно» moves on", () => {
    let s = onbReduce(answerAll(), { type: "links", links: [], report: readReport });
    s = onbReduce(s, {
      type: "detected",
      direction: { niche: "realty", subtype: "realtor", source: "ai" },
    });
    s = onbReduce(s, { type: "confirm" });
    expect(onbVerdict(s)).toMatchObject({ who: "Риелтор в Казани", goal: "Заявки" });
    s = onbReduce(s, {
      type: "refined",
      text: "Я скорее ипотечный брокер, хочу подписки",
      answers: { who: "Ипотечный брокер в Казани", goal: "Подписки" },
      direction: { niche: "realty", subtype: "broker" },
    });
    expect(s.step).toBe("refine");
    expect(s.refineDone).toBe(false);
    expect(s.answers.goal).toBe("Подписки");
    expect(s.direction).toMatchObject({
      niche: "realty",
      subtype: "broker",
      confirmed: true,
      source: "user",
    });
    expect(s.refinements).toHaveLength(1);
    s = onbReduce(s, {
      type: "refined",
      text: "ещё: работаю с новостройками",
      answers: {},
      direction: null,
    });
    expect(s.refinements).toHaveLength(2);
    expect(s.direction?.subtype).toBe("broker");
    s = onbReduce(s, { type: "refine_ok" });
    expect(s.step).toBe("results");
    // Из «Профиля» шаг открывается снова.
    s = onbReduce(s, { type: "complete", at: "2026-11-25T00:00:00Z" });
    s = onbReduce(s, { type: "reopen_refine" });
    expect(s.step).toBe("refine");
    expect(parseOnboardingState(JSON.parse(JSON.stringify(s))).refinements).toHaveLength(2);
  });

  it("drops unknown subtypes for directions without custom ones", () => {
    const s = onbReduce(
      { ...ONB_START, step: "direction_pick" },
      { type: "pick", niche: "realty", subtype: "крипта" },
    );
    expect(s.direction?.subtype).toBe("");
  });

  it("editing an earlier answer rewinds and resets the detection", () => {
    let s = onbReduce(answerAll(), { type: "links", links: [], report: readReport });
    s = onbReduce(s, {
      type: "detected",
      direction: { niche: "realty", subtype: "realtor", source: "ai" },
    });
    s = onbReduce(s, { type: "goto", step: "what" });
    expect(s.step).toBe("what");
    expect(onbHistory(s)).toEqual(["who"]);
    s = onbReduce(s, { type: "answer", step: "what", text: "Сетевой бизнес" });
    expect(s.direction).toBeNull();
    expect(s.step).toBe("direction");
  });

  it("back goes to the previous step and progress grows", () => {
    const s = answerAll();
    expect(prevStep(s)).toBe("goal");
    expect(prevStep(ONB_START)).toBeNull();
    expect(onbProgress(s)).toBeGreaterThan(onbProgress(ONB_START));
  });

  it("resumes from saved jsonb and never jumps ahead of unanswered steps", () => {
    const saved = JSON.parse(JSON.stringify({ ...answerAll(), step: "results" }));
    const s = parseOnboardingState(saved);
    expect(s.step).toBe("links");
    expect(s.answers.who).toBe("Риелтор в Казани");
    expect(parseOnboardingState(null).step).toBe("who");
    expect(parseOnboardingState({ step: "hack", answers: { who: 5 } }).answers.who).toBeUndefined();
    expect(firstPending(ONB_START)).toBe("who");
  });

  it("brief keeps only what the user told", () => {
    const s = onbReduce(answerAll(), { type: "links", links: [], report: readReport });
    const b = onbBrief(s);
    expect(b.product).toBe("Помогаю купить квартиру");
    expect(b.audience).toBe("Семьи с детьми");
    expect(b.notes[0]).toContain("Заявки");
    expect(b.notes.length).toBeLessThanOrEqual(5);
    expect(onbBrief(ONB_START).product).toBe("");
  });
});

describe("links", () => {
  it("parses telegram, instagram and sites, max three, no private invites or IPs", () => {
    const links = parseLinks(
      "мой канал https://t.me/kazan_flats, инста instagram.com/anna.realty/ и сайт example.ru t.me/+AbCdEf 127.0.0.1 http://localhost",
    );
    expect(links.map((l) => l.kind)).toEqual(["telegram", "instagram", "site"]);
    expect(links[0]!.url).toBe("https://t.me/kazan_flats");
    expect(links[1]!.url).toBe("https://www.instagram.com/anna.realty/");
    expect(parseLinks("t.me/s/kazan_flats")[0]!.handle).toBe("kazan_flats");
    expect(parseLinks("instagram.com/p/abc")).toEqual([]);
  });

  it("reads the public telegram preview", () => {
    const html = `<div class="tgme_channel_info_header_title"><span>Квартиры Казани</span></div>
      <div class="tgme_channel_info_description">Подбор квартир</div>
      <div class="tgme_channel_info_counter"><span class="counter_value">1.2K</span> <span class="counter_type">subscribers</span></div>
      <div class="tgme_widget_message_text js-message_text">Новая подборка<br/>двушек</div>`;
    const tg = parseTelegramPreview(html)!;
    expect(tg.title).toBe("Квартиры Казани");
    expect(tg.subscribers).toBe("1.2K");
    expect(tg.posts[0]).toContain("двушек");
    expect(parseTelegramPreview("<html>no channel</html>")).toBeNull();
  });

  it("treats the instagram login wall as unreadable", () => {
    expect(parseInstagramPage(`<meta property="og:title" content="Instagram">`, "anna")).toBeNull();
    const ok = parseInstagramPage(
      `<meta property="og:title" content="Anna (@anna) • Instagram"><meta property="og:description" content="100 Followers">`,
      "anna",
    );
    expect(ok?.title).toContain("@anna");
  });
});

describe("direction keywords fallback", () => {
  it("maps answers to the three directions with subtypes", () => {
    expect(guessDirection("Я ипотечный брокер")).toEqual({ niche: "realty", subtype: "broker" });
    expect(guessDirection("риелтор, продаю квартиры")).toEqual({
      niche: "realty",
      subtype: "realtor",
    });
    expect(guessDirection("сетевой бизнес, Орифлейм")).toEqual({ niche: "mlm", subtype: "" });
    expect(guessDirection("Таролог, делаю расклады")).toEqual({ niche: "blog", subtype: "tarot" });
    expect(guessDirection("психолог")).toEqual({ niche: "blog", subtype: "psychologist" });
    expect(guessDirection("веду личный блог")).toEqual({ niche: "blog", subtype: "personal" });
    expect(guessDirection("")).toEqual({ niche: "blog", subtype: "" });
  });
});
