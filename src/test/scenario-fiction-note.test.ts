import { describe, expect, it } from "vitest";
import { finalizeScenarioCaption, finalizeScenarioHook, hasFictionNote, isScenarioHookUsable } from "@/lib/scenario-reels";

const steps = [1, 2, 3, 4, 5].map((n) => `${n}\uFE0F\u20E3 Шаг ${n}: клиент заплатил 30 000 рублей и через ${n + 2} дня написал «Спасибо». `.repeat(4)).join("\n\n");

describe("scenario reels: no «fictional story» notes", () => {
  it("detects the typical disclaimers in ru and en", () => {
    for (const s of [
      "Это вымышленная история о сделке, которую страшнее пересобрать, чем потерять.",
      "История вымышлена, любые совпадения случайны.",
      "Все совпадения с реальными людьми случайны.",
      "Имена и детали изменены.",
      "Основано на реальных событиях.",
      "Герой вымышленный, но ситуация знакомая.",
      "This is a fictional story.",
      "Names have been changed.",
      "Any resemblance to real people is a coincidence.",
    ]) expect(hasFictionNote(s), s).toBe(true);
    for (const s of [
      "Лена вернула клиенту 60 000 рублей.",
      "Клиент отказался: «Мы уже согласовали бюджет».",
      "Через 14 дней пришли ещё 18 обращений.",
    ]) expect(hasFictionNote(s), s).toBe(false);
  });

  it("drops the disclaimer sentence from the caption and keeps the rest", () => {
    const raw = `Представь: Лена продала сопровождение за 90 000 рублей. Палец завис над кнопкой перевода. Это вымышленная история о сделке, которую страшнее пересобрать, чем потерять.\n\n${steps}\n\nИмена изменены.\n\nКто прав: Лена или клиент?\n\n❤️ Подпишись, здесь про консультации.\n\n#консалтинг`;
    const out = finalizeScenarioCaption(raw);
    expect(hasFictionNote(out)).toBe(false);
    expect(out).toContain("Палец завис над кнопкой перевода.");
    expect(out).not.toContain("Имена изменены");
    expect(out).toContain("Кто прав: Лена или клиент?");
    expect(out.endsWith("#консалтинг")).toBe(true);
  });

  it("strips a disclaimer from the hook and rejects a hook that still has one", () => {
    const hook = finalizeScenarioHook(
      "Ученица Лена вернула клиенту 60 000 рублей из 90 000 за сопровождение (история вымышленная). Он не просил ВОЗВРАТ и хотел работать дальше (но её условие изменило весь договор):",
    );
    expect(hasFictionNote(hook)).toBe(false);
    expect(hook).toContain("(но её условие изменило весь договор):");
    expect(isScenarioHookUsable(hook)).toBe(true);
    expect(isScenarioHookUsable("Вымышленный герой Павел ВЕРНУЛ клиенту аванс 300 000 рублей, хотя через 10 дней нужно было платить зарплаты. Мастерская стояла без заказов (но в смете нашлась одна строка):")).toBe(false);
  });
});
