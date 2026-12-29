/**
 * «Кодовые слова»: боты, которые по слову в комментарии или в директе присылают ссылку в директ.
 * Здесь только чистая логика (проверка, слова, запрос в Zernio, воронка, напоминания) -
 * её же проверяют тесты. Отправку делает Zernio (автоматизация «комментарий -> директ»),
 * сервер - src/lib/keyword-bots.server.ts.
 */
import { sanitizeDashes } from "./hook-text";

export type KeywordBotPlatform = "instagram" | "facebook";
export type KeywordBotTrigger = "comment" | "dm";
export type KeywordBotPostsScope = "all" | "selected";

export const KEYWORD_MAX = 30;
export const KEYWORDS_MAX = 20;
export const POSTS_MAX = 10;
export const COMMENT_REPLIES_MAX = 6;
export const DM_TEXT_MAX = 640;
export const LINK_TITLE_MAX = 20;
/** Напоминание, если ссылку не открыли. */
export const REMINDER_DELAY_MINUTES = 10;
export const EXTRA_DELAY_MIN = 1;
/** Instagram разрешает писать человеку 24 часа после его сообщения; берём с запасом. */
export const EXTRA_DELAY_MAX = 23 * 60;
export const MESSAGING_WINDOW_MINUTES = 23 * 60;
export const EXTRA_DELAY_OPTIONS = [30, 60, 180, 720] as const;

export type KeywordBotDraft = {
  name: string;
  platform: KeywordBotPlatform;
  accountId: string;
  accountUsername: string;
  trigger: KeywordBotTrigger;
  /** true - любое сообщение, false - только с кодовым словом. */
  matchAny: boolean;
  keywords: string[];
  /** Точное совпадение: комментарий целиком равен слову. Иначе - слово отдельно в тексте. */
  exactMatch: boolean;
  /** Добавлять кодовые слова роликов из цеха. */
  useWorkshopWords: boolean;
  postsScope: KeywordBotPostsScope;
  postIds: string[];
  /** «Проверить подписку»: ссылка только подписчикам (Instagram). */
  checkFollow: boolean;
  followText: string;
  dmText: string;
  linkUrl: string;
  linkTitle: string;
  commentReplies: string[];
  reminderEnabled: boolean;
  reminderText: string;
  extraEnabled: boolean;
  extraText: string;
  extraDelayMinutes: number;
  isActive: boolean;
};

export type KeywordBotSummary = {
  /** Сколько людей запустили бота. */
  contacts: number;
  /** Доля открывших ссылку, 0-100. */
  conversion: number;
  /** Сколько раз сработал триггер. */
  runs: number;
};

export type KeywordBot = KeywordBotDraft & {
  id: string;
  createdAt: string;
  /** Слова, которые сейчас стоят в Zernio (с учётом цеха). */
  liveKeywords: string[];
  /** Короткий код ошибки синхронизации с Zernio или null. */
  syncError: string | null;
  synced: boolean;
  summary: KeywordBotSummary | null;
};

export type KeywordBotDraftError =
  | "account"
  | "keywords"
  | "dm_any"
  | "dm_text"
  | "link_url"
  | "link_title"
  | "posts"
  | "follow_platform"
  | "extra_delay"
  | "extra_text"
  | "reminder_text";

/** Слово: без #, пробелы схлопнуты, короткое тире, верхний регистр (как кодовые слова цеха). */
export function normalizeKeyword(raw: string): string {
  return sanitizeDashes(raw.replace(/^#+/, "").replace(/\s+/g, " ").trim())
    .toUpperCase()
    .slice(0, KEYWORD_MAX)
    .trim();
}

/** «доступ, хочу, цена» -> ["ДОСТУП", "ХОЧУ", "ЦЕНА"]: Enter, запятая, точка с запятой, перенос строки. */
export function parseKeywordInput(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map(normalizeKeyword)
    .filter(Boolean);
}

export function addKeywords(list: readonly string[], raw: string): string[] {
  const out = [...list];
  for (const word of parseKeywordInput(raw)) {
    if (out.length >= KEYWORDS_MAX) break;
    if (!out.includes(word)) out.push(word);
  }
  return out;
}

export function mergeKeywords(...lists: ReadonlyArray<readonly string[]>): string[] {
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list) {
      const word = normalizeKeyword(raw);
      if (word && !out.includes(word) && out.length < KEYWORDS_MAX) out.push(word);
    }
  }
  return out;
}

