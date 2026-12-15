import { describe, expect, it, vi } from "vitest";
import {
  FLOW_GEOM,
  balance,
  highlight,
  isHanging,
  layoutCode,
  layoutFlow,
  layoutText,
  normalizeFlow,
  pageHeight,
  textWidth,
  wrapCodeLine,
  wrapText,
  type FlowSpec,
} from "@/lib/carousel-flow";
import {
  buildFlowText,
  fallbackFlowText,
  flowInstructions,
  flowSpecFrom,
  type FlowAnswers,
} from "@/lib/carousel-flow-plan";
import { flowDoc, parseDoc } from "@/lib/carousel";

const LONG = [
  "Большинство думает, что людям нужен идеальный монтаж и дорогая камера. Но в ленте останавливают не картинкой, а ощущением, что с тобой говорят по-человечески и о твоей жизни.",
  "Поэтому начни с одной честной мысли и не пытайся упаковать в ролик всё сразу. Одна мысль - один ролик, и тогда *зритель досматривает* до конца, потому что ему не нужно ничего распутывать.",
  "А в конце оставь не призыв купить, а *маленький шаг*, который можно сделать прямо сейчас: сохранить, написать слово в комментариях или просто вспомнить о тебе завтра, когда снова откроет ленту.",
].join("\n\n");

const words = (s: string) => s.replace(/\*/g, "").split(/\s+/).filter(Boolean);

describe("карусель «с продолжением»: текст", () => {
  it("висячие предлоги и союзы не остаются в конце строки, тире не начинает строку", () => {
    for (const size of [60, 48, 40]) {
      const lines = wrapText(LONG, size, FLOW_GEOM.W - FLOW_GEOM.pad * 2, "sans");
      for (const l of lines) {
        const last = l.words[l.words.length - 1]!.text;
        if (!l.paraEnd) expect(isHanging(last), "висит: " + last).toBe(false);
        expect(l.words[0]!.text).not.toBe("-");
        expect(textWidth(l.words.map((w) => w.text).join(" "), size, "sans")).toBeLessThanOrEqual(
          FLOW_GEOM.W - FLOW_GEOM.pad * 2,
        );
      }
    }
  });
  it("акцент *звёздочками* становится отметкой слова, звёздочки не рисуются", () => {
    const lines = wrapText("Это *очень важная* мысль.", 48, 900, "sans");
    const all = lines.flatMap((l) => l.words);
    expect(all.map((w) => w.text).join(" ")).toBe("Это очень важная мысль.");
    expect(all.filter((w) => w.em).map((w) => w.text)).toEqual(["очень", "важная"]);
  });
  it("разбиение детерминированное, слова не теряются и идут по порядку, страница влезает по высоте", () => {
    const a = layoutText(LONG, 3, false);
    const b = layoutText(LONG, 3, false);
    expect(a).toEqual(b);
    const got = a.pages.flatMap((p) =>
      p.kind === "text" ? p.lines.flatMap((l) => l.words.map((w) => w.text)) : [],
    );
    expect(got).toEqual(words(LONG));
    for (const p of a.pages)
      if (p.kind === "text")
        expect(pageHeight(p.lines, a.lineHeight)).toBeLessThanOrEqual(
          FLOW_GEOM.textBottom - FLOW_GEOM.textTop,
        );
    expect(a.pages.length).toBeLessThanOrEqual(3);
    expect(a.truncated).toBe(false);
  });
  it("меньше слайдов - мельче кегль; оборванная мысль помечена с обеих сторон", () => {
    const big = layoutText(LONG, 4, false);
    const small = layoutText(LONG, 2, false);
    expect(small.size).toBeLessThanOrEqual(big.size);
    const pages = big.pages.filter((p) => p.kind === "text");
    for (let i = 1; i < pages.length; i++)
      expect(pages[i]!.contFromPrev).toBe(pages[i - 1]!.contToNext);
    expect(pages[0]!.contFromPrev).toBe(false);
    expect(pages[pages.length - 1]!.contToNext).toBe(false);
  });
  it("последняя страница не из одной строки", () => {
    for (const n of [2, 3, 4, 5]) {
      const l = layoutText(LONG, n, true);
      const last = l.pages[l.pages.length - 1]!;
      if (l.pages.length > 1 && last.kind === "text") expect(last.lines.length).toBeGreaterThan(1);
    }
  });
  it("строки делятся по страницам ровно", () => {
    expect(balance(10, 3)).toEqual([4, 3, 3]);
    expect(balance(9, 3)).toEqual([3, 3, 3]);
  });
});

const CODE = Array.from({ length: 40 }, (_, i) =>
  i % 9 === 4
    ? ""
    : i % 7 === 0
      ? "// шаг " + (i + 1) + ": проверяем, что всё на месте и ничего не упало"
      : "  const v" + i + ' = await step("' + i + '", { retry: 2 });',
).join("\n");

