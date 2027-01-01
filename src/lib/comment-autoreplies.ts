/**
 * Чистая логика умных автоответов OKI на комментарии под роликами и постами в Instagram.
 * Без обращений к БД и сети - покрывается модульными тестами.
 */
import { sanitizeDashes } from "./hook-text";

export const COMMENT_AUTOREPLY_CREDITS = 1;
export const COMMENT_AUTOREPLY_DAILY_LIMIT_DEFAULT = 30;
export const COMMENT_AUTOREPLY_DAILY_LIMIT_MIN = 1;
export const COMMENT_AUTOREPLY_DAILY_LIMIT_MAX = 200;
export const COMMENT_AUTOREPLY_IGNORE_WORDS_MAX = 30;
export const COMMENT_AUTOREPLY_IGNORE_WORD_MAX_LEN = 40;
export const COMMENT_AUTOREPLY_JITTER_MIN_MS = 20_000;
export const COMMENT_AUTOREPLY_JITTER_MAX_MS = 95_000;
export const COMMENT_AUTOREPLY_MAX_REPLY_CHARS = 320;

export type CommentAutoreplyTone = "auto" | "friendly" | "expert" | "humorous";
export type CommentAutoreplyPauseReason = "no_credits" | "manual" | "account_disconnected" | null;
export type CommentAutoreplyLogStatus = "pending" | "sent" | "skipped" | "failed";

export type CommentSkipReason =
  | "disabled"
  | "duplicate"
  | "own_comment"
  | "older_than_enabled"
  | "keyword_bot"
  | "spam_or_abuse"
  | "ignore_word"
  | "daily_limit"
  | "no_credits"
  | "empty_comment"
  | "error";

export type CommentAutoreplySetting = {
  accountId: string;
  platform: "instagram";
  accountUsername: string;
  enabled: boolean;
  enabledAt: string | null;
  pausedReason: CommentAutoreplyPauseReason;
  tone: CommentAutoreplyTone;
  askQuestion: boolean;
  ignoreWords: string[];
  dailyLimit: number;
};

export type CommentAutoreplySettingInput = {
  accountId: string;
  accountUsername: string;
  enabled: boolean;
  tone: CommentAutoreplyTone;
  askQuestion: boolean;
  ignoreWords: string[];
  dailyLimit: number;
};

export type CommentAutoreplyLogItem = {
  id: string;
  accountId: string;
  postId: string;
  postCaption: string | null;
  postUrl: string | null;
  commentId: string;
  commenterUsername: string | null;
  commentText: string;
  replyText: string | null;
  status: CommentAutoreplyLogStatus;
  skipReason: CommentSkipReason | null;
  creditsCharged: number;
  repliedAt: string | null;
  createdAt: string;
};

export type IncomingComment = {
  accountId: string;
  platform: string;
  postId: string;
  postCaption?: string | null;
  postUrl?: string | null;
  commentId: string;
  authorUsername?: string | null;
  isOwner?: boolean;
  text: string;
  createdAt?: string | null;
};

export type KeywordBotMatcher = {
  accountId: string;
  trigger: "comment" | "dm";
  isActive: boolean;
  postsScope: "all" | "selected";
  postIds: string[];
  matchAny: boolean;
  exactMatch: boolean;
  keywords: string[];
};

export function defaultCommentAutoreplySetting(account: {
  id: string;
  username: string;
}): CommentAutoreplySetting {
  return {
    accountId: account.id,
    platform: "instagram",
    accountUsername: account.username,
    enabled: false,
    enabledAt: null,
    pausedReason: null,
    tone: "auto",
    askQuestion: true,
    ignoreWords: [],
    dailyLimit: COMMENT_AUTOREPLY_DAILY_LIMIT_DEFAULT,
  };
}

export function clampDailyLimit(raw: number): number {
  if (!Number.isFinite(raw)) return COMMENT_AUTOREPLY_DAILY_LIMIT_DEFAULT;
  const n = Math.round(raw);
  if (n < COMMENT_AUTOREPLY_DAILY_LIMIT_MIN) return COMMENT_AUTOREPLY_DAILY_LIMIT_MIN;
  if (n > COMMENT_AUTOREPLY_DAILY_LIMIT_MAX) return COMMENT_AUTOREPLY_DAILY_LIMIT_MAX;
  return n;
}

export function normalizeIgnoreWords(raw: string | string[]): string[] {
  const parts = Array.isArray(raw) ? raw : raw.split(/[,;\n]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of parts) {
    const clean = sanitizeDashes(item.replace(/\s+/g, " ").trim())
      .toLowerCase()
      .slice(0, COMMENT_AUTOREPLY_IGNORE_WORD_MAX_LEN)
      .trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= COMMENT_AUTOREPLY_IGNORE_WORDS_MAX) break;
  }
  return out;
}

const normUser = (u: string | null | undefined): string =>
  (u ?? "").replace(/^@/, "").trim().toLowerCase();

