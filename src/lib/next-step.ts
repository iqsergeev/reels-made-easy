/**
 * Проактивный помощник: после каждого ответа - следующее конкретное задание по состоянию аккаунта.
 * Общий для чата на сайте и бота @x_reels_bot. Никаких «чем помочь» - помощник всегда ведёт сам.
 */

export type AccountFacts = {
  /** Экспресс- или полная распаковка пройдена. */
  unpacked: boolean;
  /** В распаковке уже есть ответы. */
  started: boolean;
  free: boolean;
  backings: number;
  reels: number;
  socials: number;
  autopilot: boolean;
  /** Автопилот открыт: распаковка, первые ролики и этап оплаты пройдены (autopilot_unlocked). Пока нет - его не предлагаем. */
  autopilotUnlocked: boolean;
  /** Ролики в графике (ещё не вышли). */
  planned: number;
  published: number;
};

export type NextStepId =
  | "unpack_start"
  | "unpack_continue"
  | "backings"
  | "first_reel"
  | "socials"
  | "schedule"
  | "autopilot"
  | "fill_week"
  | "stats"
  | "fresh_backings";

export type NextStep = { id: NextStepId; text: string };

/** Первое сообщение распаковки (сайт и бот), дальше идёт первый вопрос. */
export const UNPACK_INTRO =
  "Смотри, нам надо сейчас первым делом пройти распаковку, чтобы определить, какие хуки будем добавлять на твои видео. Действуем так: я задаю короткие вопросы по одному - ты отвечаешь своими словами или жмёшь готовый вариант. Потом я определю твоё направление и подготовлю заголовки, хуки и сценарии под тебя. Начинаем с первого вопроса.";

export const UNPACK_INTRO_FREE =
  "Смотри, тебе первым делом нужно пройти экспресс-распаковку - так я пойму, какие хуки и заголовки делать для твоих видео.\n\nДействуем так. Сначала напиши в двух словах, чем занимаешься: я определю твоё направление.\n\nЗатем загрузи подложки - это видео из твоей галереи, я соберу из них ролики.\n\nНачнём.";

/** Если состояние аккаунта не загрузилось. */
export const FALLBACK_TASK =
  "Следующее задание: открой чат в кабинете и нажми «Создать видео» под хуком, который тебе ближе всего - соберу ролик за пару минут.";

export const UNPACK_CONTINUE = "Продолжаем распаковку - осталось совсем немного. Следующий вопрос:";

const TEXT: Record<Exclude<NextStepId, "unpack_start" | "unpack_continue">, string> = {
  backings:
    "Следующее задание: загрузи подложки - от 1 до 3 видео, где ты в кадре. В чате кабинета нажми скрепку слева от поля «Напиши тут» и выбери видео - я наложу на них хуки и соберу ролики.",
  first_reel:
    "Следующее задание: собери первый ролик. В чате кабинета нажми «Создать видео» под хуком, который тебе ближе всего - через пару минут ролик будет готов.",
  socials:
    "Следующее задание: подключи Instagram или TikTok в разделе [Соцсети](cabinet:socials) - тогда ролики будут выходить сами, без ручной выкладки.",
  schedule:
    "Следующее задание: поставь готовые ролики в график. Открой [Библиотеку](cabinet:library), выбери ролик, нажми «Опубликовать» и выбери время.",
  autopilot:
    "Следующее задание: включи автопилот в боковом меню - он сам будет собирать ролики из твоих подложек и выкладывать их по графику.",
  fill_week:
    "Следующее задание: заполни график на неделю вперёд. Открой [Медиаплан](cabinet:mediaplan) и добавь ролики в пустые дни - регулярные выходы дают больше охватов.",
  stats:
    "Следующее задание: открой [Статистику](cabinet:stats), посмотри охваты вышедших роликов и напиши мне, какие зашли лучше - подберу новые хуки в том же духе.",
  fresh_backings:
    "Следующее задание: добавь 2-3 свежие подложки через скрепку в чате - чем разнообразнее кадры, тем живее ролики и лучше охваты.",
};

/** Что делать дальше - по порядку: распаковка, подложки, ролик, соцсети, график, автопилот, охваты. */
export function nextStep(f: AccountFacts): NextStep {
  if (!f.unpacked) {
    if (!f.started) return { id: "unpack_start", text: f.free ? UNPACK_INTRO_FREE : UNPACK_INTRO };
    return { id: "unpack_continue", text: UNPACK_CONTINUE };
  }
  const pick = (id: keyof typeof TEXT): NextStep => ({ id, text: TEXT[id] });
  if (f.backings === 0) return pick("backings");
  if (f.reels === 0) return pick("first_reel");
  if (f.socials === 0) return pick("socials");
  if (f.planned === 0 && f.published === 0) return pick("schedule");
  if (!f.autopilot && f.autopilotUnlocked) return pick("autopilot");
  if (f.planned === 0) return pick("fill_week");
  if (f.published > 0) return pick("stats");
  return pick("fresh_backings");
}

/** Примеры запрещённых вопросов - для промпта помощника (в исходниках больше нигде не пишем). */
export const PASSIVE_EXAMPLES = ["чем" + " помочь", "что тебе" + " нужно", "чем" + " могу помочь"];

/** Пассивные фразы, которых у помощника быть не должно (проверяется тестом). */
export const PASSIVE_PHRASES = [
  /чем\s+(ещё\s+|еще\s+)?(я\s+)?(могу\s+)?помочь/i,
  /что\s+тебе\s+нужно/i,
  /чем\s+могу/i,
];

/** Убрать из ответа пассивный хвост вида «Чем ещё помочь?» (на случай, если модель всё же так напишет). */
export function stripPassiveTail(text: string): string {
  let out = text.trim();
  for (let guard = 0; guard < 3; guard++) {
    const re = /[.!?…]\s+/g;
    let cut = -1;
    for (let m = re.exec(out); m; m = re.exec(out))
      if (m.index + m[0].length < out.length) cut = m.index + 1;
    if (cut < 0) break;
    const tail = out.slice(cut);
    if (!PASSIVE_PHRASES.some((r) => r.test(tail))) break;
    out = out.slice(0, cut).trimEnd();
  }
  return out;
}

/** Ответ + следующее задание (если задание уже есть в тексте - не дублируем). */
export function withNextTask(text: string, step: NextStep | null): string {
  const clean = stripPassiveTail(text);
  if (!step || step.id === "unpack_start" || step.id === "unpack_continue") return clean;
  if (clean.includes(step.text)) return clean;
  return clean ? `${clean}\n\n${step.text}` : step.text;
}
