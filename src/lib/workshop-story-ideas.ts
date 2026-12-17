/** Ready, editable examples for an owned backing without an eligible text source.
 * No filename parsing, vision, model, assumed audience or invented client facts. */
export const WORKSHOP_STORY_IDEAS = ["one-clip", "small-detail", "better-question"] as const;
export type WorkshopStoryIdea = (typeof WORKSHOP_STORY_IDEAS)[number];
type Language = "ru" | "en";
type Example = { label: string; paragraphs: readonly [string, string, string]; caption: string };

const ideas: Record<Language, Record<WorkshopStoryIdea, Example>> = {
  ru: {
    "one-clip": {
      label: "Ролик без пересъёмки",
      paragraphs: [
        "Представь: есть видео, но кажется, что для Reels придётся снимать заново. А если начать с того, что уже есть?",
        "Вместо пересъёмки выбери одну мысль, которую можно показать этим кадром.",
        "И вдруг главная работа не в съёмке: это первые слова на экране...",
      ],
      caption: "Не знаешь, с чего начать Reels? Возьми одно видео и попробуй не пересказывать всё, что происходит в кадре. Напиши одну короткую мысль, ради которой стоит досмотреть. В конце ответь на неё в описании.\n\nПроверка: если убрать первые слова, зрителю всё ещё понятно, зачем смотреть? Если нет, начни именно с них.",
    },
    "small-detail": {
      label: "Деталь, которую замечаешь не сразу",
      paragraphs: [
        "Представь: ты смотришь на один и тот же кадр дважды. В первый раз просто пролистываешь, а во второй ищешь одну деталь.",
        "Попроси заметить не всё сразу, а что-то одно, что действительно видно.",
        "Кадр остаётся тем же, а вопрос меняет то, куда смотрит зритель...",
      ],
      caption: "Иногда ролику не нужен ещё один эффект. Можно помочь зрителю заметить деталь, которая действительно есть в видео. Выбери её сам, подскажи, куда смотреть, а в конце объясни, почему остановил внимание именно на ней.\n\nЕсли деталь не видна, не обещай её в заголовке. Выбери другое начало.",
    },
    "better-question": {
      label: "Вопрос вместо общего заголовка",
      paragraphs: [
        "Представь: у ролика уже есть кадр, но первые слова звучат так, что их можно поставить вообще под любым видео.",
        "Замени общий заголовок одним вопросом, на который можешь ответить.",
        "Тогда у зрителя есть причина дочитать: ему обещали не тему, а ответ...",
      ],
      caption: "Проверь первый текст на экране. Если он подходит под любое видео, сузь мысль до одного вопроса. Не обещай громкий результат: дай ответ, который реально помещается в пару фраз.\n\nПопробуй сказать этот ответ вслух. Если приходится долго объяснять, разбей его на два отдельных ролика.",
    },
  },
  en: {
    "one-clip": {
      label: "Make a Reel without reshooting",
      paragraphs: [
        "Imagine you already have some footage, but you're about to shoot it all over again just to make a Reel.",
        "Before reshooting, pick one idea the footage can help you show.",
        "The missing piece isn't necessarily new footage. It might be the first line...",
      ],
      caption: "Start with a clip you already have. Instead of describing everything on screen, write one line that gives people a reason to keep watching. Deliver on that line in the caption.\n\nQuick check: if you remove the first line, is it still clear why someone should watch? If not, that's where to start.",
    },
    "small-detail": {
      label: "A detail you don't spot at first",
      paragraphs: [
        "Imagine watching the same shot twice. You scroll past it the first time. The second time, you know what to look for.",
        "Point viewers toward one detail that is actually visible.",
        "The shot stays the same, but now the viewer is looking somewhere different...",
      ],
      caption: "You don't always need another effect. Pick a detail that's really visible, show people where to look, and tell them why it matters.\n\nIf it isn't actually visible, don't promise it in the headline. Choose a different opening.",
    },
    "better-question": {
      label: "Ask a question instead of naming a topic",
      paragraphs: [
        "Imagine the first line of your Reel sounds fine, but you realise it could sit on top of almost any clip.",
        "Replace that broad headline with one question you can answer.",
        "Now the viewer has a reason to read on: they're waiting for an answer...",
      ],
      caption: "Look at the first line on screen. If it could fit any video, narrow it down to a single question. Skip the big promise and give an answer that actually fits in a couple of sentences.\n\nSay it out loud. If it takes too long, split it into two Reels.",
    },
  },
};

export function workshopStoryIdea(idea: WorkshopStoryIdea, lang: Language): Example {
  return ideas[lang][idea];
}

export function rotateWorkshopStoryIdea(idea: WorkshopStoryIdea, offset: number): WorkshopStoryIdea {
  return WORKSHOP_STORY_IDEAS[(WORKSHOP_STORY_IDEAS.indexOf(idea) + offset) % WORKSHOP_STORY_IDEAS.length]!;
}
