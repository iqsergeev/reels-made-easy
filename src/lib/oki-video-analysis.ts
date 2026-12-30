/**
 * Правила и распознавание намерений для анализа загруженных видео в чате OKI.
 * Чистые функции без сетевых и Node-зависимостей - можно использовать и в клиенте, и на сервере.
 */

import { isVideoStylingRequest } from "./oki-approved-rules";

import {
  OKI_CONTENT_TYPE_RULES_EN,
  OKI_CONTENT_TYPE_RULES_RU,
  OKI_REEL_HOOKS_MODULE_EN,
  OKI_REEL_HOOKS_MODULE_RU,
  OKI_SELF_CHECK_CHECKLIST_EN,
  OKI_SELF_CHECK_CHECKLIST_RU,
  buildOkiStorytellingPrompt,
} from "./oki-human-writing";

const ANALYSIS_ONLY_RE =
  /не\s+собира|пока\s+не\s+собира|без\s+сборк|до\s+согласован|не\s+делай\s+сборк|не\s+рендер|только\s+анализ|проанализир|разбери\s+(?:все|эти|мои|ролик|видео)|сравни(?:ть)?\s+(?:все|эти|мои|ролик|видео)?|выбер[иь]\s+лучш|какое\s+(?:видео|из\s+них)\s+лучш|оцени\s+(?:все|эти|мои|ролик|видео)|don't\s+build|do\s+not\s+build|don't\s+render|analy[sz]e\s+only|before\s+building|without\s+building|compare\s+(?:all|these|the)\s+videos|pick\s+the\s+best/i;

/**
 * Пользователь просит анализ/сравнение видео или прямо просит не собирать до согласования.
 * В этом случае нельзя запускать сборку и показывать кнопку «Собрать».
 */
export function isVideoAnalysisOnlyRequest(request: string): boolean {
  const clean = request.trim();
  if (!clean) return false;
  return ANALYSIS_ONLY_RE.test(clean);
}

/**
 * Нужно ли отправить видео-вложения на ИИ-анализ в чат OKI вместо мгновенного открытия карточки сборки.
 * - При 2+ видео всегда анализируем все ролики, сравниваем и обосновываем выбор.
 * - При запросе анализа / «не собирай» / «до согласования» тоже остаёмся на этапе анализа и идеи.
 */
export function shouldRouteVideosToOkiAnalysis(request: string, videoCount: number): boolean {
  if (videoCount <= 0) return false;
  if (videoCount > 1) return true;
  return isVideoAnalysisOnlyRequest(request) || isVideoStylingRequest(request);
}

/** Жёсткое правило против выдуманных фактов в ответах, хуках и сценариях OKI. */
export const OKI_NO_INVENTED_FACTS_RULE_RU =
  "ЗАПРЕТ НА ВЫДУМАННЫЕ ФАКТЫ (критично): никогда не выдумывай биографию пользователя, сроки, эксперименты («делаю каждый день», «попробовал неделю подряд», «три года назад»), личные результаты, цифры или чужие слова и мнения («все говорили мне...»). Опирайся только на то, что реально есть в видео, профиле, памяти или сообщении пользователя. Если данных или контекста не хватает - честно уточни у пользователя, а не додумывай.";

export const OKI_NO_INVENTED_FACTS_RULE_EN =
  "STRICT ANTI-HALLUCINATION RULE: never invent biographical facts, timelines, experiments (e.g. 'tried it for a week', 'every day'), personal results, numbers, or other people's quotes/opinions. Ground every hook and script strictly in confirmed video content, profile, memory, or user message. If details are missing, ask the user instead of fabricating.";

/** Правило анализа одного или нескольких загруженных видео в чате OKI. */
export function okiVideoAnalysisPromptRule(videoCount: number, analysisOnly: boolean, lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    const parts = [
      videoCount > 1
        ? `The user uploaded ${videoCount} videos. You MUST inspect and analyze EVERY uploaded video (Video 1 through Video ${videoCount}) - never skip any video and never pick one at random.`
        : "The user uploaded a video. Analyze what is actually visible in its frames.",
      videoCount > 1
        ? "Structure: briefly describe EACH video based only on what is actually visible in its frames (setting, action, framing, energy), compare them, and clearly justify why one specific video fits best for Reels."
        : "Briefly describe what is actually visible in the video frames and suggest a concrete Reels angle.",
      "Ground all hooks, scripts, and Reels ideas strictly in what is actually happening in the chosen video and the user's confirmed niche/context. Never use empty generic templates or clichés.",
      OKI_NO_INVENTED_FACTS_RULE_EN,
      OKI_REEL_HOOKS_MODULE_EN,
      OKI_CONTENT_TYPE_RULES_EN,
      buildOkiStorytellingPrompt({ lang: "en", format: "reel_script", compact: true }),
      OKI_SELF_CHECK_CHECKLIST_EN,
      analysisOnly
        ? "STAGING RULE: the user asked for analysis/ideas only or asked not to assemble before approval. Stay strictly in the analysis and idea stage - do NOT claim you started building or rendering the video; ask for confirmation before moving to assembly."
        : "Keep everything inside this OKI chat - never send the user to other cabinet pages.",
    ];
    return parts.join("\n");
  }
  const parts = [
    videoCount > 1
      ? `Пользователь загрузил ${videoCount} видео. Ты ОБЯЗАН разобрать КАЖДОЕ загруженное видео (Видео 1 - Видео ${videoCount}) - нельзя пропускать ролики или выбирать один наугад.`
      : "Пользователь загрузил видео. Разбери то, что реально видно на кадрах этого ролика.",
    videoCount > 1
      ? "Формат разбора: кратко опиши КАЖДОЕ видео (только по тому, что реально видно в кадре: локация, действие, план, динамика), затем сравни их и чётко обоснуй, почему именно выбранное видео лучше всего подходит для Reels."
      : "Кратко опиши, что реально видно в кадре, и предложи конкретную идею для Reels.",
    "Хуки, идею и сценарий строй строго по реальному содержанию выбранного видео и подтверждённому контексту/нише пользователя. Запрещены пустые шаблоны и клише вроде «то, что я делаю каждый день».",
    OKI_NO_INVENTED_FACTS_RULE_RU,
    OKI_REEL_HOOKS_MODULE_RU,
    OKI_CONTENT_TYPE_RULES_RU,
    buildOkiStorytellingPrompt({ lang: "ru", format: "reel_script", compact: true }),
    OKI_SELF_CHECK_CHECKLIST_RU,
    analysisOnly
      ? "ЭТАПНОСТЬ: пользователь попросил только анализ/идею или прямо запретил сборку до согласования («не собирай»). Оставайся строго на этапе анализа и идеи - НЕ пиши, что сборка запущена, и НЕ переходи к сборке видео, пока пользователь сам не подтвердит."
      : "Всё делай прямо в чате OKI - не отправляй пользователя в другие разделы кабинета.",
  ];
  return parts.join("\n");
}
