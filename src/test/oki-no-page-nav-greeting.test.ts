import { describe, expect, it } from "vitest";
import { fallbackGreeting, greetingPrompt, type GreetingContext, type GreetingFacts } from "@/lib/chat-greeting";
import { FALLBACK_TASK, nextStep, type AccountFacts } from "@/lib/next-step";

const NAV = /cabinet:|[Оо]ткрой|[Зз]агляни|[Зз]айди|Контент-завод|Медиаплан|Мой контент|Модул|Статистик|Workshop|Media plan|My content|—|Цех|тариф|Производств/;

const facts = (o: Partial<GreetingFacts>): GreetingFacts => ({ unpack: false, unpackStarted: false, backings: 0, reels: 0, toApprove: 0, socials: 0, planned: 0, published: 0, keywordBots: 0, ...o } as GreetingFacts);
const STATES: Partial<GreetingFacts>[] = [{}, { backings: 2 }, { backings: 2, reels: 2, toApprove: 2 }, { backings: 2, reels: 2 }, { backings: 2, reels: 2, socials: 1 }, { backings: 2, reels: 2, socials: 1, planned: 3 }, { backings: 2, reels: 2, socials: 1, planned: 3, keywordBots: 1, published: 4 }];

describe("приветствия и следующие шаги не уводят из чата", () => {
  it("запасные приветствия и «спасибо»-ответы без переходов", () => {
    for (const lang of ["ru", "en"] as const) for (const kind of ["greeting", "ack"] as const) for (const st of STATES) for (const nextPost of [null, "завтра в 10:00"]) for (let i = 0; i < 12; i++) {
      const ctx = { lang, kind, question: "Привет", name: null, dayPart: "day", moscowTime: "12:00", previous: [], nextPost, allowDayPart: i % 2 === 0, facts: facts(st) } as unknown as GreetingContext;
      const t = fallbackGreeting(ctx, () => i / 12);
      expect(t, t).not.toMatch(NAV);
    }
  });
  it("промпт приветствия запрещает уводить на другие страницы", () => {
    const ctx = { lang: "ru", kind: "greeting", question: "Тут?", name: null, dayPart: "day", moscowTime: "12:00", previous: [], nextPost: null, facts: facts({}) } as unknown as GreetingContext;
    const { instructions, input } = greetingPrompt(ctx, "спокойно");
    expect(instructions).toMatch(/НИКОГДА не отправляй на другие страницы/);
    expect(input).not.toMatch(/cabinet:/);
  });
  it("«Следующее задание» без переходов", () => {
    expect(FALLBACK_TASK).not.toMatch(NAV);
    const base = { direction: true, backings: 0, reels: 0, socials: 0, planned: 0, published: 0, autopilot: false, autopilotUnlocked: false } as unknown as AccountFacts;
    const variants = [{ direction: false }, {}, { backings: 2 }, { backings: 2, reels: 2 }, { backings: 2, reels: 2, socials: 1 }, { backings: 2, reels: 2, socials: 1, published: 1 }, { backings: 2, reels: 2, socials: 1, planned: 5, published: 3 }];
    for (const v of variants) {
      const s = nextStep({ ...base, ...v } as AccountFacts);
      expect(s.text, s.id).not.toMatch(NAV);
    }
  });
});
