import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  detectOkiAction,
  hasNoContentCreationDirective,
  isFullTextContentRequest,
  shouldBypassOkiHookWidget,
} from "@/lib/oki-act";
import { okiChatSuggestionChips } from "@/lib/oki-next-steps";
import {
  buildOkiHumanWritingPrompt,
  OKI_FULL_TASK_EXECUTION_RULE_EN,
  OKI_FULL_TASK_EXECUTION_RULE_RU,
} from "@/lib/oki-human-writing";
import { OKI_CHAT_MAX_OUTPUT_TOKENS } from "@/lib/cabinet-help.server";

const KOSTYA_REQUEST =
  "Напиши 3 полноценные публикации: 1) мемную про выгорание предпринимателя в понедельник утром, 2) личную про то, как я перестал всё контролировать в команде, 3) полезную про 3 ошибки в заголовках Reels. К каждой публикации напиши по 3 заголовка для обложки Reels. Важно: не запускай создание контента, просто напиши текстом в этом чате.";

describe("OKI routing: публикации и многосоставные задачи не перехватываются виджетом 3 хуков", () => {
  it("дословно воспроизводит запрос Кости: hook-triple не срабатывает и виджет чипов скрыт", () => {
    expect(hasNoContentCreationDirective(KOSTYA_REQUEST)).toBe(true);
    expect(isFullTextContentRequest(KOSTYA_REQUEST)).toBe(true);
    expect(shouldBypassOkiHookWidget(KOSTYA_REQUEST)).toBe(true);
    expect(detectOkiAction(KOSTYA_REQUEST)).toBeNull();

    const chips = okiChatSuggestionChips("ru", KOSTYA_REQUEST, {
      lastAnswer: "Вот 3 публикации и по 3 заголовка для обложки Reels к каждой.",
      paid: true,
      socials: 1,
      hasInstagram: true,
    });
    expect(chips).toEqual([]);
  });

  it("не перехватывает запросы на посты, сценарии, статьи, карусели и разбор даже с просьбой дать хуки/заголовки", () => {
    const cases = [
      "Напиши 3 публикации (мемную, личную и полезную) и по 3 заголовка к каждой",
      "Напиши пост про ошибки в контенте и придумай к нему 3 хука для обложки Reels",
      "Сделай сценарий ролика и 3 заголовка для обложки",
      "Напиши текст карусели про продажи и подбери хук на первый слайд",
      "Сделай разбор моей темы и напиши заголовки для Reels",
      "Напиши 2 статьи и заголовки к ним, без создания контента",
      "Просто напиши текстом 3 варианта заголовков без кнопок и виджетов",
    ];
    for (const q of cases) {
      expect(shouldBypassOkiHookWidget(q), q).toBe(true);
      expect(detectOkiAction(q), q).toBeNull();
    }
  });

  it("блокирует чипы запуска создания контента при любом явном запрете", () => {
    const forbidden = [
      "Напиши 3 идеи, не запускай создание контента",
      "Дай 3 заголовка без создания контента",
      "Не собирай видео, просто напиши текстом",
      "Ответь текстом без виджетов и без кнопок",
    ];
    for (const q of forbidden) {
      expect(hasNoContentCreationDirective(q), q).toBe(true);
      expect(
        okiChatSuggestionChips("ru", q, {
          lastAnswer: "Готово, вот варианты.",
          paid: true,
        }),
        q,
      ).toEqual([]);
    }
  });

  it("сохраняет штатную работу прямых коротких запросов на хуки и действия", () => {
    expect(shouldBypassOkiHookWidget("Напиши мне хуки")).toBe(false);
    expect(detectOkiAction("Напиши мне хуки")).toBe("hooks");
    expect(detectOkiAction("Подбери 3 хука")).toBe("hooks");
    expect(detectOkiAction("Собери ролики из подложек")).toBe("collect");
    expect(detectOkiAction("Опубликуй ролики")).toBe("publish");
    expect(detectOkiAction("Пройди за меня память")).toBe("unpack");
  });

  it("включает правило выполнения многосоставной задачи целиком в промпт и обучающий файл", () => {
    const ruPrompt = buildOkiHumanWritingPrompt({ lang: "ru" });
    const enPrompt = buildOkiHumanWritingPrompt({ lang: "en" });
    expect(ruPrompt).toContain(OKI_FULL_TASK_EXECUTION_RULE_RU);
    expect(enPrompt).toContain(OKI_FULL_TASK_EXECUTION_RULE_EN);
    expect(OKI_CHAT_MAX_OUTPUT_TOKENS).toBeGreaterThanOrEqual(2000);

    const fnSource = readFileSync("src/lib/cabinet-help.functions.ts", "utf8");
    expect(fnSource).toContain("shouldBypassOkiHookWidget(data.question)");
    expect(fnSource).toContain("hasNoContentCreationDirective(data.question)");

    const srvSource = readFileSync("src/lib/cabinet-help.server.ts", "utf8");
    expect(srvSource).toContain("Боль / Миф / История");

    const learningDoc = readFileSync("docs/oki-learning/natural-human-writing-standard.md", "utf8");
    expect(learningDoc).toContain("понять задачу целиком -> выполнить все части целиком");
  });
});
