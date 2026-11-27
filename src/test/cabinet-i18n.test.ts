import { describe, expect, it } from "vitest";
import { CABINET_DICTS } from "@/lib/cabinet-i18n";
import { en } from "@/lib/cabinet-i18n/en";
import { pluralRu, ru } from "@/lib/cabinet-i18n/ru";
import { CONTENT } from "@/lib/landing-content";
import { formatUploadProgress } from "@/lib/upload-queue";
import { applyPickLimit, uploadLimits } from "@/lib/upload-limits";
import { validateNewEmail, validatePasswordChange } from "@/lib/account-settings";
import { SUBSCRIPTION_PRICE, subscriptionPrice } from "@/lib/plan";

/** Пути всех ключей словаря: функции и строки — листья, массивы сравниваем по форме элементов. */
function keyPaths(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) {
    return value.length ? keyPaths(value[0], `${prefix}[]`) : [`${prefix}[]`];
  }
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
      keyPaths(v, prefix ? `${prefix}.${k}` : k),
    );
  }
  return [`${prefix}:${typeof value}`];
}

const MB = 1024 * 1024;

describe("cabinet dictionaries", () => {
  it("ru and en have identical keys and value kinds", () => {
    expect(keyPaths(en).sort()).toEqual(keyPaths(ru).sort());
  });
  it("posting-time editor texts live in the calendar, not in settings", () => {
    expect(ru.calendar.slotsTitle).toBe("Время публикации");
    expect(ru.calendar.slotsDay("09:00, 13:00 и 18:00")).toBe("Слоты: 09:00, 13:00 и 18:00");
    expect(ru.calendar.captionLabel).toBe("Описание");
    expect(ru.calendar.captionShowMore).toBe("Показать полностью");
    expect(ru.calendar.codeWordLabel).toBe("Кодовое слово");
    expect(ru.calendar.typeReach).toBe("Охватный");
    expect(ru.calendar.typeRegular).toBe("С заголовками");
    expect(ru.calendar.typeExpert).toBe("Экспертный");
    expect(en.calendar.typeReach).toBe("Reach");
    expect(en.calendar.typeRegular).toBe("With hooks");
    expect(en.calendar.typeExpert).toBe("Expert");
    expect(en.calendar.captionLabel).toBe("Caption");
    expect("slotsTitle" in ru.settings).toBe(false);
    expect("slotsTitle" in en.settings).toBe(false);
    expect(ru.settings.lead).not.toMatch(/время публикации/i);
  });
  it("shows «охватные ролики» / «reach reels» instead of «мемы» in the UI copy", () => {
    expect(ru.memes.title).toBe("Охватные ролики");
    expect(ru.memes.cardButton).toBe("Собрать охватный ролик");
    expect(en.memes.title).toBe("Reach reels");
    expect(en.memes.cardButton).toBe("Make a reach reel");
    expect(CONTENT.ru.memesTitle).toBe("Охватные ролики, которые залетают.");
    expect(CONTENT.en.memesTitle).toBe("Reach reels that take off.");
    expect(CONTENT.ru.mathNumbers.join(" ")).not.toMatch(/14|42/);
    expect(CONTENT.en.mathNumbers.join(" ")).not.toMatch(/14|42/);
    expect(CONTENT.ru.mathTitle).toBe("Из твоих подложек - готовые Reels с хуками.");

    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (typeof v === "function") strings.push(String((v as (...a: number[]) => string)(2)));
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(ru.memes);
    walk(CONTENT.ru);
    expect(strings.filter((s) => /мем/i.test(s))).toEqual([]);
    const enStrings: string[] = [];
    const walkEn = (v: unknown) => {
      if (typeof v === "string") enStrings.push(v);
      else if (typeof v === "function") enStrings.push(String((v as (...a: number[]) => string)(2)));
      else if (v && typeof v === "object") Object.values(v).forEach(walkEn);
    };
    walkEn(en.memes);
    walkEn(CONTENT.en);
    expect(enStrings.filter((s) => /\bmemes?\b/i.test(s))).toEqual([]);

    expect(ru.studio.reach).toBe("Охватные ролики");
    expect(ru.studio.regular).toBe("Ролики с заголовками");
    expect(ru.studio.regularOne).toBe("Ролик с заголовком");
    expect(en.studio.regular).toBe("Reels with hooks");
    expect(ru.page.nicheHeaderOpen("Недвижимость · Риелтор")).toBe("Направление: Недвижимость · Риелтор");
    expect(en.page.nicheHeaderOpen("Real estate · Realtor")).toBe("Focus: Real estate · Realtor");
    expect(ru.gallery.title).toBe("Ролики с заголовками");
    expect(en.gallery.title).toBe("Reels with hooks");
    // Вкладка «Студии» — полное название, метка «Календаря» — короткое (там мало места).
    expect(ru.calendar.typeRegular).toBe("С заголовками");
    expect(en.calendar.typeRegular).toBe("With hooks");
    expect(ru.studio.expert).toBe("Экспертные ролики");
    expect(ru.studio.soon).toBe("Скоро");
    expect("recommend" in ru.studio).toBe(false);
    expect("recommend" in en.studio).toBe(false);
    expect(ru.calendar.dayAdd).toBe("Добавить ролики");
    expect(en.calendar.dayAdd).toBe("Add reels");
    expect(en.studio.reach).toBe("Reach reels");
    expect(en.studio.expert).toBe("Expert reels");
    const studioRu: string[] = [];
    const walkStudio = (v: unknown) => {
      if (typeof v === "string") studioRu.push(v);
      else if (v && typeof v === "object") Object.values(v).forEach(walkStudio);
    };
    walkStudio(ru.studio);
    expect(studioRu.filter((s) => /мем/i.test(s))).toEqual([]);
  });
  it("list arrays have the same length", () => {
    expect(en.paywall.includes(3)).toHaveLength(ru.paywall.includes(3).length);
    expect(en.memes.lines).toHaveLength(ru.memes.lines.length);
    expect(en.calendar.slotsNote("09:00, 13:00 and 18:00")).toBe("09:00, 13:00 and 18:00 Moscow time");
    expect(ru.calendar.slotsNote("09:00, 13:00 и 18:00")).toBe("09:00, 13:00 и 18:00 по Москве");
    expect(ru.calendar.weekdays).toEqual(["П", "В", "С", "Ч", "П", "С", "В"]);
    expect(en.calendar.weekdays).toEqual(["M", "T", "W", "T", "F", "S", "S"]);
    expect(ru.calendar.autopostHint).toBe(
      "Автопубликация входит в подписку 1 590 ₽ · один аккаунт Instagram",
    );
    expect(en.calendar.autopostHint).toBe(
      "Autoposting is included in the 1,590 ₽ subscription · one Instagram account",
    );
    expect(Object.keys(en.memes.clips).sort()).toEqual(Object.keys(ru.memes.clips).sort());
  });
  it("en has no Cyrillic outside the language switch labels", () => {
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (typeof v === "function")
        strings.push(String((v as (...a: number[]) => string)(2, 5)));
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    const { settings, autopost, ...rest } = CABINET_DICTS.en;
    walk(rest);
    walk({ ...settings, language: "", russian: "" });
    walk({ ...autopost, price: "" });
    expect(strings.filter((s) => /[А-Яа-яЁё]/.test(s))).toEqual([]);
  });
});

