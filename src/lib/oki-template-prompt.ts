import type { HubTemplateKind, ProductionTemplatePick } from "@/components/cabinet/ProductionTemplateHub";

/** Какой пошаговый сценарий OKI запускать по кнопке «Создать с нуля» для витрины шаблонов. */
export const OKI_TEMPLATE_SCENARIO_ID: Partial<Record<HubTemplateKind, string>> = {
  neural: "neural-video",
  carousels: "carousel",
};

/** Собирает стартовый запрос в чат OKI при выборе шаблона «Хочу такое же». */
export function buildOkiTemplatePrompt(pick: ProductionTemplatePick, lang: "ru" | "en"): string {
  const title = pick.template.title[lang];
  const prompt = pick.template.prompt[lang];
  const aspect = pick.template.aspect;

  if (pick.kind === "neural") {
    const hint = pick.template.inputHint?.[lang];
    const extra = hint ? (lang === "en" ? `\nInputs: ${hint}` : `\nЧто загрузить: ${hint}`) : "";
    return lang === "en"
      ? `I want to create an AI video using the "${title}" template (${aspect}).\nScene: ${prompt}${extra}\nAdapt this idea to my niche and help me build the video right here in chat.`
      : `Хочу сделать видео с нейросетями по шаблону «${title}» (${aspect}).\nСцена: ${prompt}${extra}\nАдаптируй идею под мою нишу и помоги собрать ролик прямо здесь в чате.`;
  }

  if (pick.kind === "carousels") {
    return lang === "en"
      ? `I want to build a carousel in the "${title}" style (${aspect}).\nStyle: ${prompt}\nSuggest a topic for my niche and draft the slides right here in chat.`
      : `Хочу собрать карусель в стиле «${title}» (${aspect}).\nСтиль: ${prompt}\nПодбери тему под мою нишу и распиши слайды прямо здесь в чате.`;
  }

  return lang === "en"
    ? `I want to create an image using the "${title}" template (${aspect}).\nStyle: ${prompt}\nAdapt it to my niche and prepare a ready prompt right here in chat.`
    : `Хочу сделать картинку по шаблону «${title}» (${aspect}).\nСтиль: ${prompt}\nАдаптируй под мою нишу и подготовь готовый промпт прямо здесь в чате.`;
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
