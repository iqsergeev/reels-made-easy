/** Три хука под разными углами для чата OKI и последовательный диалог по реакциям. */
import { sanitizeDashes } from "./hook-text";

export type HookAngleId = "pain" | "myth" | "story";
export type HookReaction = "hit" | "miss" | "formal";

export type ChatHookItem = {
  angle: HookAngleId;
  label: string;
  text: string;
};

export type HookFollowUpAction = {
  id: "film" | "more";
  label: string;
  prompt: string;
};

const LABELS = {
  ru: { pain: "Боль", myth: "Миф", story: "История" },
  en: { pain: "Pain", myth: "Myth", story: "Story" },
} as const;

export function isHookAngleId(value: string): value is HookAngleId {
  return value === "pain" || value === "myth" || value === "story";
}

export function hookAngleLabel(angle: HookAngleId, lang: "ru" | "en"): string {
  return LABELS[lang][angle];
}

export function cleanChatHook(raw: string): string {
  return sanitizeDashes(raw.replace(/\s+/g, " ").trim()).slice(0, 120);
}

/** Всегда ровно три хука. Если модели не хватило строк, добираем углами из памяти, без выдуманных историй. */
export function ensureHookTriple(
  hooks: readonly string[],
  memory: { facts: string; voice: string; stories: string },
  lang: "ru" | "en",
): ChatHookItem[] {
  const topic = memory.facts.split("\n").map((line) => line.replace(/^[-*]\s*/, "").trim()).find(Boolean) ?? "";
  const story = memory.stories.split("\n").map((line) => line.replace(/^[-*]\s*/, "").trim()).find(Boolean) ?? "";
  const fallback =
    lang === "en"
      ? [
          topic ? `The part your people get stuck on in ${topic}` : "The part your people keep getting stuck on",
          topic ? `The myth about ${topic} that wastes their time` : "The myth that wastes your audience's time",
          story ? `What happened when ${story}` : "A real moment from your work, if you have one",
        ]
      : [
          topic ? `На чём люди застревают в теме «${topic}»` : "На чём твои люди обычно застревают",
          topic ? `Миф про «${topic}», из-за которого теряют время` : "Миф, из-за которого твоя аудитория теряет время",
          story ? `Что было, когда ${story}` : "Живой случай из твоей работы, если он есть",
        ];
  const angles: HookAngleId[] = ["pain", "myth", "story"];
  return angles.map((angle, i) => ({
    angle,
    label: hookAngleLabel(angle, lang),
    text: cleanChatHook(hooks[i] || fallback[i] || fallback[0]!),
  }));
}

export function hookReactionLine(hook: string, reaction: HookReaction, lang: "ru" | "en"): string {
  const label =
    lang === "en"
      ? reaction === "hit" ? "landed" : reaction === "miss" ? "missed" : "too formal"
      : reaction === "hit" ? "зашло" : reaction === "miss" ? "мимо" : "слишком официально";
  return lang === "en" ? `Hook reaction: "${cleanChatHook(hook)}" - ${label}.` : `Реакция на хук: «${cleanChatHook(hook)}» - ${label}.`;
}

/** Короткая реплика OKI внутри карточки хука после реакции, без нового запроса и сброса диалога. */
export function hookReactionReply(reaction: HookReaction, lang: "ru" | "en"): string {
  if (lang === "en") {
    if (reaction === "hit") {
      return "Locked this hook in. Next we can break down how to film a Reel for it right here, or draft another one in the same style.";
    }
    if (reaction === "formal") {
      return "Got it, too formal - made it simpler and more natural:";
    }
    return "Got it, missed - dropped that angle. Try this one instead:";
  }
  if (reaction === "hit") {
    return "Зафиксировал этот хук. Дальше можем прямо здесь разобрать, как снять под него ролик, или набросать ещё вариант в том же стиле.";
  }
  if (reaction === "formal") {
    return "Понял, слишком официально - сделал проще и живее:";
  }
  return "Понял, мимо - убрал этот заход. Попробуй такой вариант:";
}

/** Контекстные следующие шаги по выбранному хуку (только после «Зашло», прямо внутри чата). */
export function hookFollowUpActions(hook: string, lang: "ru" | "en"): HookFollowUpAction[] {
  const clean = cleanChatHook(hook);
  if (lang === "en") {
    return [
      {
        id: "film",
        label: "How to film a Reel for this hook",
        prompt: `Let's break down right here how to film a Reel for this hook: "${clean}"`,
      },
      {
        id: "more",
        label: "Another hook in this style",
        prompt: `Write another hook in the same style as: "${clean}"`,
      },
    ];
  }
  return [
    {
      id: "film",
      label: "Как снять ролик под этот хук",
      prompt: `Давай прямо здесь разберём, как снять ролик под этот хук: «${clean}»`,
    },
    {
      id: "more",
      label: "Ещё вариант в этом стиле",
      prompt: `Сделай ещё один хук в том же стиле: «${clean}»`,
    },
  ];
}