/** Слова, на которые бот реально отвечает: свои + из цеха. Пусто - любое сообщение. */
export function effectiveKeywords(
  bot: Pick<KeywordBotDraft, "matchAny" | "keywords" | "useWorkshopWords">,
  workshopWords: readonly string[],
): string[] {
  if (bot.matchAny) return [];
  return mergeKeywords(bot.keywords, bot.useWorkshopWords ? workshopWords : []);
}

export function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return (u.protocol === "https:" || u.protocol === "http:") && Boolean(u.hostname.includes("."));
  } catch {
    return false;
  }
}

export function defaultKeywordBotDraft(
  lang: "ru" | "en",
  account?: { platform: KeywordBotPlatform; id: string; username: string } | null,
  workshopWords: readonly string[] = [],
): KeywordBotDraft {
  const ru = lang === "ru";
  return {
    name: "",
    platform: account?.platform ?? "instagram",
    accountId: account?.id ?? "",
    accountUsername: account?.username ?? "",
    trigger: "comment",
    matchAny: false,
    keywords: mergeKeywords(workshopWords).slice(0, 3),
    exactMatch: true,
    useWorkshopWords: true,
    postsScope: "all",
    postIds: [],
    checkFollow: false,
    followText: ru
      ? "Подпишись на меня и нажми «Я подписался» - сразу пришлю ссылку"
      : "Follow me and tap «I'm following» - I'll send the link right away",
    dmText: ru
      ? "Привет! Держи обещанное - жми на кнопку ниже"
      : "Hi! Here's what I promised - tap the button below",
    linkUrl: "",
    linkTitle: ru ? "Забрать" : "Get it",
    commentReplies: ru
      ? ["Отправил в директ!", "Лови в личке", "Проверь директ"]
      : ["Sent to your DMs!", "Check your DMs", "Sent it over"],
    reminderEnabled: false,
    reminderText: ru
      ? "Ссылка ещё ждёт тебя - открой, пока не забыл"
      : "Your link is still waiting - open it before you forget",
    extraEnabled: false,
    extraText: ru
      ? "Как тебе? Если остались вопросы - пиши сюда"
      : "How was it? If you have questions - write here",
    extraDelayMinutes: 60,
    isActive: true,
  };
}

export function cleanReplies(list: readonly string[]): string[] {
  return list
    .map((s) => sanitizeDashes(s.replace(/\s+/g, " ").trim()).slice(0, 300))
    .filter(Boolean)
    .slice(0, COMMENT_REPLIES_MAX);
}

/** Первая ошибка черновика или null. Шаг мастера, где она живёт - errorStep. */
export function validateKeywordBotDraft(d: KeywordBotDraft): KeywordBotDraftError | null {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(d.accountId)) return "account";
  if (d.trigger === "dm" && d.matchAny) return "dm_any";
  if (!d.matchAny && d.keywords.length === 0 && !d.useWorkshopWords) return "keywords";
  if (!d.matchAny && d.keywords.length === 0) return "keywords";
  if (d.postsScope === "selected" && d.postIds.length === 0) return "posts";
  if (d.checkFollow && d.platform !== "instagram") return "follow_platform";
  if (!d.dmText.trim() || d.dmText.length > DM_TEXT_MAX) return "dm_text";
  if (!isHttpUrl(d.linkUrl)) return "link_url";
  if (!d.linkTitle.trim() || d.linkTitle.length > LINK_TITLE_MAX) return "link_title";
  if (d.reminderEnabled && !d.reminderText.trim()) return "reminder_text";
  if (d.extraEnabled && !d.extraText.trim()) return "extra_text";
  if (
    d.extraEnabled &&
    (!Number.isInteger(d.extraDelayMinutes) ||
      d.extraDelayMinutes < EXTRA_DELAY_MIN ||
      d.extraDelayMinutes > EXTRA_DELAY_MAX)
  )
    return "extra_delay";
  return null;
}

