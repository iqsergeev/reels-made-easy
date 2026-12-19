import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ru } from "./cabinet-i18n/ru";
import {
  PASSIVE_PHRASES,
  nextStep,
  stripPassiveTail,
  withNextTask,
  type AccountFacts,
} from "./next-step";

const base: AccountFacts = {
  direction: true,
  free: false,
  backings: 2,
  reels: 3,
  socials: 1,
  autopilot: true,
  autopilotUnlocked: true,
  planned: 2,
  published: 1,
};

describe("следующее задание по состоянию аккаунта", () => {
  it("идёт по порядку: направление, подложки, ролик, соцсети, график, автопилот, неделя, охваты", () => {
    expect(nextStep({ ...base, direction: false }).id).toBe("direction");
    expect(nextStep({ ...base, direction: false }).text).toMatch(/\(cabinet:unpack\)/);
    expect(nextStep({ ...base, backings: 0 }).id).toBe("backings");
    expect(nextStep({ ...base, reels: 0 }).id).toBe("first_reel");
    expect(nextStep({ ...base, socials: 0 }).id).toBe("socials");
    expect(nextStep({ ...base, planned: 0, published: 0 }).id).toBe("schedule");
    expect(nextStep({ ...base, autopilot: false }).id).toBe("autopilot");
    // Пока автопилот закрыт, его не предлагаем - идём дальше по списку.
    expect(nextStep({ ...base, autopilot: false, autopilotUnlocked: false }).id).toBe("stats");
    expect(nextStep({ ...base, planned: 0 }).id).toBe("fill_week");
    expect(nextStep(base).id).toBe("stats");
    expect(nextStep({ ...base, published: 0 }).id).toBe("fresh_backings");
  });

  it("без профиля первое задание - мягкая память по желанию, дальше Цех, не онбординг", () => {
    expect(nextStep({ ...base, direction: false, backings: 0 }).id).toBe("direction");
    expect(nextStep({ ...base, direction: false }).text).toMatch(/по желанию/);
    expect(nextStep({ ...base, direction: false }).text).not.toMatch(/Сначала|пока не/i);
    expect(nextStep({ ...base, backings: 0 }).text).toMatch(/cabinet:studio/);
    expect(nextStep({ ...base, reels: 0 }).text).toMatch(/cabinet:studio/);
  });

  it("к ответу добавляется задание, пассивный хвост убирается", () => {
    const step = nextStep({ ...base, backings: 0 });
    const out = withNextTask("Медиаплан - в боковом меню. Чем ещё могу помочь?", step);
    expect(out).toBe(`Медиаплан - в боковом меню.\n\n${step.text}`);
    expect(withNextTask(out, step)).toBe(out);
    expect(stripPassiveTail("Готово. Что тебе нужно дальше?")).toBe("Готово.");
  });

  it("тексты заданий - на «ты», без длинного тире, «партии» и 42 роликов", () => {
    const all: string[] = [];
    for (const f of [
      { direction: false },
      { backings: 0 },
      { reels: 0 },
      { socials: 0 },
      { planned: 0, published: 0 },
      { autopilot: false },
      { planned: 0 },
      {},
      { published: 0 },
    ])
      all.push(nextStep({ ...base, ...f }).text);
    expect(all[0]).toMatch(/База знаний о тебе.*по желанию/s);
    expect(all[0]).not.toMatch(/Сначала|пока не/i);
    for (const t of all) {
      expect(t).not.toMatch(/[—–]|парти[яи]|42/i);
      expect(t).not.toMatch(/\bвы\b|\bвам\b|\bваш/i);
    }
  });
});

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== "generated" && name !== "node_modules") sources(p, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== "next-step.ts") {
      out.push(p);
    }
  }
  return out;
}

describe("помощник никогда не спрашивает «чем помочь»", () => {
  it("в исходниках нет пассивных фраз", () => {
    const hits: string[] = [];
    for (const file of sources(join(process.cwd(), "src"))) {
      const text = readFileSync(file, "utf8");
      if (PASSIVE_PHRASES.some((re) => re.test(text))) hits.push(file);
    }
    expect(hits).toEqual([]);
  });
});

describe("подсказки без несуществующего раздела «Соцсети»", () => {
  it("ни одно следующее задание не отправляет в «Соцсети», подключение - «Подключи аккаунт»", () => {
    const base = { direction: true, free: false, backings: 3, reels: 2, socials: 0, autopilot: false, autopilotUnlocked: false, planned: 0, published: 0 };
    const text = nextStep(base).text;
    expect(text).not.toMatch(/Соцсет/i);
    expect(text).toContain("[Подключи аккаунт](cabinet:socials)");
  });
});
