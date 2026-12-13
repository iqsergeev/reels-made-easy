import { describe, expect, it } from "vitest";
import { CAPABILITIES, CAPABILITIES_TEXT, CAPABILITY_TABS, capabilitiesForTab } from "@/lib/capabilities";

const texts = () => [
  CAPABILITIES_TEXT.title,
  CAPABILITIES_TEXT.subtitle,
  ...Object.values(CAPABILITIES_TEXT.tabs),
  ...Object.values(CAPABILITIES_TEXT.badges),
  ...CAPABILITIES.flatMap((c) => [c.title, c.description]),
];

describe("«Возможности xReels»", () => {
  it("у карточек уникальные id и заполненные тексты", () => {
    const ids = CAPABILITIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CAPABILITIES) {
      expect(c.title.length).toBeGreaterThan(2);
      expect(c.description.length).toBeGreaterThan(8);
    }
  });

  it("тексты: короткое тире, без сторонних сервисов, без «вы», «тарифов» и «продюсера»", () => {
    const all = texts().join("\n");
    expect(all).not.toMatch(/[—–]/);
    expect(all).not.toMatch(/grok|xai|virale|chatplace|heygen|eleven|seedance|kie/i);
    expect(all).not.toMatch(/тариф|продюсер|xReels тест/i);
    expect(all).not.toMatch(/(^|[^а-яё])(вы|вам|вас|ваш\p{L}*)([^а-яё]|$)/iu);
  });

  it("«Скоро» не ведёт никуда, остальные ведут в раздел", () => {
    for (const c of CAPABILITIES) {
      if (c.badge === "soon") expect(c.route.type).toBe("soon");
      else expect(c.route.type).not.toBe("soon");
    }
  });

  it("вкладки фильтруют по категории, «Все» - всё", () => {
    expect(capabilitiesForTab("all")).toHaveLength(CAPABILITIES.length);
    for (const tab of CAPABILITY_TABS) {
      if (tab === "all") continue;
      const list = capabilitiesForTab(tab);
      expect(list.length).toBeGreaterThan(0);
      expect(list.every((c) => c.category === tab)).toBe(true);
    }
  });
});
