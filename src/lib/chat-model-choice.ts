/**
 * Выбор нейросети в «Чате» OKI: когда выбранный режим («Консилиум» или отдельный флагман)
 * действительно работает над ответом. Одна и та же проверка и на сервере (запуск режима и
 * подавление сырого черновика в потоке), и в интерфейсе (статус ожидания).
 */
import { isAck, isGreeting, isIdentityQuestion } from "./cabinet-help";
import type { ChatModelId } from "./consilium-pricing";

/** Явные приветствия и подтверждения - отвечаем быстро, без консилиума. */
export const CONSILIUM_SKIP_RE =
  /^(привет|здравствуй|здравствуйте|хай|hi|hello|спасибо|благодарю|ок|окей|ok|да|нет|ага|понял|понятно|хорошо|thanks|thank you)[!.\s]*$/i;

/**
 * true - ответ собирает выбранный режим. Пропускаем только «Свою нейросеть», явные приветствия
 * и подтверждения и совсем короткие огрызки (меньше 6 знаков). Короткие осмысленные запросы
 * («что делаем?», «напиши хук», «дай идеи») идут в выбранный режим.
 */
export function shouldRunChatModelChoice(q: string, choice: ChatModelId | string | null | undefined): boolean {
  if ((choice ?? "consilium") === "own") return false;
  const t = (q ?? "").trim();
  if (t.length < 6) return false;
  if (CONSILIUM_SKIP_RE.test(t) || isIdentityQuestion(t) || isGreeting(t) || isAck(t)) return false;
  return true;
}

/** Правило для общих запросов: предлагать конкретные темы из профиля, а не пустой встречный вопрос. */
export const OKI_PROFILE_TOPICS_RULE_RU =
  "ОБЩИЕ ЗАПРОСЫ И ПРОФИЛЬ: если человек пишет общо («что делаем?», «написать сценарий», «с чего начнём?», «дай идею», «напиши хук») и в памяти или профиле уже известны его ниша, продукт или аккаунт - НЕ отвечай пустым встречным вопросом вроде «Про что пишем?». Сразу предложи 2-3 конкретные живые темы или захода под его профиль, с коротким хуком для каждой, и спроси, какую берём в работу или есть ли у него своя тема. Если о человеке ничего не известно - можно уточнить нишу, но всё равно предложи 2-3 примера тем.";

export const OKI_PROFILE_TOPICS_RULE_EN =
  "GENERAL REQUESTS AND PROFILE: if the user writes something general (\"what shall we do?\", \"write a script\", \"where do we start?\", \"give me an idea\", \"write a hook\") and their niche, product or account is already known from memory or profile - do NOT reply with an empty counter-question like \"What should we write about?\". Immediately suggest 2-3 specific, lively topics or angles for their profile, each with a short hook, and ask which one to work on or whether they have their own topic. If nothing is known about the user, you may ask about the niche, but still offer 2-3 example topics.";

export function okiProfileTopicsRule(lang: "ru" | "en"): string {
  return lang === "en" ? OKI_PROFILE_TOPICS_RULE_EN : OKI_PROFILE_TOPICS_RULE_RU;
}