const URL_OR_LINK_RE =
  /(https?:\/\/|www\.|t\.me\/|wa\.me\/|bit\.ly\/|tinyurl\.com\/|clck\.ru\/|\b[a-z0-9-]{2,}\.(com|ru|net|org|io|me|info|biz|xyz|shop|site|online|click|top)\b)/i;

const SPAM_PATTERNS: RegExp[] = [
  /(^|[^\p{L}])(follow\s*4\s*follow|f4f|l4l|sub4sub|взаимн(ая|ые)\s+подписк\p{L}*|лайк\s+на\s+лайк)(?=[^\p{L}]|$)/iu,
  /(^|[^\p{L}])(заработок\s+в\s+интернете|криптосигнал\p{L}*|казино|ставки\s+на\s+спорт|бесплатные\s+подписчики|накрутк\p{L}*)(?=[^\p{L}]|$)/iu,
  /\b(dm\s+me\s+for\s+promo|promote\s+it\s+on|check\s+my\s+bio\s+for\s+free|crypto\s+profit|forex\s+signals)\b/i,
];

const ABUSE_PATTERNS: RegExp[] = [
  /(^|[^\p{L}])(хуй|хуя|хуё|хуе|пизд|ебан|ёбан|ебат|ёбат|ебл|уёб|уеб|бляд|блять|сука|мразь|урод|тварь|сдохни|умри|пош[её]л\s+на\s*х|иди\s+на\s*х)(?=[^\p{L}]|$)/iu,
  /\b(f+u+c+k+|s+h+i+t+|b+i+t+c+h+|c+u+n+t+|n+i+g+g+|k+y+s+|kill\s+yourself|die\s+scum)\b/i,
];