export function errorStep(error: KeywordBotDraftError): 1 | 2 | 3 {
  if (["account", "keywords", "dm_any", "posts", "follow_platform"].includes(error)) return 1;
  if (["dm_text", "link_url", "link_title"].includes(error)) return 2;
  return 3;
}

/** Заголовок карточки: «ДОСТУП в Комментарий». */
export function botTitleWord(
  bot: Pick<KeywordBot, "matchAny" | "liveKeywords" | "keywords">,
): string {
  if (bot.matchAny) return "";
  const words = bot.liveKeywords.length ? bot.liveKeywords : bot.keywords;
  if (!words.length) return "";
  return words.length > 1 ? `${words[0]} +${words.length - 1}` : words[0]!;
}

/** «Ссылка на бота»: директ аккаунта, куда человек может написать слово. */
export function botLink(platform: KeywordBotPlatform, username: string): string | null {
  const name = username.replace(/^@/, "").trim();
  if (!name || !/^[A-Za-z0-9._]{1,60}$/.test(name)) return null;
  return platform === "instagram" ? `https://ig.me/m/${name}` : `https://m.me/${name}`;
}

export type ZernioAutomationBody = Record<string, unknown>;

/**
 * Тела автоматизаций Zernio: одна на весь аккаунт или по одной на каждую выбранную публикацию.
 * «Директ» - те же слова срабатывают и в личных сообщениях (alsoMatchInDms).
 */
export function buildZernioAutomations(
  bot: KeywordBotDraft & { id: string },
  opts: { profileId: string; keywords: string[] },
): ZernioAutomationBody[] {
  const replies = cleanReplies(bot.commentReplies);
  const base: ZernioAutomationBody = {
    profileId: opts.profileId,
    accountId: bot.accountId,
    trigger: "comment",
    name: `rme-${bot.id}`.slice(0, 60),
    keywords: opts.keywords,
    matchMode: bot.exactMatch ? "exact" : "word",
    dmMessage: sanitizeDashes(bot.dmText.trim()).slice(0, DM_TEXT_MAX),
    buttons: [
      {
        type: "url",
        title: bot.linkTitle.trim().slice(0, LINK_TITLE_MAX),
        url: bot.linkUrl.trim(),
      },
    ],
    linkTracking: true,
    alsoMatchInDms: bot.trigger === "dm" && opts.keywords.length > 0,
    repeatPolicy: { mode: "once" },
    publicReplyPolicy: "after_dm",
    isActive: bot.isActive,
  };
  if (replies.length) {
    base["commentReply"] = replies[0];
    if (replies.length > 1) base["commentReplyVariations"] = replies.slice(1, 6);
  }
  if (bot.checkFollow && bot.platform === "instagram") {
    base["audience"] = { followerStatus: "follower", whenUnknown: "verify" };
    base["followGate"] = {
      message: sanitizeDashes(bot.followText.trim() || "Подпишись и нажми кнопку").slice(0, 640),
      buttonLabel: "Я подписался",
      notFollowingMessage: sanitizeDashes(
        bot.followText.trim() || "Подпишись и нажми кнопку",
      ).slice(0, 1000),
    };
  }
  if (bot.postsScope === "selected" && bot.postIds.length) {
    // Директ слушает только первая автоматизация, иначе на одно сообщение ушло бы несколько ссылок.
    return bot.postIds.slice(0, POSTS_MAX).map((postId, i) => ({
      ...base,
      alsoMatchInDms: i === 0 && base["alsoMatchInDms"] === true,
      platformPostId: postId,
    }));
  }
  return [base];
}

/** Счётчики Zernio одной автоматизации. */
export type ZernioAutomationStats = {
  triggered?: number;
  dmsSent?: number;
  uniqueContacts?: number;
  trackedSends?: number;
  uniqueClicks?: number;
};

