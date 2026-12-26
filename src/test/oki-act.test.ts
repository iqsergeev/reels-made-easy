import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  detectOkiAction,
  parseOkiActChoice,
  okiActSelfText,
  okiActPerformText,
  OKI_ACT_QUESTION_RU,
  isTemplateOrVisualGenRequest,
  shouldBypassOkiHookWidget,
  shouldSkipOkiActOnboardingStub,
} from "@/lib/oki-act";
import { buildOkiFromScratchPrompt, buildOkiTemplatePrompt } from "@/lib/oki-template-prompt";
import { IMAGE_TEMPLATES, VIDEO_TEMPLATES } from "@/lib/prompt-templates";
import { CAROUSEL_STYLE_TEMPLATES } from "@/lib/carousel-style-templates";
import { okiChatSuggestionChips } from "@/lib/oki-next-steps";
import { buildReadyReelSuggestions } from "@/lib/oki-ready-reel-suggestions";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { CHANGELOG } from "@/lib/changelog";

describe("parseOkiActChoice", () => {
  it("принимает кнопки и голосовые формулировки", () => {
    expect(parseOkiActChoice("Сделаю сам")).toBe("self");
    expect(parseOkiActChoice("сам")).toBe("self");
    expect(parseOkiActChoice("Сделай ты")).toBe("oki");
    expect(parseOkiActChoice("сделай за меня")).toBe("oki");
    expect(parseOkiActChoice("I'll do it")).toBe("self");
    expect(parseOkiActChoice("You do it")).toBe("oki");
    expect(parseOkiActChoice("Привет")).toBeNull();
  });
});

describe("detectOkiAction", () => {
  it("ловит просьбу сделать, но не вопрос «что первым»", () => {
    expect(detectOkiAction("Напиши мне хуки")).toBe("hooks");
    expect(detectOkiAction("Собери ролики из подложек")).toBe("collect");
    expect(detectOkiAction("Опубликуй ролики")).toBe("publish");
    expect(detectOkiAction("Пройди за меня память")).toBe("unpack");
    expect(detectOkiAction("Привет, OKI, что мне сделать первым?")).toBeNull();
    expect(detectOkiAction("Как загрузить подложки?")).toBeNull();
  });
});

describe("тексты шагов", () => {
  it("на «ты», короткое тире, без сторонних сервисов", () => {
    const banned = /zernio|elevenlabs|openai|whisper|lovable|supabase|chatgpt|\bAPI\b|\bИИ\b|\bAI\b|[—–]/i;
    for (const kind of ["hooks", "collect", "publish", "unpack", "generic"] as const) {
      for (const lang of ["ru", "en"] as const) {
        const self = okiActSelfText(kind, lang);
        const oki = okiActPerformText(kind, lang);
        expect(self).not.toMatch(banned);
        expect(oki).not.toMatch(banned);
        if (lang === "ru") {
          expect(self).not.toMatch(/\bвы\b|\bвам\b|\bвас\b|\bваш/i);
          expect(oki).not.toMatch(/\bвы\b|\bвам\b|\bвас\b|\bваш/i);
        }
      }
    }
    expect(OKI_ACT_QUESTION_RU).toBe("Хочешь сделать сам, или сделать мне?");
    expect(ru.okiAct.self).toBe("Сделаю сам");
    expect(ru.okiAct.oki).toBe("Сделай ты");
    expect(ru.settings.okiActWithoutAsking).toBe("Делать без спроса");
    expect(en.settings.okiActWithoutAsking).toBe("Act without asking");
    for (const v of Object.values(ru.okiAct)) {
      expect(v).not.toMatch(/[—–]/);
    }
  });
});

