/**
 * «Распаковка» - жёсткое правило (1.333): женщин и тех, чей пол неизвестен, нельзя спрашивать
 * о собственном возрасте; о собственном весе нельзя спрашивать никого.
 *
 * Пол автора в базе не хранится, поэтому по умолчанию он «неизвестен» и правило действует для всех.
 * Если когда-нибудь пол станет известен и это мужчина - вопрос о возрасте автора разрешён (вес - нет).
 *
 * Здесь только чистые функции: текст правила для промпта интервьюера и проверка текста вопроса/реакции
 * на сервере (уточнения, которые придумывает модель, и сохранённый текущий вопрос).
 * Возраст клиента/аудитории («сколько лет твоему клиенту») и стаж («сколько лет ты в профессии») не запрещены.
 */

export type AuthorGender = "male" | "female" | "unknown";

/** Пол автора, если он известен. Сейчас нигде не хранится - всегда «неизвестен» (безопасное значение). */
export const DEFAULT_AUTHOR_GENDER: AuthorGender = "unknown";

/** Текст жёсткого правила для системных промптов интервьюера (судья уточнений). */
export const NO_AGE_WEIGHT_RULE =
  "ЖЁСТКОЕ ПРАВИЛО: никогда не спрашивай женщину и человека, чей пол неизвестен, о её собственном возрасте - ни прямо, ни перефразировкой («сколько тебе лет», «в каком ты возрасте», «год рождения», «когда ты родилась», «к какой возрастной группе ты относишься»). О собственном весе не спрашивай никого и никогда («сколько весишь», «твой вес», «рост и вес», «параметры тела или фигуры»). Пол автора тебе неизвестен, поэтому про возраст автора не спрашивай никого. Про возраст клиента или аудитории спрашивать можно. Про стаж спрашивай словами «как давно», без «сколько лет».";

export type SensitiveHit = "age" | "weight";

// \b в JS не работает с кириллицей - границы слова задаём сами.
const L = "(?<![а-яёa-z])";
const R = "(?![а-яёa-z])";
const re = (src: string, flags = "iu") => new RegExp(src, flags);

/** Личные местоимения 2-го лица. */
const SELF_PRONOUN = "(?:тебе|тебя|ты|вам|вас|вы|себя)";
/** Притяжательные местоимения 2-го лица («твой возраст» - про автора, «твои зрители» - про аудиторию). */
const POSS =
  "(?:твой|твоя|твое|твои|твоего|твоей|твоему|твоим|твоих|твоими|ваш|ваша|ваше|ваши|вашего|вашей|вашему|вашим|ваших|свой|своя|свое|свои|своего|своей|своих)";
/** Аудитория. */
const AUD =
  "(?:клиент\\p{L}*|зрител\\p{L}*|аудитори\\p{L}*|подписчик\\p{L}*|подписчиц\\p{L}*|покупател\\p{L}*|ученик\\p{L}*|учениц\\p{L}*|люд(?:и|ей|ям|ьми|ях)|человек\\p{L}*)";
const THIRD = "(?:ему|ей|им|он|она|они|его|ее|их)";
const AUD_PHRASE = `(?:${POSS}\\s+)?(?:${AUD}|${THIRD})`;

/** Стаж сразу после «сколько ... лет»: «сколько лет ты в этом», «сколько лет занимаешься». */
const TENURE_AFTER = re(
  `^\\s*(?:(?:уже|ты|вы|этим)\\s+)*(?:(?:в|во|на)\\s+(?:этом|этой|эту|этим|деле|профессии|бизнесе|нише|теме|сфере|отрасли)|занимаешься|занимаетесь|работаешь|работаете|ведешь|снимаешь|делаешь|продаешь|практикуешь)`,
);

const WEIGHT_PATTERNS: RegExp[] = [
  re(`${L}вес(?:ишь|ите|ил|ила)${R}`, "giu"),
  re(
    `${L}(?:сколько|какой|каков)\\s+(?:у\\s+(?:тебя|вас)\\s+)?(?:сейчас\\s+)?(?:${POSS}\\s+)?вес${R}`,
    "giu",
  ),
  re(`${L}${POSS}\\s+(?:сейчас\\s+)?вес${R}`, "giu"),
  re(`${L}вес\\s+(?:у\\s+)?(?:${SELF_PRONOUN}|${POSS})${R}`, "giu"),
  re(`${L}рост\\p{L}*\\s+и\\s+(?:${POSS}\\s+)?вес${R}|${L}вес\\s+и\\s+рост${R}`, "giu"),
  re(`${L}параметр\\p{L}*\\s+(?:${POSS}\\s+)?(?:тела|фигуры)${R}`, "giu"),
  re(`${L}${POSS}\\s+параметры${R}`, "giu"),
  /\b(?:how much do you weigh|your weight|your body (?:weight|parameters|measurements))\b/giu,
];

const AGE_PATTERNS: RegExp[] = [
  re(`${L}возраст(?!ани)\\p{L}*${R}`, "giu"),
  re(`${L}(?:год|года|году|годы|дату|дата|дате)\\s+(?:${POSS}\\s+)?рождени\\p{L}*${R}`, "giu"),
  re(`${L}(?:когда|в\\s+каком\\s+году)\\s+(?:ты\\s+|вы\\s+)?родил(?:ся|ась|ись)${R}`, "giu"),
  re(`${L}(?:ты|вы)\\s+(?:когда\\s+)?родил(?:ся|ась|ись)${R}`, "giu"),
  /\b(?:how old are you|your age|date of birth|year (?:were )?you (?:were )?born|birth year)\b/giu,
];