export function summaryFromStats(list: readonly ZernioAutomationStats[]): KeywordBotSummary {
  let runs = 0;
  let contacts = 0;
  let sent = 0;
  let tracked = 0;
  let clicks = 0;
  for (const s of list) {
    runs += s.triggered ?? 0;
    contacts += s.uniqueContacts ?? 0;
    sent += s.dmsSent ?? 0;
    tracked += s.trackedSends ?? 0;
    clicks += s.uniqueClicks ?? 0;
  }
  const base = tracked || sent;
  return {
    runs,
    contacts,
    conversion: base ? Math.min(100, Math.round((clicks / base) * 100)) : 0,
  };
}

/** Запись журнала Zernio (кто написал слово и что ему ушло). */
export type KeywordBotLog = {
  id: string;
  commenterId: string;
  commenterUsername: string | null;
  commenterName: string | null;
  commentText: string | null;
  source: string | null;
  status: "pending" | "sent" | "failed" | "skipped" | "gated";
  audienceOutcome: string | null;
  clickedAt: string | null;
  createdAt: string;
  /** Короткая причина ошибки или пропуска, без текста ответа сервиса. */
  reason?: KeywordBotLogReason | null;
};

export type KeywordBotLogReason = "duplicate" | "window" | "permission" | "rate" | "other";

export function keywordLogReason(status: KeywordBotLog["status"], raw: string | null | undefined): KeywordBotLogReason | null {
  if (status !== "failed" && status !== "skipped") return null;
  const t = (raw ?? "").toLowerCase();
  if (/already|duplicate|repeat|dedup|once|consumed/.test(t)) return "duplicate";
  if (/window|24 ?h|expired|outside/.test(t)) return "window";
  if (/permission|token|unauthor|forbidden|access/.test(t)) return "permission";
  if (/rate|limit|too many/.test(t)) return "rate";
  return status === "failed" ? "other" : null;
}

/** Актуальное имя аккаунта по стабильному ID: переименование не ломает привязку. */
export function withLiveAccountName<T extends Pick<KeywordBotDraft, "accountId" | "platform" | "accountUsername">>(
  bot: T,
  accounts: ReadonlyArray<{ id: string; platform: KeywordBotPlatform; username: string }>,
): T {
  const live = accounts.find((a) => a.id === bot.accountId && a.platform === bot.platform);
  return live?.username && live.username !== bot.accountUsername ? { ...bot, accountUsername: live.username } : bot;
}

/**
 * Проверка правила без отправки: сработает ли автоматизация на текст из комментария или директа.
 * Повторяет настройки, которые уходят в сервис: регистр и лишние пробелы не важны.
 */
export function keywordBotMatches(
  bot: Pick<KeywordBotDraft, "trigger" | "matchAny" | "exactMatch">,
  keywords: readonly string[],
  text: string,
  source: KeywordBotTrigger,
): boolean {
  const words = mergeKeywords(keywords);
  if (source === "dm" && (bot.trigger !== "dm" || bot.matchAny || !words.length)) return false;
  if (bot.matchAny) return true;
  const clean = sanitizeDashes(text.replace(/\s+/g, " ").trim()).toUpperCase();
  if (!clean) return false;
  return words.some((w) => {
    if (bot.exactMatch) return clean === w;
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, "u").test(clean);
  });
}

export type KeywordBotPeriod = 7 | 30 | 0;
export const KEYWORD_BOT_PERIODS: KeywordBotPeriod[] = [7, 30, 0];

export function parsePeriod(raw: unknown): KeywordBotPeriod {
  return raw === 7 || raw === 30 || raw === 0 ? raw : 7;
}

export type KeywordBotFunnel = {
  started: number;
  gotLink: number;
  opened: number;
  /** Новые клиенты по дням (уникальные люди, первая запись в периоде). */
  chart: Array<{ day: string; clients: number }>;
};

function dayKey(d: Date): string {
  // День по Москве (UTC+3), как и весь кабинет.
  return new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
}

