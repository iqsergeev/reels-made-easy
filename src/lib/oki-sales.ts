import { isScenarioAnswersBrief } from "./oki-scenario-cards";
/**
 * Мягкая продажа платной версии от OKI (1.237).
 * Идея: человек сам должен спросить, как получить подписку. Поэтому OKI:
 * - показывает пользу платного через ЕГО профиль и боли из распаковки, а не список функций;
 * - говорит только о том, что реально закрыто подпиской в коде (SALES_FACTS_RU);
 * - не давит: без «купи», срочности, скидок и страха; ссылка на тариф - только после интереса
 *   («Расскажи подробнее»), на прямой вопрос или в упоре в лимит;
 * - не чаще раза в сутки, после «Не сейчас» - пауза SALES_SNOOZE_DAYS дней (память в браузере);
 * - платным клиентам не продаёт ничего.
 * Здесь только чистые функции и тексты. Сервер - oki-sales.server.ts, карточка - OkiSalesCard.tsx.
 */
import { UNCLEAR, firstToShoot, type AuthorProfile, type Scenario } from "./author-unpack";
import { sanitizeDashes } from "./hook-text";

/** Цена подписки: та же, что SUBSCRIPTION_PRICE в plan.ts (тест следит, чтобы не разъехались; plan.ts тянет браузерный клиент, на сервер его не берём). */
import { LAUNCH_SUBSCRIPTION_RUB } from "./production-launch";
export const OKI_PRICE = LAUNCH_SUBSCRIPTION_RUB.backings;

export type SalesPoint = "profile" | "scenarios" | "chat" | "limit" | "free-start";

/** Что нужно знать о человеке, чтобы сказать про платное лично ему. */
export type SalesContext = {
  /** false - не смогли проверить подписку: ничего не продаём. */
  known: boolean;
  userId: string;
  paid: boolean;
  /** Есть подтверждённый профиль из «Распаковки». */
  hasProfile: boolean;
  summary: string;
  pain: string;
  hook: string;
  scenarios: number;
  /** Готовых роликов (сборок в статусе ready). */
  reels: number;
};

export const EMPTY_SALES_CONTEXT: SalesContext = {
  known: false,
  userId: "",
  paid: true,
  hasProfile: false,
  summary: "",
  pain: "",
  hook: "",
  scenarios: 0,
  reels: 0,
};

/** OKI уже что-то сделал для человека на бесплатной версии: профиль, сценарии или первый ролик. До этого про платное молчим. */
export function hasSalesResult(c: Pick<SalesContext, "hasProfile" | "scenarios" | "reels">): boolean {
  return c.hasProfile || c.scenarios > 0 || c.reels > 0;
}

/** Не чаще одного упоминания платного в сутки. */
export const SALES_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** После «Не сейчас» молчим несколько дней. */
export const SALES_SNOOZE_DAYS = 4;
export const SALES_SNOOZE_MS = SALES_SNOOZE_DAYS * 24 * 60 * 60 * 1000;

/**
 * Факты о тарифах - только то, что в коде закрыто подпиской (reel-batches: бесплатно до 5 подложек, на каждую один заголовок или сценарий;
 * cabinet.functions: «Публикация доступна по подписке»; auto-schedule и автопилот: нужна активная подписка;
 * social-accounts: без подписки один аккаунт на сеть). Цену здесь не меняем: источник - SUBSCRIPTION_PRICE в plan.ts.
 */
export const SALES_FACTS_RU: readonly string[] = [
  "В демо-доступе бесплатно: до 5 подложек из своих видео с хуками и до 5 сценариев Яппинга. Ещё бесплатны «База знаний о тебе», профиль автора и 5 сценариев; можно подключить по одному аккаунту Instagram и TikTok.",
  `Подписка «Базовый» за ${OKI_PRICE} в месяц: автоподложки, полный автопилот и безлимитный Яппинг.`,
  `Максимальный уровень «Полный доступ» за ${LAUNCH_SUBSCRIPTION_RUB.full} в месяц: нейросети, 10 автосозданий в день и авторазмещение.`,
  "От подписки НЕ зависит: база знаний о тебе, профиль и сценарии. База знаний о тебе, профиль и 5 сценариев бесплатны. Не обещай, что в платной OKI общается больше или глубже, и не обещай просмотры, клиентов или доход.",
];

