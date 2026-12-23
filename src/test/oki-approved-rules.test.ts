import { describe, expect, it } from "vitest";
import {
  OKI_APPROVED_DIALOGUE_RULES_EN,
  OKI_APPROVED_DIALOGUE_RULES_RU,
  attachedVideoContextPromptRule,
  contentPlanNeedNichePromptRule,
  contentPlanNeedNicheText,
  hasVideoInChatContext,
  isExistingPhoneVideosRequest,
  isShortApprovalFollowUp,
  isShortContentPlanRequest,
  isWhyConnectSocialsQuestion,
  phoneVideosPromptRule,
  reelLinkFallbackPromptRule,
  shortApprovalPromptRule,
  whyConnectSocialsPromptRule,
} from "@/lib/oki-approved-rules";
import { appGuideRu, connectedAccountsPromptRule } from "@/lib/cabinet-help";
import { isConnectAccountQuestion, neuralVideoGuide, okiChatSuggestionChips } from "@/lib/oki-next-steps";
import { OKI_SCENARIO_CARDS } from "@/lib/oki-scenario-cards";

describe("Одобренные 6 правил обучения OKI (2026-12-21)", () => {
  it("промпт OKI содержит все 6 одобренных правил и строгий запрет увода из чата без длинного тире", () => {
    const guide = appGuideRu();
    for (const block of [OKI_APPROVED_DIALOGUE_RULES_RU, OKI_APPROVED_DIALOGUE_RULES_EN]) {
      expect(block).not.toContain("—");
      expect(block).not.toMatch(/zernio|openai|anthropic|grok/i);
    }
    expect(guide).not.toContain("—");
    expect(guide).not.toMatch(/zernio/i);
    expect(guide).toContain("Сделай ты");
    expect(guide).toContain("3-5 готовых пар");
    expect(guide).toContain("Готовые видео с телефона");
    expect(guide).toContain("сильные стороны, точки роста и 3 конкретные темы");
    expect(guide).toContain("Супер");
    expect(guide).toContain("Разбор чужого Reels по ссылке");
    expect(guide).toContain("Подписка");
  });

  it("правило 2: распознаёт уже прикреплённое видео в сообщении, истории или overlayState", () => {
    expect(hasVideoInChatContext("Сделай заголовок [video]: storage://chat-attachments/u/1.mp4")).toBe(true);
    expect(
      hasVideoInChatContext("Сделай смешной текст из 2-3 слов", [
        { role: "user", text: "Вложение: clip.mov [video]: storage://chat-attachments/u/1.mov" },
      ]),
    ).toBe(true);
    expect(hasVideoInChatContext("Напиши заголовок", [], "IMG_4886.mov")).toBe(true);
    expect(hasVideoInChatContext("Я тебе уже прикрепил видео")).toBe(true);
    expect(hasVideoInChatContext("Придумай тему для блога", [])).toBe(false);

    const rule = attachedVideoContextPromptRule("ru");
    expect(rule).toContain("3-5 готовых пар");
    expect(rule).toContain("Видео для ролика");
    expect(rule).not.toContain("—");
  });

  it("правило 3: отличает готовые видео с телефона от новой съёмки в камеру", () => {
    expect(isExistingPhoneVideosRequest("Есть обычные видео с телефона, хочу превратить в Reels")).toBe(true);
    expect(isExistingPhoneVideosRequest("У меня есть готовые видео из галереи для подложки")).toBe(true);
    expect(isExistingPhoneVideosRequest("Напиши сценарий для подкаста")).toBe(false);

    const rule = phoneVideosPromptRule("ru");
    expect(rule).toContain("1-3 исходника");
    expect(rule).toContain("разговор в камеру");
    expect(rule).not.toContain("—");
  });

  it("правило 4: при подключённом аккаунте сразу делает разбор в чате без блока подключения", () => {
    const rule = connectedAccountsPromptRule([{ platform: "instagram", username: "alex.sergeev_live" }], "ru", false);
    expect(rule).toContain("@alex.sergeev_live");
    expect(rule).toContain("сильные стороны");
    expect(rule).toContain("точки роста");
    expect(rule).toContain("3 конкретные темы");
    expect(rule).toContain("не уводи в другие разделы");
    expect(rule).not.toContain("—");
  });

  it("правило 5: после «Супер» ровно один следующий шаг и без лишних чипов-допродаж", () => {
    expect(isShortApprovalFollowUp("Супер")).toBe(true);
    expect(isShortApprovalFollowUp("Супер!")).toBe(true);
    expect(isShortApprovalFollowUp("Отлично")).toBe(true);
    expect(isShortApprovalFollowUp("Давай")).toBe(true);
    expect(isShortApprovalFollowUp("Супер, а теперь сделай 5 разных каруселей и медиаплан на месяц")).toBe(false);

    const rule = shortApprovalPromptRule("ru");
    expect(rule).toContain("РОВНО ОДИН");
    expect(rule).not.toContain("—");

    expect(okiChatSuggestionChips("ru", "Супер", { paid: true, socials: 1 })).toEqual([]);
  });

  it("правило 6: плавный фолбэк по ссылке на чужой Reels + сценарий рекомендует файл", () => {
    const fb = reelLinkFallbackPromptRule("Разбор чужого Reels: https://www.instagram.com/reel/ABC123/", "ru");
    expect(fb).toContain("через «+»");
    expect(fb).toContain("1-2 строчках");
    expect(fb).toContain("сразу соберу сценарий и подпись");
    expect(fb).not.toContain("—");
    expect(reelLinkFallbackPromptRule("https://vm.tiktok.com/ZM12345/", "ru")).toContain("1-2 строчках");
    expect(reelLinkFallbackPromptRule("Просто вопрос про нишу", "ru")).toBeNull();

    const teardown = OKI_SCENARIO_CARDS.find((c) => c.id === "reels-teardown");
    const sourceStep = teardown?.steps.find((s) => s.id === "source");
    const fileOpt = sourceStep?.options.find((o) => o.id === "file");
    const linkOpt = sourceStep?.options.find((o) => o.id === "link");
    expect(fileOpt?.recommended).toBe(true);
    expect(linkOpt?.recommended).toBeFalsy();
  });

  it("запрет увода на другие страницы кабинета: neuralVideoGuide остаётся в чате", () => {
    const ruPaid = neuralVideoGuide("ru", true);
    const enPaid = neuralVideoGuide("en", true);
    expect(ruPaid).not.toMatch(/cabinet:studio|Контент-завод|—/);
    expect(enPaid).not.toMatch(/cabinet:studio|Content factory|—/);
    // Исключение - «Подписка» для демо
    expect(neuralVideoGuide("ru", false)).toContain("cabinet:subscription");
  });

  it("правило 8 (22 дек): контент-план без ниши - один короткий вопрос без вопросов про видео и подложки", () => {
    expect(isShortContentPlanRequest("Собрать контент-план")).toBe(true);
    expect(isShortContentPlanRequest("Собери контент-план на 7 дней")).toBe(true);
    expect(isShortContentPlanRequest("Собери контент-план для моего блога про ремонт квартир")).toBe(false);

    const text = contentPlanNeedNicheText("ru");
    expect(text).toContain("Собираю тебе план на 7 дней прямо здесь. Напиши в 1 строке: о чём блог и кого хочешь привлечь?");
    expect(text).not.toContain("—");
    expect(text).not.toMatch(/подложк|видео/i);

    const rule = contentPlanNeedNichePromptRule("ru");
    expect(rule).toContain("Напиши в 1 строке");
    expect(rule).not.toContain("—");
  });

  it("правило 9 (22 дек): «Зачем подключать соцсети?» - не уходит в виджет подключения и даёт развилку", () => {
    expect(isWhyConnectSocialsQuestion("Зачем подключать соцсети?")).toBe(true);
    expect(isWhyConnectSocialsQuestion("Зачем подключать аккаунт?")).toBe(true);
    expect(isWhyConnectSocialsQuestion("Нужно ли подключать Instagram?")).toBe(true);
    expect(isWhyConnectSocialsQuestion("Подключить аккаунт")).toBe(false);

    expect(isConnectAccountQuestion("Зачем подключать аккаунт?")).toBe(false);
    expect(isConnectAccountQuestion("Подключить аккаунт")).toBe(true);

    const rule = whyConnectSocialsPromptRule("ru");
    expect(rule).toContain("без подключения тоже можно делать сценарии и ролики");
    expect(rule).toContain("Подключаем сейчас или сначала сделаем первый ролик без подключения?");
    expect(rule).not.toContain("—");
  });

  it("правила 10-12 (23 дек): загруженная подложка, юмор на серьёзную тему, компактные слайды карусели", async () => {
    expect(OKI_APPROVED_DIALOGUE_RULES_RU).toContain("Выбери номер - сразу поставлю этот текст на твою подложку");
    expect(OKI_APPROVED_DIALOGUE_RULES_RU).toContain("собрать сценарий под Reels");
    expect(OKI_APPROVED_DIALOGUE_RULES_RU).toContain("самоироничный тон");
    expect(OKI_APPROVED_DIALOGUE_RULES_RU).toContain("2-3 короткие строки");
    expect(OKI_APPROVED_DIALOGUE_RULES_EN).toContain("Pick a number - I will put this text on your backing video right away");
    expect(OKI_APPROVED_DIALOGUE_RULES_EN).toContain("self-ironic tone");
    expect(OKI_APPROVED_DIALOGUE_RULES_EN).toContain("2-3 short lines");

    const attachedRu = attachedVideoContextPromptRule("ru");
    expect(attachedRu).toContain("Выбери номер - сразу поставлю этот текст на твою подложку");
    expect(attachedRu).not.toContain("—");

    const { isLongOkiRequest } = await import("@/lib/cabinet-help.functions");
    expect(isLongOkiRequest("Сделай карусель на 10 слайдов про путешествие")).toBe(true);
    expect(isLongOkiRequest("Create a 10 slides carousel")).toBe(true);
  });
});