function normHook(text: string): string {
  return cleanChatHook(text).toLowerCase().replace(/ё/g, "е");
}

/** Запасной переписанный вариант хука для того же угла, если модель недоступна или повторилась. */
export function fallbackRewriteHook(opts: {
  angle: HookAngleId;
  hook: string;
  reaction: "miss" | "formal";
  triedHooks?: readonly string[] | undefined;
  memory?: { facts: string; voice: string; stories: string } | undefined;
  lang: "ru" | "en";
}): string {
  const topic = (opts.memory?.facts ?? "")
    .split("\n")
    .map((line) => line.replace(/^[-*]\s*/, "").trim())
    .find(Boolean) ?? "";
  const story = (opts.memory?.stories ?? "")
    .split("\n")
    .map((line) => line.replace(/^[-*]\s*/, "").trim())
    .find(Boolean) ?? "";
  const used = new Set([opts.hook, ...(opts.triedHooks ?? [])].map(normHook));

  const pools: Record<"ru" | "en", Record<HookAngleId, Record<"miss" | "formal", string[]>>> = {
    ru: {
      pain: {
        miss: [
          topic ? `Почему в теме «${topic}» почти все сливаются на первом шаге` : "Почему почти все сливаются ещё до первого результата",
          "Одна мелочь, из-за которой ты снова топчешься на месте",
          "Вот почему сил уходит много, а сдвига всё нет",
        ],
        formal: [
          topic ? `Знакомо, когда в «${topic}» делаешь всё правильно, а толку ноль?` : "Знакомо, когда делаешь вроде всё правильно, а толку ноль?",
          "Честно - вот где чаще всего теряются силы и время",
          "Если устал биться в одну и ту же стену - смотри сюда",
        ],
      },
      myth: {
        miss: [
          topic ? `Главный совет про «${topic}», который только мешает` : "Популярный совет, который на деле только тормозит",
          "Все говорят делать так - а в реальности работает ровно наоборот",
          "То, во что верят почти все, и из-за чего теряют месяцы",
        ],
        formal: [
          "Тебе наверняка говорили, что без этого никак - это неправда",
          "Хватит верить в это правило, оно давно не работает",
          "Спорим, ты тоже думал, что нужно делать именно так?",
        ],
      },
      story: {
        miss: [
          story ? `Короткий разбор: ${story}` : "Случай из практики, после которого я поменял подход",
          "Вчера разобрал одну ситуацию - и сразу стало ясно, в чём ошибка",
          "Один разговор с клиентом, который сэкономит тебе кучу времени",
        ],
        formal: [
          story ? `Расскажу коротко: ${story}` : "Слушай, недавно был случай - лучше показать на пальцах",
          "Недавно поймал себя на одной ошибке, делюсь как есть",
          "Быстрая история из жизни - без теории, сразу суть",
        ],
      },
    },
    en: {
      pain: {
        miss: [
          topic ? `Why most people stall on step one with ${topic}` : "Why most people stall before seeing any result",
          "One small habit that keeps you stuck in the same loop",
          "Why you put in the effort and still feel zero progress",
        ],
        formal: [
          "Ever feel like you do everything right and still get nowhere?",
          "Honestly - this is where most of your time leaks",
          "If you're tired of hitting the same wall, look at this",
        ],
      },
      myth: {
        miss: [
          topic ? `The common advice about ${topic} that actually slows you down` : "Popular advice that actually holds you back",
          "Everyone tells you to do it this way - the opposite works better",
          "The belief that quietly costs people months",
        ],
        formal: [
          "You've probably been told you have to do this - you don't",
          "Drop this rule, it stopped working a long time ago",
          "Bet you were told to start here too - here's what works instead",
        ],
      },
      story: {
        miss: [
          story ? `Quick breakdown: ${story}` : "One real case that changed how I do this",
          "Looked at one real example yesterday - the mistake was obvious",
          "One client moment that can save you weeks",
        ],
        formal: [
          story ? `Quick story: ${story}` : "Had a moment this week that explains it better than theory",
          "Caught myself making this mistake recently - here's the fix",
          "Real story, no fluff - here's what actually happened",
        ],
      },
    },
  };

  const primary = pools[opts.lang][opts.angle][opts.reaction];
  const secondary = pools[opts.lang][opts.angle][opts.reaction === "miss" ? "formal" : "miss"];
  for (const candidate of [...primary, ...secondary]) {
    const cleaned = cleanChatHook(candidate);
    if (!used.has(normHook(cleaned))) return cleaned;
  }
  const fallback = primary[0]!;
  return cleanChatHook(fallback);
}