/** Правила мягкой продажи - вшиваются в системный промпт OKI (чат кабинета и ответ про тариф). */
export const SALES_RULES_RU: readonly string[] = [
  "Правила мягкой продажи платной версии. Цель - чтобы человек сам спросил, как её получить, а не чтобы ему продали.",
  "1. Сначала польза для него лично: опирайся на его профиль и боли из базы знаний о тебе (если они есть в данных), а не перечисляй функции. Один короткий пример важнее списка.",
  "2. Про платное сам не заговаривай: кабинет сам не чаще раза в сутки показывает мягкое предложение. Если человек спросил про платную версию, подписку, цену или «как получить» - отвечай честно, коротко и по фактам.",
  "3. Никаких «купи», «оформи сейчас», срочности, скидок, дефицита, страха что-то упустить, давления и повторов. Если человек отказался или сомневается («дорого», «потом») - согласись и скажи, что всё собранное остаётся с ним.",
  "4. Говори только о том, что реально есть в фактах ниже. Ничего не придумывай. Если факта нет - так и скажи и направь в [Подписка](cabinet:subscription).",
  "5. База знаний о тебе, профиль и 5 сценариев бесплатны - никогда не называй их платными.",
  "6. Ссылку [Подписка](cabinet:subscription) давай только когда человек спросил про подписку, цену или как получить. В остальных ответах ссылки на оплату нет.",
  "7. Если человек уже на подписке - ничего не продавай, помогай пользоваться.",
  "8. Предлагай платное только после того, как ты уже что-то реально сделал для человека на бесплатной версии (профиль, сценарии, первый ролик). До первого результата про платное не заговаривай. Формат: «смотри, я сделал вот это, а ещё умею вот это - для этого нужна подписка», и только то, что есть в фактах.",
];

export function salesFactsRu(): string {
  return [...SALES_RULES_RU, "Факты о подписке (только они):", ...SALES_FACTS_RU].join("\n");
}

/**
 * Короткая версия правил и фактов для системного промпта чата OKI (1.482): тот же смысл, что SALES_RULES_RU
 * и SALES_FACTS_RU, без повторов. Полные правила остаются для ответа про подписку (oki-sales.server.ts).
 */
export function salesBriefRu(): string {
  return [
    "Правила мягкой продажи: цель - чтобы человек сам спросил про подписку. Про платное сам не заговаривай (мягкое предложение кабинет показывает сам, не чаще раза в сутки) и предлагай его только после того, как ты уже что-то реально сделал для человека бесплатно. Никаких «купи», срочности, скидок и давления; отказался - согласись, всё собранное остаётся с ним. На прямой вопрос отвечай честно и только по фактам, ссылку [Подписка](cabinet:subscription) давай только тогда. Подписчику ничего не продавай.",
    `Факты: в демо-доступе - 5 подложек из своих видео с хуками и 5 сценариев Яппинга. Подписка «Базовый» за ${OKI_PRICE} в месяц - автоподложки, полный автопилот и безлимитный Яппинг. Подписка «Полный доступ» за ${LAUNCH_SUBSCRIPTION_RUB.full} в месяц - нейросети, 10 автосозданий в день и авторазмещение. Не обещай просмотры, клиентов или доход.`,
  ].join("\n");
}

/** Вопрос про платную версию, подписку, цену или «как получить». */
export function isPlanQuestion(text: string): boolean {
  if (isScenarioAnswersBrief(text)) return false;
  const t = text.toLowerCase();
  const asks =
    /платн(ая|ой|ую|ом|ые|ых|ого)(?!\p{L})|подписк|тариф|премиум|premium|(?<!\p{L})про[- ]верси|сколько (это )?стоит|стоимост|(?<!\p{L})цен[аыуе](?!\p{L})|что входит|что откроется|за что (надо |нужно )?плат|зачем (мне )?плат|как (получить|купить|оформить|открыть) (полн|платн|доступ)|(paid|premium) (plan|version)|subscription|pricing|how much/u.test(
      t,
    );
  return (
    asks &&
    !/подписчик|подписаться на (меня|канал|аккаунт)|подписк[ауеи]\s+на\s+(профиль|продолжение|меня|канал|аккаунт|блог)/u.test(
      t,
    )
  );
}

/** Слова давления и выдуманные обещания: ответ с ними не отдаём, берём честный запасной текст. */
const PUSHY_RE =
  /(?<!\p{L})купи(те)?(?!\p{L})|покупай|не упусти|успей|успейте|только сегодня|последний шанс|срочно|ограниченн|скидк|акци[яи](?!\p{L})|пока не поздно|спеши|упустишь|потеряешь|гарантир|заработаешь|второй мозг|общаться (больше|глубже)|глубже общат|больше общат|общаться намного/iu;