/** Ссылки, явный спам, мат, оскорбления и травля - OKI на такие комментарии не отвечает. */
export function isSpamOrAbuseComment(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (URL_OR_LINK_RE.test(t)) return true;
  for (const re of SPAM_PATTERNS) {
    if (re.test(t)) return true;
  }
  for (const re of ABUSE_PATTERNS) {
    if (re.test(t)) return true;
  }
  return false;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholePhrase(textLower: string, phraseLower: string): boolean {
  if (!phraseLower) return false;
  const re = new RegExp("(^|[^\\p{L}\\p{N}])" + escapeRegex(phraseLower) + "(?=[^\\p{L}\\p{N}]|$)", "iu");
  return re.test(textLower);
}

/** Проверяет, попадает ли комментарий под пользовательский список «не отвечать». */
export function matchesIgnoreWords(text: string, ignoreWords: string[]): boolean {
  if (!ignoreWords.length) return false;
  const lower = text.toLowerCase();
  for (const word of ignoreWords) {
    const clean = word.trim().toLowerCase();
    if (!clean) continue;
    if (containsWholePhrase(lower, clean)) return true;
  }
  return false;
}

/**
 * Приоритет ботов по кодовому слову: если активный бот уже ловит этот комментарий,
 * умный автоответ пропускает его, чтобы не дублировать ответы.
 */
export function matchesActiveKeywordBot(
  commentText: string,
  postId: string,
  bots: KeywordBotMatcher[],
): boolean {
  const trimmed = commentText.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  for (const bot of bots) {
    if (!bot.isActive || bot.trigger !== "comment") continue;
    if (bot.postsScope === "selected" && (!postId || !bot.postIds.includes(postId))) continue;
    if (bot.matchAny) return true;
    for (const rawKw of bot.keywords) {
      const kw = rawKw.replace(/^#+/, "").trim().toLowerCase();
      if (!kw) continue;
      if (bot.exactMatch) {
        if (lower === kw) return true;
      } else if (containsWholePhrase(lower, kw)) {
        return true;
      }
    }
  }
  return false;
}

export type CommentEvalResult =
  | { action: "reply" }
  | { action: "skip"; reason: CommentSkipReason };

/**
 * Единое решение: отвечать ли на комментарий или пропустить (с точной причиной).
 */
export function evaluateCommentForAutoreply(input: {
  comment: IncomingComment;
  setting: CommentAutoreplySetting;
  activeKeywordBots: KeywordBotMatcher[];
  repliedTodayCount: number;
  alreadyProcessed?: boolean;
}): CommentEvalResult {
  const { comment, setting, activeKeywordBots, repliedTodayCount, alreadyProcessed } = input;

  if (!setting.enabled) return { action: "skip", reason: "disabled" };
  if (alreadyProcessed) return { action: "skip", reason: "duplicate" };

  const text = comment.text.trim();
  if (!text) return { action: "skip", reason: "empty_comment" };

  // Свои комментарии аккаунта всегда пропускаем
  if (
    comment.isOwner === true ||
    (normUser(comment.authorUsername) !== "" &&
      normUser(comment.authorUsername) === normUser(setting.accountUsername))
  ) {
    return { action: "skip", reason: "own_comment" };
  }

  // Не отвечаем на старые комментарии, оставленные до включения функции
  if (setting.enabledAt && comment.createdAt) {
    const enabledMs = Date.parse(setting.enabledAt);
    const commentMs = Date.parse(comment.createdAt);
    if (Number.isFinite(enabledMs) && Number.isFinite(commentMs) && commentMs < enabledMs) {
      return { action: "skip", reason: "older_than_enabled" };
    }
  }

  // Боты на кодовые слова всегда имеют приоритет
  if (matchesActiveKeywordBot(text, comment.postId, activeKeywordBots)) {
    return { action: "skip", reason: "keyword_bot" };
  }

  // Спам, ссылки, мат и оскорбления пропускаем
  if (isSpamOrAbuseComment(text)) {
    return { action: "skip", reason: "spam_or_abuse" };
  }

  // Слова-исключения пользователя
  if (matchesIgnoreWords(text, setting.ignoreWords)) {
    return { action: "skip", reason: "ignore_word" };
  }

  // Дневной лимит ответов
  if (repliedTodayCount >= setting.dailyLimit) {
    return { action: "skip", reason: "daily_limit" };
  }

  return { action: "reply" };
}

/** Естественная задержка перед отправкой (20-95 секунд), чтобы ответы выглядели по-человечески. */
export function computeJitterMs(randomValue: number = Math.random()): number {
  const r = Number.isFinite(randomValue) ? Math.min(1, Math.max(0, randomValue)) : 0.5;
  return Math.round(
    COMMENT_AUTOREPLY_JITTER_MIN_MS +
      r * (COMMENT_AUTOREPLY_JITTER_MAX_MS - COMMENT_AUTOREPLY_JITTER_MIN_MS),
  );
}

/** Чистит текст ответа перед отправкой: короткое тире, без кавычек по краям, без лишних переносов. */
export function sanitizeAutoreplyText(raw: string): string {
  let t = sanitizeDashes(raw)
    .replace(/\r\n/g, "\n")
    .replace(/\n{2,}/g, " ")
    .replace(/\n/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if ((t.startsWith("«") && t.endsWith("»")) || (t.startsWith('"') && t.endsWith('"'))) {
    t = t.slice(1, -1).trim();
  }
  if (t.length > COMMENT_AUTOREPLY_MAX_REPLY_CHARS) {
    t = t.slice(0, COMMENT_AUTOREPLY_MAX_REPLY_CHARS - 1).trimEnd();
  }
  return t;
}

const TONE_INSTRUCTIONS: Record<CommentAutoreplyTone, string> = {
  auto: "Подстрой тон под стиль автора из его профиля и памяти (живой, естественный, без официоза).",
  friendly: "Тон: тёплый, дружелюбный, простой, как в живом разговоре с подписчиком.",
  expert: "Тон: спокойный, уверенный, экспертный, по делу, без занудства и канцелярита.",
  humorous: "Тон: лёгкий, с уместной самоиронией или тёплым юмором, без язвительности.",
};

/** Системный промпт OKI для генерации ответа на комментарий от лица автора. */
export function buildAutoreplySystemPrompt(opts: {
  tone: CommentAutoreplyTone;
  askQuestion: boolean;
  authorContext: string;
  accountUsername: string;
}): string {
  const questionRule = opts.askQuestion
    ? "Если по смыслу уместно, добавь в конце короткий естественный вопрос, чтобы продолжить диалог. Если человек просто поставил смайлик или поблагодарил и вопрос звучал бы натянуто - можно обойтись без него или спросить очень легко."
    : "Не задавай вопросов в конце - ответь коротко, по делу и тепло.";

  return [
    "Ты пишешь короткий ответ на комментарий в Instagram от лица владельца аккаунта.",
    opts.accountUsername ? "Аккаунт автора: @" + opts.accountUsername.replace(/^@/, "") + "." : "",
    TONE_INSTRUCTIONS[opts.tone],
    questionRule,
    "Правила:",
    "- Отвечай на том же языке, на котором написан комментарий зрителя.",
    "- Длина ответа: 1-2 коротких предложения (до 240 символов). Без хэштегов и без ссылок.",
    "- Используй только короткое тире (-), никогда не ставь длинное тире.",
    "- Опирайся на описание ролика и данные об авторе ниже. НИКОГДА не выдумывай факты, цены, сроки, адреса и не обещай скидки или подарки, которых нет в данных автора.",
    "- Если человек спрашивает цену или детали, которых нет в данных автора, предложи написать в директ или уточни детали без выдумок.",
    "- Никогда не упоминай сторонние сервисы, ботов или то, что ответ написал ИИ.",
    "- Верни только готовый текст ответа, без кавычек и пояснений.",
    opts.authorContext ? "\nДанные об авторе и его проекте:\n" + opts.authorContext : "",
  ]
    .filter(Boolean)
    .join("\n");
}