/** «сколько (тебе) лет» / «(тебе) сколько лет» - проверяем окружение. */
const HOW_MANY_YEARS = re(
  `${L}(?:сколько\\s+(?:(?:${SELF_PRONOUN}|${POSS})\\s+)?(?:было\\s+)?лет|(?:${SELF_PRONOUN}|${POSS})\\s+(?:было\\s+)?сколько\\s+лет|сколько\\s+лет\\s+(?:было\\s+)?(?:${SELF_PRONOUN}))${R}`,
  "giu",
);

/** «Сколько лет назад ты начал(а)…» - про старт дела, а не про возраст (кроме «родилась»). */
const AGO_AFTER = re(`^\\s*назад${R}(?![^?!.]*(?:родил|рожден))`);
/** Возраст дела/бизнеса, а не автора: «сколько лет твоему бизнесу», «сколько лет было твоему проекту». */
const WORK_NOUN = "(?:бизнес\\p{L}*|проект\\p{L}*|компан\\p{L}*|дел(?:о|у|а|ом)|бренд\\p{L}*|канал\\p{L}*|блог\\p{L}*|магазин\\p{L}*|студи\\p{L}*|фирм\\p{L}*)";
const WORK_AFTER = re(`^\\s*(?:было\\s+)?(?:${POSS}\\s+)?${WORK_NOUN}${R}`);
const WORK_BEFORE = re(`${L}(?:${POSS}\\s+)?${WORK_NOUN}\\s*(?:было\\s+)?$`);

function normalize(text: string): string {
  return text.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

/** Предложения/части текста: проверяем каждую отдельно, чтобы «клиенту» в одной части не оправдывало вопрос в другой. */
function clauses(text: string): string[] {
  return text
    .split(/(?<=[.?!;…])\s+|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

type Ctx = { phrase: string; before: string; after: string };

function context(clause: string, m: RegExpExecArray): Ctx {
  return {
    phrase: m[0],
    before: clause.slice(Math.max(0, m.index - 40), m.index),
    after: clause.slice(m.index + m[0].length, m.index + m[0].length + 40),
  };
}

/** В этой части рядом с возрастом/весом стоит аудитория или третье лицо, а не сам автор. */
function aboutAudience({ phrase, before, after }: Ctx): boolean {
  // Притяжательное в самом совпадении («вес у твоих ...») считаем «про автора», только если дальше не аудитория.
  const audRightAfter = re(`^\\s*${AUD}${R}`).test(after);
  const selfInPhrase =
    re(`${L}${SELF_PRONOUN}${R}`).test(phrase) ||
    (re(`${L}${POSS}${R}`).test(phrase) && !audRightAfter);
  const selfAfter = re(`^\\s*(?:(?:примерно|где-то|около|сейчас)\\s+)?${SELF_PRONOUN}${R}`).test(
    after,
  );
  const selfBefore = re(`${L}${SELF_PRONOUN}\\s*$`).test(before);
  if (selfInPhrase || selfAfter || selfBefore) return false;
  const audAfter = re(
    `^\\s*(?:(?:примерно|где-то|около|сейчас)\\s+)?(?:у\\s+)?${AUD_PHRASE}${R}`,
  ).test(after);
  const audBefore = re(
    `${L}${AUD_PHRASE}\\s*(?:(?:примерно|где-то|около|сейчас)\\s*)?(?:у\\s+)?$`,
  ).test(before);
  // «возраст твоих зрителей»: притяжательное + аудитория сразу после слова.
  return audAfter || audBefore;
}

function eachMatch(p: RegExp, clause: string, fn: (c: Ctx) => boolean): boolean {
  p.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = p.exec(clause))) {
    if (m[0] === "" || !p.global) {
      // Защита от бесконечного цикла: пустое совпадение или регулярка без флага g.
      if (!p.global) {
        if (fn(context(clause, m))) return true;
        break;
      }
      p.lastIndex++;
      continue;
    }
    if (fn(context(clause, m))) return true;
  }
  return false;
}

function weightHit(clause: string): boolean {
  return WEIGHT_PATTERNS.some((p) => eachMatch(p, clause, (c) => !aboutAudience(c)));
}

function ageHit(clause: string): boolean {
  for (const p of AGE_PATTERNS) if (eachMatch(p, clause, (c) => !aboutAudience(c))) return true;
  return eachMatch(HOW_MANY_YEARS, clause, (c) => {
    if (TENURE_AFTER.test(c.after) || AGO_AFTER.test(c.after)) return false;
    if (WORK_AFTER.test(c.after) || WORK_BEFORE.test(c.before)) return false;
    return !aboutAudience(c);
  });
}

/**
 * Что запрещённого спрашивает текст: "weight", "age" или null.
 * gender - пол автора: возраст разрешён только мужчине; вес запрещён всем.
 */
export function sensitiveQuestionHit(
  text: string,
  gender: AuthorGender = DEFAULT_AUTHOR_GENDER,
): SensitiveHit | null {
  if (!text) return null;
  const norm = normalize(text);
  for (const c of clauses(norm)) if (weightHit(c)) return "weight";
  if (gender === "male") return null;
  for (const c of clauses(norm)) if (ageHit(c)) return "age";
  return null;
}

export function isSensitiveQuestion(
  text: string,
  gender: AuthorGender = DEFAULT_AUTHOR_GENDER,
): boolean {
  return sensitiveQuestionHit(text, gender) !== null;
}