/** Провайдеров ИИ дополнительно проверяет сервер (mentionsProvider). */
export function salesTextOk(text: string): boolean {
  if (!text.trim()) return false;
  return !PUSHY_RE.test(text);
}

function clip(raw: string, max: number): string {
  const s = sanitizeDashes(raw).replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

function plain(raw: string, max: number): string {
  const s = clip(raw, max);
  if (!s || s.includes(UNCLEAR)) return "";
  return s.replace(/^[«"“]+|[»"”]+$/g, "").replace(/[.!?…]+$/, "");
}

/** Контекст для OKI из подтверждённого профиля и сценариев. Профиля нет - пустые поля. */
export function salesContextFrom(
  base: { userId: string; paid: boolean; reels?: number },
  profile: AuthorProfile | null,
  scenarios: Scenario[],
): SalesContext {
  const pain =
    (profile?.pains ?? []).map((p) => plain(p.text, 100)).find((x) => x.length >= 8) ?? "";
  let hook = "";
  if (scenarios.length) {
    const s = scenarios[Math.min(firstToShoot(scenarios), scenarios.length - 1)];
    hook = plain(s?.hooks?.[0]?.phrase ?? "", 90);
  }
  const summary = profile ? plain(profile.summary.text, 230) : "";
  return {
    known: true,
    userId: base.userId,
    paid: base.paid,
    hasProfile: Boolean(profile),
    summary,
    pain,
    hook,
    scenarios: scenarios.length,
    reels: Math.max(0, base.reels ?? 0),
  };
}

type Lang = "ru" | "en";

export const SALES_CHIPS = {
  ru: { more: "Расскажи подробнее", later: "Не сейчас", open: "Открыть подписку", notYet: "Пока нет" },
  en: { more: "Tell me more", later: "Not now", open: "Open the plan", notYet: "Not yet" },
} as const;

function plural(n: number, one: string, few: string, many: string): string {
  const m = n % 100;
  const d = n % 10;
  if (m > 10 && m < 20) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
}

/** Что OKI уже сделал для человека - только факты из его данных. */
export function salesMade(c: SalesContext, lang: Lang = "ru"): string {
  const parts: string[] = [];
  if (lang === "en") {
    if (c.hasProfile) parts.push("built your author profile and now write hooks from it");
    if (c.scenarios > 0) parts.push(`wrote ${c.scenarios} scripts`);
    if (c.reels > 0) parts.push("helped you build your first reels");
    return parts.length ? parts.join(", ").replace(/, ([^,]*)$/, " and $1") : "what is already done";
  }
  if (c.hasProfile) parts.push("собрал твой профиль и пишу по нему хуки");
  if (c.scenarios > 0) parts.push(`написал ${c.scenarios} ${plural(c.scenarios, "сценарий", "сценария", "сценариев")}`);
  if (c.reels > 0) parts.push("помог собрать первые ролики");
  return parts.length ? parts.join(", ").replace(/, ([^,]*)$/, " и $1") : "то, что уже готово";
}

/**
 * Короткое мягкое предложение, формат «смотри, я сделал вот это, а ещё умею вот это - для этого нужна подписка».
 * Без цены и ссылки на оплату - только вопрос «рассказать?». Показывается после первого результата.
 */
export function salesTeaser(point: SalesPoint, c: SalesContext, lang: Lang = "ru"): string {
  const made = salesMade(c, lang);
  if (point === "limit") return lang === "en"
    ? "Your free backing-video limit is used up. Your work stays with you. Want to see what Basic includes?"
    : "Бесплатный лимит подложек исчерпан. Всё, что ты сделал, сохранено. Рассказать, что входит в «Базовый»?";
  if (point === "free-start") return lang === "en"
    ? "Want me to tell you what Basic and Full access add?"
    : "Рассказать, что добавляют «Базовый» и «Полный доступ»?";
  if (lang === "en") return `Here's what I've already done: I ${made}. Want to see what Basic adds for backing videos and Yapping?`;
  const profile = point === "profile" && c.summary ? `${c.summary}. ` : "";
  const theme = c.pain ? ` про «${c.pain}»` : "";
  return `${profile}Смотри, что я уже сделал: ${made}. Рассказать, как «Базовый» помогает собирать ролики${theme} из подложек и записывать их в Яппинге?`;
}

export function salesDetails(c: SalesContext, lang: Lang = "ru"): string {
  if (lang === "en")
    return `Demo access: 5 backing clips, 5 Yapping scenarios, profile & scripts. Basic (${OKI_PRICE}/mo): auto backings & unlimited Yapping. Full access (${LAUNCH_SUBSCRIPTION_RUB.full}/mo): neural tools, autopilot & auto placement.`;
  const example = c.hook ? ` Хук «${c.hook}» можно взять в ролик.` : "";
  return `Бесплатно: 5 подложек, 5 Яппингов и база знаний. «Базовый» (${OKI_PRICE}/мес): автоподложки, автопилот и Яппинг. «Полный доступ» (${LAUNCH_SUBSCRIPTION_RUB.full}/мес): нейросети и авторазмещение.${example}`;
}

export function salesLater(lang: Lang = "ru"): string {
  return lang === "en"
    ? "Okay, no rush. Everything we've made stays with you."
    : "Хорошо, без спешки. Всё, что мы собрали, остаётся с тобой.";
}

/** Честный запасной ответ на «а что в платной?», если ИИ не ответил или написал лишнее. */
export function planFallbackText(c: SalesContext | null, lang: Lang = "ru"): string {
  const link = lang === "en" ? "[Plan](cabinet:subscription)" : "[Подписка](cabinet:subscription)";
  if (c?.paid)
    return lang === "en"
      ? "Your subscription is active. Review its features in Subscription."
      : "Подписка уже активна. Её условия можно посмотреть в разделе «Подписка».";
  const theme = c?.pain && lang === "ru" ? ` Можешь собрать ролик на тему «${c.pain}».` : "";
  return `${salesDetails(c ?? EMPTY_SALES_CONTEXT, lang)}${theme} ${link}.`;
}

/** Память показов (в браузере). */
export type SalesMemory = {
  lastShownAt: number;
  snoozeUntil: number;
  interestAt: number;
  shown: Partial<Record<SalesPoint, number>>;
};

export const EMPTY_SALES_MEMORY: SalesMemory = { lastShownAt: 0, snoozeUntil: 0, interestAt: 0, shown: {} };

export function salesStorageKey(userId: string): string {
  return `xreels:oki-sales:${userId}`;
}

const POINTS: SalesPoint[] = ["profile", "scenarios", "chat", "limit", "free-start"];

export function parseSalesMemory(raw: string | null | undefined): SalesMemory {
  if (!raw) return EMPTY_SALES_MEMORY;
  try {
    const v = JSON.parse(raw) as Partial<SalesMemory> | null;
    if (!v || typeof v !== "object") return EMPTY_SALES_MEMORY;
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
    const shown: SalesMemory["shown"] = {};
    for (const p of POINTS) {
      const n = num((v.shown as Record<string, unknown> | undefined)?.[p]);
      if (n) shown[p] = n;
    }
    return {
      lastShownAt: num(v.lastShownAt),
      snoozeUntil: num(v.snoozeUntil),
      interestAt: num(v.interestAt),
      shown,
    };
  } catch {
    return EMPTY_SALES_MEMORY;
  }
}

/**
 * Можно ли показать мягкое предложение сейчас.
 * - платным и тем, чей тариф не удалось проверить - никогда;
 * - пока OKI ничего не сделал для человека (нет профиля, сценариев и роликов) - тоже нет, кроме упора в лимит;
 * - упор в лимит («limit») - человек сам дошёл до границы: показываем без суточного интервала и паузы;
 * - остальное: не чаще раза в сутки и не во время паузы после «Не сейчас».
 */
export function canShowSales(c: SalesContext, mem: SalesMemory, point: SalesPoint, now: number): boolean {
  if (!c.known || c.paid) return false;
  if (point === "limit" || point === "free-start") return true;
  if (!hasSalesResult(c)) return false;
  if (now < mem.snoozeUntil) return false;
  return !mem.lastShownAt || now - mem.lastShownAt >= SALES_INTERVAL_MS;
}

export function markShown(mem: SalesMemory, point: SalesPoint, now: number): SalesMemory {
  // Упор в лимит не сжигает суточное окно: это ответ на действие человека, а не наша инициатива.
  if (point === "limit" || point === "free-start") return { ...mem, shown: { ...mem.shown, [point]: now } };
  return { ...mem, lastShownAt: now, shown: { ...mem.shown, [point]: now } };
}

export function snoozeSales(mem: SalesMemory, now: number): SalesMemory {
  return { ...mem, snoozeUntil: now + SALES_SNOOZE_MS };
}

export function markInterest(mem: SalesMemory, now: number): SalesMemory {
  return { ...mem, interestAt: now };
}
