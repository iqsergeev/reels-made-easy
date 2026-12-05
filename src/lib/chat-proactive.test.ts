import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EMPTY_MEMORY,
  HINT_INTERVAL_MS,
  PROACTIVE_HINTS,
  dismissHint,
  followUpChips,
  hintCandidates,
  parseHintMemory,
  pickProactiveHint,
  starterQuestions,
  variantIndex,
  workshopStatus,
  type ProactiveFacts,
} from "./chat-proactive";
import { CHAT_SECTION_IDS } from "./cabinet-chat-links";

const ok: ProactiveFacts = {
  direction: true,
  backings: 3,
  reels: 2,
  awaiting: 0,
  socials: 1,
  keywordBots: 1,
};
const T0 = Date.UTC(2026, 11, 5, 9);

describe("проактивные подсказки чата: выбор по состоянию", () => {
  it("всё настроено - подсказок нет", () => {
    expect(hintCandidates(ok)).toEqual([]);
    expect(pickProactiveHint(ok, EMPTY_MEMORY, T0).hint).toBeNull();
  });

  it("нет направления / подложек / соцсетей / готовые ролики ждут", () => {
    expect(hintCandidates({ ...ok, direction: false })[0]).toBe("direction");
    expect(hintCandidates({ ...ok, backings: 0 })[0]).toBe("backings");
    expect(hintCandidates({ ...ok, reels: 0 })[0]).toBe("build");
    expect(hintCandidates({ ...ok, awaiting: 2 })[0]).toBe("approve");
    expect(hintCandidates({ ...ok, socials: 0 })[0]).toBe("socials");
    expect(hintCandidates({ ...ok, keywordBots: 0 })[0]).toBe("keywords");
  });

  it("порядок важности: направление, подложки, подтверждение, соцсети", () => {
    const all: ProactiveFacts = {
      direction: false,
      backings: 0,
      reels: 0,
      awaiting: 0,
      socials: 0,
      keywordBots: 0,
    };
    expect(hintCandidates(all)).toEqual(["direction", "backings", "socials"]);
    expect(hintCandidates({ ...all, direction: true, backings: 2, reels: 3, awaiting: 3 })).toEqual(
      ["approve", "socials"],
    );
  });

  it("кодовые слова не предлагаем без соцсетей и без роликов", () => {
    expect(hintCandidates({ ...ok, socials: 0, keywordBots: 0 })).not.toContain("keywords");
    expect(hintCandidates({ ...ok, reels: 0, keywordBots: 0 })).not.toContain("keywords");
  });
});

describe("проактивные подсказки чата: частота и память", () => {
  it("первый показ запоминается, та же подсказка остаётся при перезаходе", () => {
    const first = pickProactiveHint({ ...ok, socials: 0 }, EMPTY_MEMORY, T0);
    expect(first.hint?.id).toBe("socials");
    expect(first.memory.current?.id).toBe("socials");
    const again = pickProactiveHint({ ...ok, socials: 0 }, first.memory, T0 + 60_000);
    expect(again.hint?.id).toBe("socials");
    expect(again.memory.lastShownAt).toBe(T0);
  });

  it("скрытая подсказка не возвращается, следующая - не раньше чем через сутки", () => {
    const facts = { ...ok, direction: false, socials: 0 };
    const first = pickProactiveHint(facts, EMPTY_MEMORY, T0);
    expect(first.hint?.id).toBe("direction");
    const mem = dismissHint(first.memory, "direction");
    expect(pickProactiveHint(facts, mem, T0 + 1000).hint).toBeNull();
    const nextDay = pickProactiveHint(facts, mem, T0 + HINT_INTERVAL_MS + 1);
    expect(nextDay.hint?.id).toBe("socials");
    // Через месяц скрытая всё равно не возвращается.
    const later = pickProactiveHint(
      facts,
      dismissHint(nextDay.memory, "socials"),
      T0 + 30 * HINT_INTERVAL_MS,
    );
    expect(later.hint).toBeNull();
  });

  it("выполнил подсказку - сразу следующая (смена состояния), выполненная не повторяется", () => {
    const first = pickProactiveHint({ ...ok, backings: 0, reels: 0, socials: 0 }, EMPTY_MEMORY, T0);
    expect(first.hint?.id).toBe("backings");
    const after = pickProactiveHint({ ...ok, reels: 0, socials: 0 }, first.memory, T0 + 5 * 60_000);
    expect(after.memory.done).toContain("backings");
    expect(after.hint?.id).toBe("build");
    // Подложки снова пропали - подсказка про них уже выполнена и не повторяется.
    const back = pickProactiveHint(
      { ...ok, backings: 0, reels: 0, socials: 0 },
      dismissHint(after.memory, "build"),
      T0 + 2 * HINT_INTERVAL_MS,
    );
    expect(back.hint?.id).toBe("socials");
  });

  it("без смены состояния не больше одной новой подсказки в сутки", () => {
    const mem = { ...EMPTY_MEMORY, lastShownAt: T0, dismissed: ["keywords" as const] };
    expect(
      pickProactiveHint({ ...ok, awaiting: 1 }, mem, T0 + HINT_INTERVAL_MS - 1).hint,
    ).toBeNull();
    expect(pickProactiveHint({ ...ok, awaiting: 1 }, mem, T0 + HINT_INTERVAL_MS + 1).hint?.id).toBe(
      "approve",
    );
  });

  it("битая память из localStorage - пустая", () => {
    expect(parseHintMemory("{oops")).toEqual(EMPTY_MEMORY);
    expect(parseHintMemory(null)).toEqual(EMPTY_MEMORY);
    expect(
      parseHintMemory(
        JSON.stringify({ current: { id: "nope", at: 1 }, dismissed: ["socials", "x"], done: 5 }),
      ),
    ).toEqual({
      current: null,
      lastShownAt: 0,
      dismissed: ["socials"],
      done: [],
    });
  });
});