/** Воронка «запустили - получили ссылку - открыли» и график по журналу за период. */
export function buildFunnel(
  logs: readonly KeywordBotLog[],
  period: KeywordBotPeriod,
  now: Date,
): KeywordBotFunnel {
  const from = period ? now.getTime() - period * 86400_000 : -Infinity;
  const inPeriod = logs.filter((l) => {
    const t = Date.parse(l.createdAt);
    return Number.isFinite(t) && t >= from && t <= now.getTime() + 60_000;
  });
  const people = (list: readonly KeywordBotLog[]) =>
    new Set(list.map((l) => l.commenterId || l.id)).size;
  const started = people(inPeriod);
  const gotLink = people(inPeriod.filter((l) => l.status === "sent"));
  const opened = people(inPeriod.filter((l) => l.clickedAt));

  const firstSeen = new Map<string, number>();
  for (const l of inPeriod) {
    const key = l.commenterId || l.id;
    const t = Date.parse(l.createdAt);
    if (!firstSeen.has(key) || t < firstSeen.get(key)!) firstSeen.set(key, t);
  }
  const counts = new Map<string, number>();
  for (const t of firstSeen.values()) {
    const k = dayKey(new Date(t));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let days: number = period;
  if (!days) {
    const oldest = Math.min(...[...firstSeen.values()], now.getTime());
    days = Math.max(7, Math.min(365, Math.ceil((now.getTime() - oldest) / 86400_000) + 1));
  }
  const chart: KeywordBotFunnel["chart"] = [];
  for (let i = days - 1; i >= 0; i--) {
    const k = dayKey(new Date(now.getTime() - i * 86400_000));
    chart.push({ day: k, clients: counts.get(k) ?? 0 });
  }
  return { started, gotLink, opened, chart };
}

export type FollowupKind = "reminder" | "extra";
export type FollowupDue = { logId: string; kind: FollowupKind; commenterId: string };

/**
 * Кому пора отправить напоминание (ссылку не открыли за 10 минут) и допсообщение (через заданную задержку).
 * Instagram и Facebook разрешают писать дальше только тем, кто сам написал в директ:
 * человек пришёл из директа или нажал кнопку «Я подписался». Остальным второе сообщение не уйдёт -
 * такие записи помечаем skipped (no_consent), чтобы не проверять их снова.
 */
export function followupsDue(
  bot: Pick<KeywordBotDraft, "reminderEnabled" | "extraEnabled" | "extraDelayMinutes">,
  logs: readonly KeywordBotLog[],
  done: ReadonlySet<string>,
  now: Date,
): Array<FollowupDue & { consent: boolean }> {
  const out: Array<FollowupDue & { consent: boolean }> = [];
  for (const l of logs) {
    if (l.status !== "sent" || !l.commenterId) continue;
    const age = (now.getTime() - Date.parse(l.createdAt)) / 60_000;
    if (!Number.isFinite(age) || age > MESSAGING_WINDOW_MINUTES) continue;
    const consent = l.source === "dm" || l.audienceOutcome === "gate_passed";
    if (
      bot.reminderEnabled &&
      !l.clickedAt &&
      age >= REMINDER_DELAY_MINUTES &&
      !done.has(`${l.id}:reminder`)
    ) {
      out.push({ logId: l.id, kind: "reminder", commenterId: l.commenterId, consent });
    }
    if (bot.extraEnabled && age >= bot.extraDelayMinutes && !done.has(`${l.id}:extra`)) {
      out.push({ logId: l.id, kind: "extra", commenterId: l.commenterId, consent });
    }
  }
  return out;
}

/** Текст ошибки синхронизации по коду из syncErrorCode; прочие коды - запасной текст. */
export function syncErrorText(
  t: { inboxAddon: string; keyPermissions: string; billingRequired: string },
  code: string | null | undefined,
  fallback: string,
): string {
  if (code === "inbox_addon") return t.inboxAddon;
  if (code === "key_permissions") return t.keyPermissions;
  if (code === "billing_required") return t.billingRequired;
  return fallback;
}
