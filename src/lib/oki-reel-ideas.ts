/**
 * Запрос «Придумать Reels» и ответ, когда модель так и не ответила.
 * Без сети: сервер и тесты берут одни и те же тексты.
 */
import type { HelpAnswer } from "./cabinet-help";
import type { OkiReplyLang } from "./oki-reply-lang";

export type ReelIdeaFacts = {
  product: string;
  audience: string;
  about: string;
  portrait: string;
};

export const EMPTY_REEL_IDEA_FACTS: ReelIdeaFacts = {
  product: "",
  audience: "",
  about: "",
  portrait: "",
};

/** Человек уже попросил идеи роликов - нельзя снова спрашивать, что он хочет сделать. */
export function isReelIdeasRequest(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/ё/g, "е");
  if (!t || t.length > 160) return false;
  return /придумать reels|придумай reels|придумай ролики|идеи (для )?reels|come up with reels|reel ideas/.test(t);
}

export function hasReelIdeaTopic(facts: ReelIdeaFacts): boolean {
  return [facts.product, facts.audience, facts.about, facts.portrait].some((part) => part.trim().length >= 3);
}

export function reelIdeaTopicLine(facts: ReelIdeaFacts): string {
  const bits = [
    facts.product.trim() && `продукт: ${facts.product.trim()}`,
    facts.audience.trim() && `аудитория: ${facts.audience.trim()}`,
    facts.about.trim() && `о себе: ${facts.about.trim()}`,
    facts.portrait.trim() && `портрет: ${facts.portrait.trim().slice(0, 400)}`,
  ].filter(Boolean);
  return bits.join(". ");
}

/** Один конкретный вопрос, если темы ещё нет. */
export function reelIdeasNeedTopicAnswer(lang: OkiReplyLang): Extract<HelpAnswer, { kind: "text" }> {
  return {
    kind: "text",
    text:
      lang === "en"
        ? "I’ll come up with Reel ideas right here. Write what you sell or the topic to shoot - I’ll suggest a few ideas from that."
        : "Сейчас придумаю идеи Reels. Напиши, что продаёшь или про какую тему снимать - сразу предложу несколько идей.",
  };
}

/** Модель не ответила после повтора: коротко и с повтором, без общего меню. */
export function helpRetryAnswer(lang: OkiReplyLang): Extract<HelpAnswer, { kind: "text" }> {
  return {
    kind: "text",
    cta: "retry_help",
    text:
      lang === "en"
        ? "The server is unavailable right now. Come back a little later and I’ll continue from your request."
        : "Сервер сейчас недоступен. Вернись чуть позже - продолжу с твоего запроса.",
  };
}

/** Нет активной платной подписки (OkiNotPaidError): понятный отказ вместо «сервер недоступен», в чате открывает карточку подписки. */
export function helpSubscriptionRequiredAnswer(lang: OkiReplyLang): Extract<HelpAnswer, { kind: "text" }> {
  return {
    kind: "text",
    text:
      lang === "en"
        ? "OKI requires a subscription to reply. Get a subscription or top up your balance in [Subscription](cabinet:subscription)."
        : "Чтобы OKI отвечал, нужна активная подписка или пополнение баланса. Оформи подписку в разделе [Подписка](cabinet:subscription).",
  };
}

/** Общее меню вместо ответа на уже названную задачу. */
export function looksLikeGenericHelpMenu(text: string): boolean {
  return /скажи,\s*что хочешь сделать|tell me what you want to do/i.test(text);
}

import {
  OKI_CONTENT_TYPE_RULES_EN,
  OKI_CONTENT_TYPE_RULES_RU,
  OKI_REEL_HOOKS_MODULE_EN,
  OKI_REEL_HOOKS_MODULE_RU,
  OKI_SELF_CHECK_CHECKLIST_EN,
  OKI_SELF_CHECK_CHECKLIST_RU,
  OKI_STORYTELLING_COMPACT_EN,
  OKI_STORYTELLING_COMPACT_RU,
} from "./oki-human-writing";

export function reelIdeasPromptRule(facts: ReelIdeaFacts, lang: OkiReplyLang): string {
  const topic = reelIdeaTopicLine(facts);
  if (lang === "en") {
    const base = topic
      ? `The user asked to come up with Reels. Give 3 concrete Reel ideas from what is already known: ${topic} (for example, one meme, one personal, one useful - never mix types inside one Reel). Do not ask what they want to do.`
      : "The user asked to come up with Reels. Ask one specific question about the product or topic. Do not ask what they want to do.";
    return [base, OKI_REEL_HOOKS_MODULE_EN, OKI_CONTENT_TYPE_RULES_EN, OKI_STORYTELLING_COMPACT_EN, OKI_SELF_CHECK_CHECKLIST_EN].join("\n");
  }
  const base = topic
    ? `Человек попросил придумать Reels. Дай 3 конкретные идеи роликов по уже известному: ${topic} (чётко раздели типы: мемный на охваты, личный на узнаваемость, полезный на доверие - не смешивай их в одном ролике). Не спрашивай, что он хочет сделать.`
    : "Человек попросил придумать Reels. Задай один конкретный вопрос про продукт или тему. Не спрашивай, что он хочет сделать.";
  return [base, OKI_REEL_HOOKS_MODULE_RU, OKI_CONTENT_TYPE_RULES_RU, OKI_STORYTELLING_COMPACT_RU, OKI_SELF_CHECK_CHECKLIST_RU].join("\n");
}