describe("история и миграция", () => {
  it("в кабинете есть запись 1.259 без сторонних сервисов", () => {
    const latest = CHANGELOG.find((e) => e.version === "1.259");
    expect(latest).toBeTruthy();
    const lines = [...(latest?.bullets.ru ?? []), ...(latest?.bullets.en ?? [])].join(" ");
    expect(lines).not.toMatch(/elevenlabs|zernio|openai|whisper|\bAPI\b|\bИИ\b|\bAI\b/i);
  });

  it("миграция добавляет колонку и функцию без доступа authenticated к прямому update", () => {
    const sql = readFileSync("drizzle/migrations/0066_oki_act_without_asking.sql", "utf8");
    expect(sql).toContain("oki_act_without_asking");
    expect(sql).toContain("NOT NULL DEFAULT false");
    expect(sql).toContain("set_profile_oki_act_without_asking");
    expect(sql).toContain("GRANT EXECUTE");
  });
});

describe("готовый ролик, описание, CTA и «Сделай ты»", () => {
  it("ни один чип ReadyReelNextSteps не триггерит «Хочешь сделать сам, или сделать мне?»", () => {
    for (const lang of ["ru", "en"] as const) {
      for (const planned of [false, true]) {
        for (const hookText of [undefined, "Почему 90% Reels не досматривают до 3-й секунды"]) {
          const suggestions = buildReadyReelSuggestions({ lang, planned, hookText, canOpenMediaPlan: true });
          for (const s of suggestions) {
            if (s.kind !== "prompt") continue;
            expect(detectOkiAction(s.prompt), s.prompt).toBeNull();
            expect(shouldBypassOkiHookWidget(s.prompt), s.prompt).toBe(true);
          }
        }
      }
    }
  });

  it("запросы на описание, подпись, CTA, другой хук и продолжение темы не триггерят ask_act", () => {
    const cases = [
      "Напиши описание и призыв к действию для этого готового ролика",
      "Напиши описание и призыв к действию для готового ролика с хуком: «Утро без кофе»",
      "Напиши описание к ролику",
      "Напиши подпись и CTA для видео",
      "Сделай вариант с другим хуком",
      "Предложи 3 других хука для нового варианта этого ролика",
      "Предложи идею и хук для следующего ролика на эту же тему",
      "Ещё ролик на эту тему",
      "Собери контент-план на неделю с учётом этого ролика в медиаплане",
      "Write a caption and call to action for this finished reel",
    ];
    for (const q of cases) {
      expect(detectOkiAction(q), q).toBeNull();
      expect(shouldBypassOkiHookWidget(q), q).toBe(true);
    }
  });

  it("shouldSkipOkiActOnboardingStub пропускает заглушку «Сделай ты» после запроса описания или когда ролик уже создан", () => {
    // 1. После запроса на описание к готовому ролику
    expect(
      shouldSkipOkiActOnboardingStub({
        pendingAction: "collect",
        pendingUserText: "Напиши описание и призыв к действию для этого готового ролика",
        history: [
          { role: "user", text: "Напиши описание и призыв к действию для этого готового ролика" },
          { role: "assistant", text: OKI_ACT_QUESTION_RU },
        ],
      }),
    ).toBe(true);

    // 2. В чате уже есть созданный ролик (workshopDraftId)
    expect(
      shouldSkipOkiActOnboardingStub({
        pendingAction: "collect",
        pendingUserText: "Собери ролик",
        hasWorkshopReel: true,
        history: [
          { role: "user", text: "Собери ролик" },
          { role: "assistant", text: OKI_ACT_QUESTION_RU },
        ],
      }),
    ).toBe(true);

    // 3. В чате активный overlayState с готовым роликом
    expect(
      shouldSkipOkiActOnboardingStub({
        pendingAction: "collect",
        pendingUserText: "Собери ролик",
        overlayState: { stage: "done", videoName: "IMG_4886.mov", selectedHeadline: "Хук" },
      }),
    ).toBe(true);

    // 4. Устаревший ask_act из другого чата (последний ответ ассистента в этом чате другой)
    expect(
      shouldSkipOkiActOnboardingStub({
        pendingAction: "collect",
        pendingUserText: "Собери ролики из подложек",
        history: [
          { role: "user", text: "Напиши описание" },
          { role: "assistant", text: "Вот черновик описания. Доработать под Instagram?" },
        ],
      }),
    ).toBe(true);

    // 5. Чистый стартовый онбординг без роликов - заглушка по-прежнему работает
    expect(
      shouldSkipOkiActOnboardingStub({
        pendingAction: "collect",
        pendingUserText: "Собери ролики из подложек",
        hasWorkshopReel: false,
        history: [
          { role: "user", text: "Собери ролики из подложек" },
          { role: "assistant", text: OKI_ACT_QUESTION_RU },
        ],
      }),
    ).toBe(false);
  });
});