describe("проактивные подсказки чата: тексты и чипы", () => {
  const langs = ["ru", "en"] as const;
  const texts = Object.values(PROACTIVE_HINTS).flatMap((h) =>
    langs.flatMap((l) => [
      ...h.texts[l],
      ...h.chips[l].map((c) => c.label),
      ...h.chips[l].map((c) => (c.kind === "ask" ? c.question : "")),
    ]),
  );
  const extra = [
    ...langs.flatMap(
      (l) =>
        starterQuestions(
          { ...ok, direction: false, backings: 0, awaiting: 1, socials: 0 },
          l,
          T0,
          8,
        ) ?? [],
    ),
    ...langs.flatMap((l) => followUpChips(ok, [], l, T0).map((c) => c.label)),
  ];

  it("на «ты», короткое тире, «ниша», без чисел роликов и сторонних сервисов", () => {
    const all = [...texts, ...extra].join("\n");
    expect(all).not.toMatch(
      /[—–]|\bвы\b|\bвам\b|\bваш|\d+\s*ролик|zernio|openai|google|gpt|модел|grok|xai/i,
    );
  });

  it("у каждой подсказки несколько формулировок на обоих языках (ротация)", () => {
    for (const h of Object.values(PROACTIVE_HINTS)) {
      expect(h.texts.ru.length).toBeGreaterThanOrEqual(2);
      expect(h.texts.en.length).toBe(h.texts.ru.length);
      expect(h.chips.en.length).toBe(h.chips.ru.length);
      // Подсказка короткая: не больше двух предложений.
      for (const t of h.texts.ru) expect(t.length).toBeLessThan(190);
    }
  });

  it("каждый чип ведёт в существующий раздел или задаёт вопрос", () => {
    for (const h of Object.values(PROACTIVE_HINTS)) {
      for (const l of langs) {
        expect(h.chips[l].length).toBeGreaterThan(0);
        for (const c of h.chips[l]) {
          if (c.kind === "section") expect(CHAT_SECTION_IDS).toContain(c.section);
          else expect(c.question.length).toBeGreaterThan(3);
        }
      }
    }
  });

  it("скрытые разделы (тренды, нарезка) не предлагаем, пока они выключены", () => {
    const features = readFileSync("src/lib/features.ts", "utf8");
    const all = [...texts, ...extra].join(" ");
    if (/SHOW_TREND_AND_EXPERT_REELS = false/.test(features)) expect(all).not.toMatch(/тренд/i);
    if (/YOUTUBE_CUTS_ENABLED = false/.test(features)) expect(all).not.toMatch(/нарезк|youtube/i);
  });
});

describe("approve hint follows «Цех» 2.0", () => {
  it("points to Цех: «Подтвердить» sends reels to the library, not to publishing", () => {
    const hint = PROACTIVE_HINTS.approve;
    expect(hint.texts.ru[0]).toContain("ждут проверки");
    expect(hint.texts.ru[0]).toContain("«Библиотеку»");
    for (const t of hint.texts.ru) expect(t).not.toMatch(/вышли по расписанию/);
    expect(hint.chips.ru[0]).toMatchObject({ kind: "section", section: "studio" });
  });
});

