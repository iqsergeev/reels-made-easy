import type { HubTemplateKind, ProductionTemplatePick } from "@/components/cabinet/ProductionTemplateHub";

/** Какой пошаговый сценарий OKI запускать по кнопке «Создать с нуля» для витрины шаблонов. */
export const OKI_TEMPLATE_SCENARIO_ID: Partial<Record<HubTemplateKind, string>> = {
  neural: "neural-video",
  carousels: "carousel",
};

/**
 * Переводит подсказку слотов из панели «Мой контент» («Первый кадр», «Сгенерировать»)
 * в формулировку для чата OKI (прикрепление через «+» прямо в чате).
 */
export function adaptTemplateInputHintForChat(hint: string, lang: "ru" | "en"): string {
  const trimmed = hint.trim().replace(/[—–]/g, "-");
  if (!trimmed) return "";
  if (lang === "en") {
    return trimmed
      .replace(/\bto\s+[«"']First frame[»"']\s+and\s+end\s+image\s+to\s+[«"']Last frame[»"']/gi, "and end image via «+» right here in chat")
      .replace(/\bto\s+[«"']First frame[»"']\s+and\s+optional\s+voice\s+to\s+[«"']Audio[»"']\s*-\s*or\s+generate\s+with\s+built-in\s+sound/gi, "via «+» right here in chat (and optional voice, or use built-in sound)")
      .replace(/\bto\s+[«"']First frame[»"']\s+and\s+(?:press|click)\s+[«"']Generate[»"']/gi, "via «+» right here in chat")
      .replace(/\bto\s+[«"']?First frame[»"']?/gi, "via «+» right here in chat")
      .replace(/\bas\s+(?:the\s+)?first\s+frame\b/gi, "via «+» right here in chat")
      .replace(/\bto\s+[«"']?Last frame[»"']?/gi, "via «+» in chat")
      .replace(/\s+and\s+(?:press|click)\s+[«"']Generate[»"']/gi, "")
      .replace(/^Upload\s+/i, "Attach ")
      .replace(/\s{2,}/g, " ")
      .trim();
  }
  return trimmed
    .replace(/в\s+[«"']Первый кадр[»"']\s+и\s+конечный\s+в\s+[«"']Последний кадр[»"']/gi, "и конечный кадр через «+» прямо здесь в чате")
    .replace(/в\s+[«"']Первый кадр[»"']\s+и\s+при\s+желании\s+голос\s+в\s+[«"']Аудио[»"']\s*-\s*или\s+запусти\s+со\s+встроенным\s+звуком/gi, "через «+» прямо здесь в чате (и при желании голос, либо сделаем со встроенным звуком)")
    .replace(/в\s+[«"']Первый кадр[»"']\s+и\s+нажми\s+[«"']Сгенерировать[»"']/gi, "через «+» прямо здесь в чате")
    .replace(/в\s+[«"']?Первый кадр[»"']?/gi, "через «+» прямо здесь в чате")
    .replace(/как\s+первый\s+кадр/gi, "через «+» прямо здесь в чате")
    .replace(/в\s+[«"']?Последний кадр[»"']?/gi, "через «+» в чате")
    .replace(/\s+и\s+нажми\s+[«"']Сгенерировать[»"']/gi, "")
    .replace(/^Загрузи\s+/i, "Прикрепи ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Собирает стартовый запрос в чат OKI при выборе шаблона «Хочу такое же». */
export function buildOkiTemplatePrompt(pick: ProductionTemplatePick, lang: "ru" | "en"): string {
  const title = pick.template.title[lang];
  const prompt = pick.template.prompt[lang];
  const aspect = pick.template.aspect;

  if (pick.kind === "neural") {
    const rawHint = pick.template.inputHint?.[lang];
    const hint = rawHint ? adaptTemplateInputHintForChat(rawHint, lang) : "";
    const extra = hint ? (lang === "en" ? `\nWhat to attach: ${hint}` : `\nЧто прикрепить: ${hint}`) : "";
    return lang === "en"
      ? `I want to create an AI video using the "${title}" template (${aspect}).\nScene: ${prompt}${extra}\nAdapt this idea to my niche and help me make the video with this template right here in chat.`
      : `Хочу сделать видео с нейросетями по шаблону «${title}» (${aspect}).\nСцена: ${prompt}${extra}\nАдаптируй идею под мою нишу и помоги сделать ролик по этому шаблону прямо здесь в чате.`;
  }

  if (pick.kind === "carousels") {
    return lang === "en"
      ? `I want to build a carousel in the "${title}" style (${aspect}).\nStyle: ${prompt}\nSuggest a topic for my niche and draft the slides right here in chat.`
      : `Хочу собрать карусель в стиле «${title}» (${aspect}).\nСтиль: ${prompt}\nПодбери тему под мою нишу и распиши слайды прямо здесь в чате.`;
  }

  const rawHint = pick.template.inputHint?.[lang];
  const hint = rawHint ? adaptTemplateInputHintForChat(rawHint, lang) : "";
  const extra = hint ? (lang === "en" ? `\nWhat to attach: ${hint}` : `\nЧто прикрепить: ${hint}`) : "";
  return lang === "en"
    ? `I want to create an image using the "${title}" template (${aspect}).\nStyle: ${prompt}${extra}\nAdapt it to my niche and help me create the photo with this template right here in chat.`
    : `Хочу сделать картинку по шаблону «${title}» (${aspect}).\nСтиль: ${prompt}${extra}\nАдаптируй под мою нишу и помоги сделать фото по этому шаблону прямо здесь в чате.`;
}

/** Стартовый запрос в чат OKI, если для формата нет отдельного пошагового сценария. */
export function buildOkiFromScratchPrompt(kind: HubTemplateKind, lang: "ru" | "en"): string {
  if (kind === "images") {
    return lang === "en"
      ? "I want to create an image for a post from scratch. Help me pick the idea, headline, and visual style right here in chat."
      : "Хочу создать картинку для поста с нуля. Помоги выбрать идею, заголовок и визуальный стиль прямо здесь в чате.";
  }
  if (kind === "carousels") {
    return lang === "en"
      ? "I want to create a carousel from scratch. Help me pick the topic, structure, and slide copy right here in chat."
      : "Хочу создать карусель с нуля. Помоги выбрать тему, структуру и текст слайдов прямо здесь в чате.";
  }
  return lang === "en"
    ? "I want to create an AI video from scratch. Help me build the scene and prompt right here in chat."
    : "Хочу создать видео с нейросетями с нуля. Помоги собрать сцену и промпт прямо здесь в чате.";
}