describe("plurals and numbers", () => {
  it("Russian plurals", () => {
    expect([1, 2, 5, 11, 21, 22, 25].map((n) => pluralRu(n, "ролик", "ролика", "роликов"))).toEqual(
      ["ролик", "ролика", "роликов", "роликов", "ролик", "ролика", "роликов"],
    );
    expect(ru.hooks.confirm(3)).toBe("Всё верно, собрать 3 ролика");
  });
  it("English plurals", () => {
    expect(en.words.reel(1)).toBe("reel");
    expect(en.words.reel(3)).toBe("reels");
    expect(en.hooks.confirm(1)).toBe("Looks good, make 1 reel");
  });
  it("upload progress in both languages", () => {
    expect(ru.upload.count(2, 3)).toBe("2 из 3");
    expect(en.upload.count(2, 3)).toBe("2 of 3");
    expect(ru.upload.caption).toBe("Загрузи вертикальное видео, где ты в кадре");
    expect(en.upload.caption).toBe("Upload a vertical video with you in the frame");
    expect(formatUploadProgress(4.1 * MB, 9.8 * MB)).toBe("41% · 4.1 из 9.8 МБ");
    expect(formatUploadProgress(4.1 * MB, 9.8 * MB, "en")).toBe("41% · 4.1 of 9.8 MB");
  });
});