describe("карусель «с продолжением»: код", () => {
  it("нумерация сквозная, срезанная строка слайда - это первая строка следующего", () => {
    const l = layoutCode(CODE, 3);
    expect(l.pages.length).toBeGreaterThan(1);
    expect(l.pages.length).toBeLessThanOrEqual(3);
    const rows = l.pages.flatMap((p) => (p.kind === "code" ? p.rows : []));
    expect(rows.filter((r) => r.num !== null).map((r) => r.num)).toEqual(
      Array.from({ length: 40 }, (_, i) => i + 1),
    );
    l.pages.forEach((p, i) => {
      if (p.kind !== "code") return;
      const next = l.pages[i + 1];
      expect(p.peek).toEqual(next && next.kind === "code" ? next.rows[0] : null);
      if (i > 0) expect(p.rows[0]!.text.trim()).not.toBe("");
      for (const r of p.rows) expect(r.text.length).toBeLessThanOrEqual(l.cols);
    });
    expect(layoutCode(CODE, 3)).toEqual(l);
  });
  it("длинная строка переносится по пробелу, продолжение без номера и с отступом", () => {
    const rows = wrapCodeLine(
      "    const result = await fetchSomething(alpha, beta, gamma, delta, epsilon)",
      7,
      30,
    );
    expect(rows[0]!.num).toBe(7);
    expect(rows.slice(1).every((r) => r.num === null && r.text.startsWith("      "))).toBe(true);
    expect(rows.every((r) => r.text.length <= 30)).toBe(true);
    expect(
      rows
        .map((r) => r.text.trim())
        .join(" ")
        .replace(/\s+/g, " "),
    ).toBe("const result = await fetchSomething(alpha, beta, gamma, delta, epsilon)");
  });
  it("подсветка не теряет символы и узнаёт ключевые слова, строки, комментарии", () => {
    const line = '  const x = call("a // b", 42); // итог';
    const t = highlight(line, "js");
    expect(t.map((x) => x.text).join("")).toBe(line);
    expect(t.find((x) => x.kind === "kw")?.text).toBe("const");
    expect(t.find((x) => x.kind === "str")?.text).toBe('"a // b"');
    expect(t.find((x) => x.kind === "num")?.text).toBe("42");
    expect(t[t.length - 1]).toEqual({ text: "// итог", kind: "com" });
    expect(highlight("# заметка", "py")).toEqual([{ text: "# заметка", kind: "com" }]);
  });
});

const answers = (over: Partial<FlowAnswers> = {}): FlowAnswers => ({
  mode: "text",
  topic: "рилс без камеры",
  own: "",
  notes: "",
  slidesCount: 5,
  style: "paper",
  ...over,
});

describe("карусель «с продолжением»: текст от модели", () => {
  it("модель (замоканная) даёт только текст, длинное тире чистится", async () => {
    const call = vi.fn(async () =>
      JSON.stringify({
        title: "Заголовок — хук",
        subtitle: "Под ним",
        body: LONG,
        lang: "",
        file: "",
        outro: "Вывод",
        cta: "Сохрани",
        caption: "Подпись",
      }),
    );
    const res = await buildFlowText(answers(), call);
    expect(call).toHaveBeenCalledTimes(1);
    expect(res.ai).toBe(true);
    expect(res.text.title).toBe("Заголовок - хук");
    expect(JSON.stringify(res.text)).not.toMatch(/[—–]/);
  });
  it("мусор от модели или сбой - заготовка; свой текст - модель не зовём", async () => {
    expect((await buildFlowText(answers(), async () => "не json")).ai).toBe(false);
    expect(
      (
        await buildFlowText(answers(), async () => {
          throw new Error("x");
        })
      ).text.body,
    ).toBe(fallbackFlowText(answers()).body);
    const call = vi.fn(async () => "{}");
    const own = await buildFlowText(answers({ mode: "code", own: "a = 1\nb = 2" }), call);
    expect(call).not.toHaveBeenCalled();
    expect(own.text.body).toBe("a = 1\nb = 2");
    expect((await buildFlowText(answers(), null)).ai).toBe(false);
  });
  it("в инструкции есть число слайдов тела и правило про тире", () => {
    expect(flowInstructions(answers({ mode: "code", slidesCount: 6 }))).toMatch(/4 слайда/);
    expect(flowInstructions(answers())).toMatch(/короткое тире/);
  });
  it("заготовки без длинного тире; код заготовки ложится на 5 слайдов", () => {
    const code = fallbackFlowText(answers({ mode: "code" }));
    const text = fallbackFlowText(answers());
    expect(JSON.stringify([code, text])).not.toMatch(/[—–]/);
    const doc = flowDoc(flowSpecFrom(answers({ mode: "code", style: "terminal" }), code), {
      topic: "t",
      caption: code.caption,
      username: "@me",
      showNumbers: true,
    });
    expect(doc.slides.length).toBeGreaterThanOrEqual(4);
    expect(doc.slides.length).toBeLessThanOrEqual(5);
  });
});

describe("карусель «с продолжением»: документ", () => {
  it("слайды = обложка + страницы + финал, документ переживает сохранение", () => {
    const spec = flowSpecFrom(answers(), fallbackFlowText(answers()));
    const doc = flowDoc(spec, { topic: "т", caption: "п", username: "@me", showNumbers: true });
    expect(doc.slides.length).toBe(layoutFlow(spec).pages.length + 2);
    expect(parseDoc(JSON.stringify(doc))).toEqual(doc);
  });
  it("смена оформления не трогает текст; длинное тире из сохранённого чистится", () => {
    const spec = normalizeFlow({
      mode: "code",
      style: "purple",
      title: "А — Б",
      body: "x = 1 — 2",
      pages: 99,
    }) as FlowSpec;
    expect(spec.style).toBe("terminal");
    expect(spec.title).toBe("А - Б");
    expect(spec.body).toBe("x = 1 - 2");
    expect(spec.pages).toBe(8);
    expect(normalizeFlow({ mode: "code", body: "  " })).toBeNull();
    expect(normalizeFlow({ mode: "video", body: "x" })).toBeNull();
  });
});