describe("подсказки живее: контекст, ротация, язык", () => {
  it("новые подсказки: план пуст при готовых роликах и соцсетях, статистика после выхода", () => {
    expect(hintCandidates({ ...ok, planned: 0 })).toEqual(["plan"]);
    // Данных о плане нет - про план молчим.
    expect(hintCandidates(ok)).toEqual([]);
    expect(hintCandidates({ ...ok, planned: 2, published: 3 })).toEqual(["stats"]);
    expect(hintCandidates({ ...ok, planned: 0, awaiting: 1 })).toEqual(["approve"]);
  });

  it("формулировка видимой подсказки меняется по дням, внутри дня стабильна", () => {
    const facts = { ...ok, direction: false };
    const first = pickProactiveHint(facts, EMPTY_MEMORY, T0);
    const sameDay = pickProactiveHint(facts, first.memory, T0 + 3_600_000);
    expect(sameDay.hint?.text).toBe(first.hint?.text);
    const seen = new Set<string>();
    for (let d = 0; d < 3; d++) {
      seen.add(
        pickProactiveHint(facts, first.memory, T0 + d * HINT_INTERVAL_MS + 1000).hint?.text ?? "",
      );
    }
    expect(seen.size).toBe(3);
    expect(variantIndex("x", T0, T0, 1)).toBe(0);
  });

  it("английская локаль отдаёт английский текст", () => {
    const en = pickProactiveHint({ ...ok, socials: 0 }, EMPTY_MEMORY, T0, "en").hint;
    expect(en?.text).toMatch(/Connect/);
    expect(en?.chips[0]).toMatchObject({ kind: "section", label: "Connect socials" });
  });

  it("стартовые вопросы пустого чата идут от состояния и без данных - null", () => {
    expect(starterQuestions(null, "ru", T0)).toBeNull();
    const fresh = starterQuestions(
      { ...ok, direction: false, backings: 0, reels: 0, socials: 0, keywordBots: 0 },
      "ru",
      T0,
    )!;
    expect(fresh.length).toBe(4);
    expect(fresh[0]).toBe("Что такое ниша и зачем она?");
    expect(fresh).toContain("Какие видео подойдут для подложек?");
    expect(new Set(fresh).size).toBe(fresh.length);
    const busy = starterQuestions({ ...ok, awaiting: 2, planned: 1 }, "ru", T0)!;
    expect(busy).toContain("Как подтвердить готовые ролики?");
    // На следующий день общие вопросы идут в другом порядке.
    const a = starterQuestions(ok, "ru", T0)!;
    const b = starterQuestions(ok, "ru", T0 + HINT_INTERVAL_MS)!;
    expect(a).not.toEqual(b);
  });

  it("после ответа: 2-3 следующих шага, первый ведёт в раздел, заданные вопросы не повторяются", () => {
    const chips = followUpChips(ok, [], "ru", T0);
    expect(chips.length).toBeGreaterThanOrEqual(2);
    expect(chips.length).toBeLessThanOrEqual(3);
    expect(chips[0]).toMatchObject({ kind: "section", section: "studio" });
    expect(chips.slice(1).every((c) => c.kind === "ask")).toBe(true);
    const asked = chips.slice(1).map((c) => c.label);
    const again = followUpChips(ok, asked, "ru", T0);
    for (const c of again.slice(1)) expect(asked).not.toContain(c.label);
    // Вопрос, заданный иначе по регистру и знакам, тоже считается заданным.
    const loud = followUpChips(
      ok,
      asked.map((a) => a.toUpperCase() + "!!"),
      "ru",
      T0,
    );
    for (const c of loud.slice(1)) expect(asked).not.toContain(c.label);
    expect(followUpChips({ ...ok, awaiting: 2 }, [], "ru", T0)[0]).toMatchObject({
      section: "studio",
      label: "Проверить ролики в Цехе",
    });
    expect(followUpChips({ ...ok, direction: false }, [], "en", T0)[0]).toMatchObject({
      section: "direction",
    });
  });

  it("статус плашки «Цех»: сборка, проверка, готово, подложки", () => {
    expect(workshopStatus(null)).toEqual({ kind: "idle" });
    expect(workshopStatus(ok, 2)).toEqual({ kind: "building", n: 2 });
    expect(workshopStatus({ ...ok, awaiting: 3 })).toEqual({ kind: "awaiting", n: 3 });
    expect(workshopStatus(ok)).toEqual({ kind: "ready", n: 2 });
    expect(workshopStatus({ ...ok, reels: 0, backings: 0 })).toEqual({ kind: "noBackings" });
    expect(workshopStatus({ ...ok, reels: 0 })).toEqual({ kind: "noReels" });
  });
});
