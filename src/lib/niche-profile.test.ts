import { describe, expect, it } from "vitest";
import {
  hasNicheContent,
  isUnpackNote,
  legacyProductDefault,
  nicheDescription,
  nicheFieldsFromUnpack,
  nicheForPrompt,
} from "@/lib/niche-profile";
import { briefHooksInput, draftExtrasInput, type HookBrief } from "@/lib/niche-hooks.server";
import { scenarioPrompt } from "@/lib/scenario-reels.server";
import { EMPTY_UNPACK_ANSWERS } from "@/lib/unpack";
import { parseCabinetSection } from "@/lib/cabinet-section";
import { socialsToList } from "@/lib/direction-card";

describe("nicheDescription", () => {
  it("builds a concise description from the free-form fields", () => {
    expect(nicheDescription({ product: "Подбор квартир в новостройках", audience: "семьи с детьми" })).toBe(
      "Подбор квартир в новостройках, для семьи с детьми",
    );
    expect(nicheDescription({ about: "Я психолог. Работаю с тревогой.", audience: "взрослые" })).toBe("Я психолог, для взрослые");
    expect(nicheDescription({ audience: "мамы" })).toBe("для мамы");
    expect(nicheDescription({})).toBe("");
    expect(nicheDescription(null)).toBe("");
  });
  it("is short, one line and has no long dash", () => {
    const d = nicheDescription({ product: `Очень длинное описание — ${"слово ".repeat(80)}`, audience: "a ".repeat(100) });
    expect(d.length).toBeLessThanOrEqual(220);
    expect(d).not.toMatch(/[\n—–]/);
  });
  it("hasNicheContent needs something filled", () => {
    expect(hasNicheContent({ product: "  ", about: "", audience: null })).toBe(false);
    expect(hasNicheContent({ about: "Блогер" })).toBe(true);
  });
});

describe("legacy preset -> «Что продаёшь» default", () => {
  it("maps old directions to a sensible phrase", () => {
    expect(legacyProductDefault("realty", "realtor")).toBe("Недвижимость (риелтор)");
    expect(legacyProductDefault("mlm", "")).toBe("МЛМ / сетевой бизнес");
    expect(legacyProductDefault("blog", "psychologist")).toBe("Психолог");
    expect(legacyProductDefault("blog", "Коуч")).toBe("Коуч");
    expect(legacyProductDefault("blog", "personal")).toBe("");
    expect(legacyProductDefault("blog", "")).toBe("");
    expect(legacyProductDefault("fitness", "")).toBe("");
    expect(legacyProductDefault(null, "")).toBe("");
  });
});

describe("nicheForPrompt", () => {
  it("uses the free-form description when filled, the old preset label otherwise", () => {
    const free = nicheForPrompt("realty", "realtor", { product: "Ремонт под ключ", audience: "владельцы квартир" });
    expect(free.label).toBe("Ремонт под ключ, для владельцы квартир");
    expect(free.free).toBe(true);
    const legacy = nicheForPrompt("realty", "realtor", { product: "", audience: "", about: "" });
    expect(legacy.label).toBe("Недвижимость (риелтор)");
    expect(legacy.free).toBe(false);
    expect(nicheForPrompt(null, null, {}).label).toBe("Личный блог / эксперт");
  });
});

const brief: HookBrief = {
  niche: null,
  codeWord: "ГАЙД",
  product: "Студия маникюра на дому",
  audience: "девушки 20-35",
  tone: "ty",
  notes: [],
  about: "Мастер маникюра в Казани",
  lang: "ru",
};

describe("generation reads the free-form niche", () => {
  it("hooks prompt names the author's own niche, not a preset", () => {
    const p = briefHooksInput(brief, 5);
    expect(p).toContain("Направление автора: Студия маникюра на дому, для девушки 20-35.");
    expect(p).not.toContain("Недвижимость");
  });
  it("code word / caption prompt does too", () => {
    expect(draftExtrasInput(brief, [{ hook: "Хук" }])).toContain("Направление автора: Студия маникюра на дому");
  });
  it("scenario prompt does too", () => {
    const p = scenarioPrompt(
      { niche: null, product: brief.product, audience: brief.audience, tone: "ty", notes: [], about: brief.about ?? "", lang: "ru" },
      "тест",
      [],
    );
    expect(p).toContain("Направление автора: Студия маникюра на дому");
  });
  it("an existing preset user without free-form fields keeps working", () => {
    const p = briefHooksInput({ ...brief, niche: "realty", nicheSubtype: "realtor", product: "", audience: "", about: "" }, 3);
    expect(p).toContain("Направление автора: Недвижимость (риелтор).");
  });
});

describe("unpacking answers -> «Ниша» fields", () => {
  const answers = {
    ...EMPTY_UNPACK_ANSWERS,
    about: "Я массажист. Продаю: массаж спины",
    audience: "офисные сотрудники",
    pains: "болит спина",
    desires: "работать без боли",
    difference: "приезжаю домой",
    tone: "vy" as const,
  };
  it("copies about / audience / tone, keeps product and adds notes after own ones", () => {
    const f = nicheFieldsFromUnpack(answers, null, {
      about: "старое",
      audience: "старая",
      product: "массаж спины",
      notes: ["моя заметка", "Боли аудитории: старые"],
      niche: null,
    });
    expect(f.about).toBe("Я массажист");
    expect(f.audience).toBe("офисные сотрудники");
    expect(f.product).toBe("массаж спины");
    expect(f.tone).toBe("vy");
    expect(f.notes[0]).toBe("моя заметка");
    expect(f.notes).toContain("Боли аудитории: болит спина");
    expect(f.notes).not.toContain("Боли аудитории: старые");
    expect(f.notes.length).toBeLessThanOrEqual(5);
    expect(f.needsNiche).toBe(true);
  });
  it("fills an empty product from the unpacking direction and never exceeds 5 notes", () => {
    const f = nicheFieldsFromUnpack(
      { ...answers, objections: "дорого", voice: "просто" },
      { direction: "Массаж и здоровье" } as never,
      { notes: ["1", "2", "3", "4", "5"], niche: "blog" },
    );
    expect(f.product).toBe("Массаж и здоровье");
    expect(f.notes).toHaveLength(5);
    expect(f.needsNiche).toBe(false);
    expect(isUnpackNote("Голос и стиль: просто")).toBe(true);
  });
});

describe("section alias and social links", () => {
  it("?section=direction and ?section=niche open account analysis", () => {
    expect(parseCabinetSection("?section=direction")).toBe("analysis");
    expect(parseCabinetSection("?section=niche")).toBe("analysis");
  });
  it("several pasted links are split on any whitespace or comma", () => {
    expect(socialsToList("instagram.com/a, t.me/b\n@c;@C  tiktok.com/@d")).toEqual([
      "instagram.com/a",
      "t.me/b",
      "@c",
      "tiktok.com/@d",
    ]);
  });
});