describe("видео-, фото- и карусельные шаблоны в чате OKI не триггерят онбординг", () => {
  it("ни один шаблон из каталога не вызывает «Хочешь сделать сам, или сделать мне?» и общие чипы", () => {
    for (const lang of ["ru", "en"] as const) {
      for (const tpl of VIDEO_TEMPLATES) {
        const prompt = buildOkiTemplatePrompt({ kind: "neural", template: tpl }, lang);
        expect(isTemplateOrVisualGenRequest(prompt), `video:${tpl.id}:${lang}`).toBe(true);
        expect(detectOkiAction(prompt), `video:${tpl.id}:${lang}`).toBeNull();
        expect(shouldBypassOkiHookWidget(prompt), `video:${tpl.id}:${lang}`).toBe(true);
      }
      for (const tpl of IMAGE_TEMPLATES) {
        const prompt = buildOkiTemplatePrompt({ kind: "images", template: tpl }, lang);
        expect(isTemplateOrVisualGenRequest(prompt), `image:${tpl.id}:${lang}`).toBe(true);
        expect(detectOkiAction(prompt), `image:${tpl.id}:${lang}`).toBeNull();
        expect(shouldBypassOkiHookWidget(prompt), `image:${tpl.id}:${lang}`).toBe(true);
      }
      for (const tpl of CAROUSEL_STYLE_TEMPLATES) {
        const prompt = buildOkiTemplatePrompt({ kind: "carousels", template: tpl }, lang);
        expect(detectOkiAction(prompt), `carousel:${tpl.id}:${lang}`).toBeNull();
        expect(shouldBypassOkiHookWidget(prompt), `carousel:${tpl.id}:${lang}`).toBe(true);
      }
      for (const kind of ["neural", "images", "carousels"] as const) {
        const scratch = buildOkiFromScratchPrompt(kind, lang);
        expect(detectOkiAction(scratch), `scratch:${kind}:${lang}`).toBeNull();
        expect(shouldBypassOkiHookWidget(scratch), `scratch:${kind}:${lang}`).toBe(true);
      }
    }

    const comic = VIDEO_TEMPLATES.find((t) => t.id === "comic-book")!;
    const comicPrompt = buildOkiTemplatePrompt({ kind: "neural", template: comic }, "ru");
    expect(
      okiChatSuggestionChips("ru", comicPrompt, {
        lastAnswer: "Отличный выбор - шаблон «Комикс». Прикрепи своё фото через «+» прямо здесь в чате.",
      }),
    ).toEqual([]);
  });

  it("«Сделай ты» в треде после выбора шаблона «Комикс» пропускает стартовую онбординг-заглушку", () => {
    const comic = VIDEO_TEMPLATES.find((t) => t.id === "comic-book")!;
    const comicPrompt = buildOkiTemplatePrompt({ kind: "neural", template: comic }, "ru");
    expect(
      shouldSkipOkiActOnboardingStub({
        pendingAction: "collect",
        pendingUserText: comicPrompt,
        hasWorkshopReel: false,
        history: [
          { role: "user", text: comicPrompt },
          { role: "assistant", text: OKI_ACT_QUESTION_RU },
        ],
      }),
    ).toBe(true);
  });
});
