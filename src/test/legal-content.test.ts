import { describe, expect, it } from "vitest";
import { OFERTA, OFERTA_EN, PRIVACY, PRIVACY_EN, type LegalDoc } from "@/lib/legal-content";

const DOCS: [string, LegalDoc][] = [
  ["оферта RU", OFERTA],
  ["оферта EN", OFERTA_EN],
  ["политика RU", PRIVACY],
  ["политика EN", PRIVACY_EN],
];

function allText(doc: LegalDoc): string {
  return [doc.title, doc.intro, ...doc.sections.flatMap((s) => [s.title, ...s.paragraphs])].join("\n");
}

describe("юридические документы", () => {
  it.each(DOCS)("%s: основной домен xreels.one, без старого xreels.fun", (_n, doc) => {
    const text = allText(doc);
    expect(text).not.toContain("xreels.fun");
    expect(text).toContain("xreels.one");
  });

  it.each(DOCS)("%s: только короткий дефис, без длинного тире", (_n, doc) => {
    expect(allText(doc)).not.toContain("—");
  });

  it.each(DOCS)("%s: разделы пронумерованы подряд", (_n, doc) => {
    doc.sections.forEach((s, i) => expect(s.title.startsWith(`${i + 1}. `)).toBe(true));
  });

  it.each(DOCS)("%s: нет сторонних сервисов по имени, кроме платёжного", (_n, doc) => {
    expect(allText(doc)).not.toMatch(/zernio|virale|chatplace/i);
  });

  it("оферта и политика RU/EN имеют одинаковое число разделов", () => {
    expect(OFERTA.sections.length).toBe(OFERTA_EN.sections.length);
    expect(PRIVACY.sections.length).toBe(PRIVACY_EN.sections.length);
  });

  it("оферта: обязательные разделы на месте", () => {
    const titles = OFERTA.sections.map((s) => s.title).join("|");
    for (const w of ["Предмет", "Стоимость", "Возврат", "Ответственность", "непреодолимой силы", "Срок действия", "Претензионный", "Реквизиты"]) {
      expect(titles).toContain(w);
    }
  });

  it("политика: обязательные разделы на месте", () => {
    const titles = PRIVACY.sections.map((s) => s.title).join("|");
    for (const w of ["Какие данные", "Основания", "Кому передаются", "Трансграничная", "Сроки хранения", "Права", "cookie", "Согласие", "Оператор и контакты"]) {
      expect(titles).toContain(w);
    }
  });
});
