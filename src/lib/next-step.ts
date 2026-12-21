/**
 * Проактивный помощник: после каждого ответа - следующее конкретное задание по состоянию аккаунта.
 * Общий для чата на сайте и бота @x_reels_bot. Никаких «чем помочь» - помощник всегда ведёт сам.
 * Онбординга с вопросами больше нет: профиль собирается в «Распаковке», ролики собираются в «Цехе».
 */

export type AccountFacts = {
  /** Ниша или подтверждённый профиль уже есть (раздел «Распаковка» или данные, заполненные раньше). */
  direction: boolean;
  free: boolean;
  backings: number;
  reels: number;
  socials: number;
  autopilot: boolean;
  /** Автопилот открыт: первые ролики и этап оплаты пройдены (autopilot_unlocked). Пока нет - его не предлагаем. */
  autopilotUnlocked: boolean;
  /** Ролики в графике (ещё не вышли). */
  planned: number;
  published: number;
  /** Готовые ролики не в плане и не вышли (для проактивных подсказок чата). */
  awaiting?: number;
  /** Ролики «Цеха» с этапом «Готов к подтверждению» (workshop-stages: regular, за 72 часа, ещё не в публикации). */
  toApprove?: number;
  /** Боты «Кодовые слова» (для проактивных подсказок чата). */
  keywordBots?: number;
};

export type NextStepId =
  | "direction"
  | "backings"
  | "first_reel"
  | "socials"
  | "schedule"
  | "autopilot"
  | "fill_week"
  | "stats"
  | "fresh_backings";

export type NextStep = { id: NextStepId; text: string };

/** Если состояние аккаунта не загрузилось. */
export const FALLBACK_TASK =
  "Следующее задание: открой [Контент-завод](cabinet:studio), загрузи подложки и собери ролик - готовые проверь и подтверди, и они появятся в «Моём контенте».";

const TEXT: Record<NextStepId, string> = {
  direction:
    "Если хочешь, чтобы хуки были точнее, пройди [База знаний о тебе](cabinet:unpack): быстро, за ~5 минут, или подробно. Это по желанию.",
  backings:
    "Следующее задание: загрузи подложки в [Контент-заводе](cabinet:studio) - видео из галереи, где ты в кадре. На них ложатся хуки, из них собираются ролики.",
  first_reel:
    "Следующее задание: собери первый ролик в [Контент-заводе](cabinet:studio) - выбери подложки и нажми «Собрать». Готовый проверь, поправь описание и нажми «Подтвердить» - он уйдёт в «Мой контент».",
  socials:
    "Следующее задание: подключи Instagram или TikTok кнопкой [Подключи аккаунт](cabinet:socials) - тогда ролики будут выходить сами, без ручной выкладки.",
  schedule:
    "Следующее задание: поставь подтверждённые ролики в план. Открой [Медиаплан](cabinet:mediaplan) и в блоке «Ещё не в плане» нажми «В план» - дальше ролик выйдет по «Опубликовать» или с автопилотом публикации.",
  autopilot:
    "Следующее задание: включи автопилот публикации в боковом меню - он сам будет собирать ролики из твоих подложек и выкладывать подтверждённые по графику.",
  fill_week:
    "Следующее задание: заполни график на неделю вперёд. Открой [Медиаплан](cabinet:mediaplan) и добавь ролики в пустые дни - регулярные выходы дают больше охватов.",
  stats:
    "Следующее задание: открой [Статистику](cabinet:stats), посмотри охваты вышедших роликов и напиши мне, какие зашли лучше - подскажу, что снять дальше.",
  fresh_backings:
    "Следующее задание: добавь 2-3 свежие подложки в [Контент-заводе](cabinet:studio) - чем разнообразнее кадры, тем живее ролики и лучше охваты.",
};

/** Что делать дальше - по порядку: распаковка, подложки, ролик, соцсети, график, автопилот, охваты. */
export function nextStep(f: AccountFacts): NextStep {
  const pick = (id: NextStepId): NextStep => ({ id, text: TEXT[id] });
  if (!f.direction) return pick("direction");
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
  if (!step) return clean;
  if (clean.includes(step.text)) return clean;
  return clean ? `${clean}\n\n${step.text}` : step.text;
}
