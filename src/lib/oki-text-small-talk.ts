/** Only self-contained social messages. “Hi, when is my reel posted?” is not small talk. */
const RU_HELLO =
  "(?:привет(?:ик)?|прив|здравствуй(?:те)?|здрасте|здрасьте|здорово|здарова|дарова|хай|йоу|ку(?: ку)?|добрый (?:день|вечер)|доброе утро|доброй ночи)";
const RU_HOW =
  "(?:(?:ну )?как (?:(?:у тебя |у вас |твои )?дела(?: то)?|ты(?: там)?|сам(?:а)?|жизнь|оно|настроение|поживаешь)|как оно ничего|ч[еёо] как(?: сам(?:а)?)?|что нового)";
const RU_PREFIX = "(?:(?:ну|да) )?";
const RU_STATE = new RegExp("^" + RU_PREFIX + "(" + RU_HELLO + " )?" + RU_HOW + "$", "u");
const RU_GREETING = new RegExp("^" + RU_PREFIX + RU_HELLO + "$", "u");
const EN_STATE = /^(?:(?:hi|hello|hey) )?(?:how (?:are you(?: doing)?|s it going)|what s up)$/;

export function okiTextSmallTalk(question: string): string | null {
  // Attachment markers span lines and contain actual information. Never discard such turns.
  if (!question || question.length > 100 || /\[[^\]]+\]|https?:\/\//iu.test(question)) return null;
  const text = question
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{Extended_Pictographic}\uFE0F\u200D]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  const state = RU_STATE.exec(text);
  if (state) return (state[1] ? "Привет! " : "") + "Всё хорошо, спасибо. Как у тебя?";
  if (RU_GREETING.test(text)) {
    if (text.endsWith("доброе утро")) return "Доброе утро! Я на связи.";
    if (text.endsWith("добрый день")) return "Добрый день! Я на связи.";
    if (text.endsWith("добрый вечер")) return "Добрый вечер! Я на связи.";
    if (text.endsWith("доброй ночи")) return "Доброй ночи! Я здесь.";
    return "Привет! Я на связи.";
  }
  if (/^(?:ты )?(?:тут|здесь|на связи)(?: ли ты)?$|^(?:ау|алло|ало)$/u.test(text)) {
    return "Да, я здесь!";
  }
  if (/^(?:да )?(?:спасибо(?: большое)?|большое спасибо|благодарю)$/u.test(text)) {
    return "Пожалуйста!";
  }
  if (EN_STATE.test(text)) return "I’m doing well, thanks! How are you?";
  if (/^(?:hey|hi|hello)$/.test(text)) return "Hi! I’m here.";
  if (/^(?:are you there|you there)$/.test(text)) return "Yes, I’m here!";
  if (/^(?:thank you|thanks(?: a lot)?)$/.test(text)) return "You’re welcome!";
  return null;
}
