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
  it.each(DOCS)("%s: основной домен xreels.one, без xreels.fun", (_n, doc) => {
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

  it.each(DOCS)("%s: нет сторонних сервисов по имени", (_n, doc) => {
    expect(allText(doc)).not.toMatch(/zernio|virale|chatplace|lava\.top|openai|elevenlabs|kie\.ai|grok|xai/i);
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

  it("оферта RU: Сервис «как есть» и «как доступно», без гарантии результата и с ограничением ответственности", () => {
    const text = allText(OFERTA);
    expect(text).toContain("«как есть»");
    expect(text).toContain("«как доступно»");
    expect(text).toContain("бесперебойной, безошибочной или непрерывной работы");
    expect(text).toContain("не является нарушением обязательств Исполнителя");
    expect(text).toContain("субъективным ожиданиям Пользователя");
    expect(text).toContain("упущенную выгоду");
    expect(text).toContain("временную невозможность использования отдельных функций Сервиса");
    expect(text).toContain("не лишает Пользователя-потребителя прав");
  });

  it("оферта EN: as is and as available, with matching liability limits", () => {
    const text = allText(OFERTA_EN);
    expect(text).toContain('"as is"');
    expect(text).toContain('"as available"');
    expect(text).toContain("uninterrupted, error-free or continuous operation");
    expect(text).toContain("does not constitute a breach of the Contractor's obligations");
    expect(text).toContain("specific subjective expectations");
    expect(text).toContain("lost profits");
    expect(text).toContain("temporary inability to use individual functions of the Service");
    expect(text).toContain("does not deprive a User who is a Consumer of the rights");
  });

  it("политика: обязательные разделы на месте", () => {
    const titles = PRIVACY.sections.map((s) => s.title).join("|");
    for (const w of ["Какие данные", "Основания", "Кому передаются", "Трансграничная", "Сроки хранения", "Права", "cookie", "Согласие", "Оператор и контакты"]) {
      expect(titles).toContain(w);
    }
  });
});