describe("localized helpers", () => {
  it("upload limit messages follow the language", () => {
    const limits = uploadLimits();
    expect(applyPickLimit([1, 2, 3, 4], 0, limits, "en").message).toContain("Up to 3");
    expect(applyPickLimit([1, 2, 3, 4], 0, limits).message).toContain("Не больше 3");
  });
  it("validation messages follow the language", () => {
    expect(validateNewEmail("bad@", null, "en")).toMatch(/typo/);
    expect(
      validatePasswordChange({ current: "", next: "a", confirm: "b" }, true, "en"),
    ).toMatchObject({
      current: "Enter your current password",
      confirm: "Passwords don't match",
    });
  });
  it("English price uses the foreign offer price", () => {
    expect(subscriptionPrice("ru")).toBe("1 590 ₽");
    expect(subscriptionPrice("en")).toBe("$19.40");
    expect(SUBSCRIPTION_PRICE).toBe("1 590 ₽");
  });
  it("subscription checkout names the 1 590 ₽ price", () => {
    expect(ru.paywall.subscribeFor(SUBSCRIPTION_PRICE)).toBe("Оформить подписку за 1 590 ₽");
    expect(en.paywall.subscribeFor(subscriptionPrice("en"))).toBe("Subscribe for $19.40");
    expect(ru.paywall.includes(3)).toContain("Автопубликация в подключенный аккаунт - отдельно, 600 ₽/мес за аккаунт");
    expect(en.paywall.includes(3)).toContain("Autoposting to a connected account is extra - $7.32/mo per account");
    expect(ru.paywall.includes(3)[0]).toContain("Сборки роликов с хуками из твоих подложек без ограничения по числу сборок");
    expect(ru.paywall.includes(3).join(" ")).not.toMatch(/42 ролик|14 подлож/);
    expect(en.paywall.includes(3).join(" ")).not.toMatch(/up to 42|14 clips, 3 hooks/i);
    expect(ru.paywall.includes(3).join(" ")).not.toContain("без лимита - до");
    expect(ru.paywall.includesNote).toContain("до 3 подложек суммарно");
    expect(en.paywall.includesNote).toContain("up to 3 backing clips in total");
    expect(ru.paywall.includes(3).join(" ")).not.toMatch(/[—–]/);
  });
  it("server errors are shown in the selected language", () => {
    expect(ru.serverError("Ролики не найдены.")).toBe("Ролики не найдены.");
    expect(en.serverError("Ролики не найдены.")).toBe("Reels not found.");
    expect(en.serverError("В демо можно загрузить ещё 3 подложки.")).toBe(
      "The demo has room for 3 more clips.",
    );
    expect(en.serverError("В демо можно загрузить ещё 1 подложку.")).toBe(
      "The demo has room for 1 more clip.",
    );
    expect(en.serverError("Что-то новое")).toBe("Something went wrong, please try again.");
  });
});
