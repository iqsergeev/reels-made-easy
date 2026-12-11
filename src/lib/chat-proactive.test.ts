import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EMPTY_MEMORY,
  HINT_INTERVAL_MS,
  PROACTIVE_HINTS,
  dismissHint,
  hintCandidates,
  parseHintMemory,
  pickProactiveHint,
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
  const texts = Object.values(PROACTIVE_HINTS).flatMap((h) => [
    h.text,
    ...h.chips.map((c) => c.label),
    ...h.chips.map((c) => (c.kind === "ask" ? c.question : "")),
  ]);

  it("на «ты», короткое тире, «ниша», без чисел роликов и сторонних сервисов", () => {
    const all = texts.join("\n");
    expect(all).not.toMatch(
      /[—–]|\bвы\b|\bвам\b|\bваш|\d+\s*ролик|zernio|openai|google|gpt|модел/i,
    );
  });

  it("каждый чип ведёт в существующий раздел или задаёт вопрос", () => {
    for (const h of Object.values(PROACTIVE_HINTS)) {
      expect(h.chips.length).toBeGreaterThan(0);
      for (const c of h.chips) {
        if (c.kind === "section") expect(CHAT_SECTION_IDS).toContain(c.section);
        else expect(c.question.length).toBeGreaterThan(3);
      }
    }
  });

  it("скрытые разделы (тренды, нарезка) не предлагаем, пока они выключены", () => {
    const features = readFileSync("src/lib/features.ts", "utf8");
    if (/SHOW_TREND_AND_EXPERT_REELS = false/.test(features))
      expect(texts.join(" ")).not.toMatch(/тренд/i);
    if (/YOUTUBE_CUTS_ENABLED = false/.test(features))
      expect(texts.join(" ")).not.toMatch(/нарезк|youtube/i);
  });
});

describe("approve hint follows «Цех» 2.0", () => {
  it("points to Цех: «Подтвердить» sends reels to the library, not to publishing", async () => {
    const { PROACTIVE_HINTS } = await import("./chat-proactive");
    const hint = PROACTIVE_HINTS.approve;
    expect(hint.text).toContain("ждут проверки");
    expect(hint.text).toContain("«Мой контент»");
    expect(hint.text).not.toMatch(/вышли по расписанию/);
    expect(hint.chips[0]).toMatchObject({ kind: "section", section: "studio" });
  });
});
