import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ru } from "./cabinet-i18n/ru";
import {
  PASSIVE_PHRASES,
  UNPACK_INTRO,
  UNPACK_INTRO_FREE,
  nextStep,
  stripPassiveTail,
  withNextTask,
  type AccountFacts,
} from "./next-step";

const base: AccountFacts = {
  unpacked: true,
  started: true,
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
  it("идёт по порядку: распаковка, подложки, ролик, соцсети, график, автопилот, неделя, охваты", () => {
    expect(nextStep({ ...base, unpacked: false, started: false }).id).toBe("unpack_start");
    expect(nextStep({ ...base, unpacked: false }).id).toBe("unpack_continue");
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

  it("вступление для сайта и бота одно и то же", () => {
    expect(ru.onboardingChat.lead).toBe(UNPACK_INTRO);
    expect(ru.onboardingChat.leadFree).toBe(UNPACK_INTRO_FREE);
    expect(UNPACK_INTRO).toMatch(/^Смотри, нам надо сейчас первым делом пройти распаковку/);
  });

  it("к ответу добавляется задание, пассивный хвост убирается", () => {
    const step = nextStep({ ...base, backings: 0 });
    const out = withNextTask("Медиаплан - в боковом меню. Чем ещё могу помочь?", step);
    expect(out).toBe(`Медиаплан - в боковом меню.\n\n${step.text}`);
    expect(withNextTask(out, step)).toBe(out);
    expect(stripPassiveTail("Готово. Что тебе нужно дальше?")).toBe("Готово.");
  });

  it("тексты заданий - на «ты», без длинного тире, «ниши», «партии» и 42 роликов", () => {
    const all = [UNPACK_INTRO, UNPACK_INTRO_FREE];
    for (const f of [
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
    for (const t of all) {
      expect(t).not.toMatch(/[—–]|нишa|ниша|парти[яи]|42/i);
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

describe("first unpacking question", () => {
  it("does not greet again after the intro", async () => {
    const { en } = await import("./cabinet-i18n/en");
    for (const q of [ru.onboardingChat.q.who, ru.onboardingChat.q.focus])
      expect(q).not.toMatch(/Привет/);
    for (const q of [en.onboardingChat.q.who, en.onboardingChat.q.focus])
      expect(q).not.toMatch(/^Hi\b/);
  });
});
