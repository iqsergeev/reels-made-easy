/**
 * Вопросы помощнику и небольшой разговор в чате («Тут?», «Ок», «Что в календаре?»):
 * это не ответы онбординга, поэтому они хранятся отдельно (onboarding_chats.help_turns,
 * миграция 0047) и после перезагрузки встают в ленту на своё место по времени.
 */
import type { HelpAnswer, HelpBilling, HelpCardItem, HelpSection } from "./cabinet-help";
import { normalizeOkiAnswerDashes } from "./oki-dashes";
import { isHelpSection } from "./cabinet-help";
import type { OkiActKind } from "./oki-act";
import { chatMessageHasVideo } from "./chat-attachment-parse";

export type StoredHelpTurn = {
  id: string;
  at: number;
  user: string;
  section?: HelpSection;
  answer?: HelpAnswer;
  /** Ссылка на свою заготовку, только в истории конкретного диалога. URL не сохраняем. */
  workshopDraftId?: string;
  /** Снимок разбора собирает только сервер. Не отправляем его в зеркало обычных сообщений. */
  analysisAccountId?: string;
  /** Шаг чата «Видео с подложкой» (воронка или поток): только в истории своего диалога. */
  podlozhkaState?: string;
};

const PODLOZHKA_STATE_MAX = 60_000;
/** Снимок шага хранится JSON-строкой: воронка («funnel») или поток («flow»). */
function cleanPodlozhkaState(raw: unknown): string | null {
  try {
    const json = typeof raw === "string" ? raw : raw && typeof raw === "object" ? JSON.stringify(raw) : "";
    if (!json || json.length > PODLOZHKA_STATE_MAX) return null;
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const kind = (parsed as Record<string, unknown>)["kind"];
    return kind === "funnel" || kind === "flow" || kind === "story" ? json : null;
  } catch {
    return null;
  }
}

/** Разобрать сохранённый снимок шага «Видео с подложкой». */
export function readPodlozhkaState(raw: string | undefined): { kind: "funnel" | "flow" | "story"; [k: string]: unknown } | null {
  const json = raw ? cleanPodlozhkaState(raw) : null;
  return json ? (JSON.parse(json) as { kind: "funnel" | "flow" | "story" }) : null;
}

/** Сколько последних ходов храним. */
export const HELP_TURNS_KEPT = 60;
const USER_MAX = 500;
/** Потолок длины сохранённого ответа OKI (достаточно для 10-слайдных каруселей и длинных контент-планов без обрезки). */
export const HELP_ANSWER_TEXT_MAX = 24_000;
const TEXT_MAX = HELP_ANSWER_TEXT_MAX;

function str(v: unknown, max: number): string | null {
  return typeof v === "string" ? v.slice(0, max) : null;
}

function cleanItem(raw: unknown): HelpCardItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = str(r["id"], 100);
  const hook = str(r["hook"], 600);
  if (!id || hook === null) return null;
  const platform = r["platform"];
  return {
    id,
    hook,
    time: str(r["time"], 40) ?? "",
    // Подписанные ссылки на обложки истекают и в базе не храним.
    posterUrl: null,
    platform: platform === "instagram" || platform === "tiktok" || platform === "facebook" ? platform : null,
    handle: str(r["handle"], 100),
    day: str(r["day"], 20),
  };
}

/** Цена ответа и остаток (строка под ответом OKI): только целые неотрицательные числа. */
export function cleanBilling(raw: unknown): HelpBilling | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
  const credits = int(r["credits"]);
  if (credits === null) return undefined;
  const balance = int(r["balance"]);
  const plan = r["plan"] === "paid" || r["plan"] === "free" || r["plan"] === "admin" ? r["plan"] : null;
  const allowance = int(r["allowance"]);
  const periodEnd = typeof r["periodEnd"] === "string" && !Number.isNaN(Date.parse(r["periodEnd"])) ? r["periodEnd"].slice(0, 40) : null;
  return {
    credits,
    balance,
    ...(r["admin"] === true ? { admin: true as const } : {}),
    ...(plan ? { plan } : {}),
    ...(allowance !== null ? { allowance } : {}),
    ...(periodEnd ? { periodEnd } : {}),
  };
}

function cleanAnswer(raw: unknown): HelpAnswer | undefined {
  const body = cleanAnswerBody(raw);
  if (!body) return undefined;
  const answer = normalizeOkiAnswerDashes(body);
  const billing = cleanBilling((raw as Record<string, unknown>)["billing"]);
  return billing ? { ...answer, billing } : answer;
}

function cleanAnswerBody(raw: unknown): HelpAnswer | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (r["kind"] === "text") {
    const text = str(r["text"], TEXT_MAX);
    const cta = r["cta"];
    const observations = Array.isArray(r["observations"])
      ? r["observations"].filter((item): item is string => typeof item === "string" && item.trim().length > 0).slice(0, 3)
      : [];
    return text
      ? {
          kind: "text",
          text,
          ...(cta === "analyze_account" || cta === "unpack" || cta === "product_reel" || cta === "describe_product" || cta === "connect_account" || cta === "retry_help" || cta === "subscription_basic" || cta === "subscription_full" ? { cta } : {}),
          ...(observations.length ? { observations } : {}),
        }
      : undefined;
  }
  if (r["kind"] === "hooks") {
    const text = str(r["text"], TEXT_MAX);
    const items = Array.isArray(r["items"])
      ? r["items"].flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const row = item as Record<string, unknown>;
          const hook = str(row["text"], 180);
          const label = str(row["label"], 40);
          const angle = str(row["angle"], 20);
          return hook && label && angle ? [{ angle, label, text: hook }] : [];
        }).slice(0, 3)
      : [];
    return text && items.length === 3 ? { kind: "hooks", text, items } : undefined;
  }
  if (r["kind"] === "ask_act") {
    const text = str(r["text"], TEXT_MAX);
    const action = r["action"];
    const allowed: OkiActKind[] = ["hooks", "collect", "publish", "unpack", "generic"];
    if (!text || typeof action !== "string" || !allowed.includes(action as OkiActKind)) return undefined;
    return { kind: "ask_act", text, action: action as OkiActKind };
  }
  if (r["kind"] === "cards") {
    const items = Array.isArray(r["items"]) ? r["items"].map(cleanItem).filter((x): x is HelpCardItem => !!x).slice(0, 20) : [];
    const more = typeof r["more"] === "number" && Number.isFinite(r["more"]) ? Math.max(0, Math.floor(r["more"])) : 0;
    const calendarDay = str(r["calendarDay"], 20);
    return {
      kind: "cards",
      summary: str(r["summary"], TEXT_MAX) ?? "",
      items,
      more,
      ...(calendarDay ? { calendarDay } : {}),
    };
  }
  return undefined;
}

export function cleanHelpTurn(raw: unknown): StoredHelpTurn | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = str(r["id"], 80);
  const user = str(r["user"], USER_MAX)?.trim();
  const at = typeof r["at"] === "number" && Number.isFinite(r["at"]) ? Math.floor(r["at"]) : null;
  if (!id || !user || at === null || at <= 0) return null;
  const section = typeof r["section"] === "string" && isHelpSection(r["section"]) ? (r["section"] as HelpSection) : undefined;
  const answer = cleanAnswer(r["answer"]);
  const candidate = r["workshopDraftId"];
  const workshopDraftId = typeof candidate === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(candidate) ? candidate : null;
  const account = r["analysisAccountId"];
  const analysisAccountId = id.startsWith("analysis-") && !workshopDraftId &&
    answer?.kind === "text" && answer.cta === "product_reel" &&
    typeof account === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(account) ? account : null;
  const podlozhkaState = cleanPodlozhkaState(r["podlozhkaState"]);
  return { id, at, user, ...(section ? { section } : {}), ...(answer ? { answer } : {}),
    ...(workshopDraftId ? { workshopDraftId } : {}), ...(analysisAccountId ? { analysisAccountId } : {}),
    ...(podlozhkaState ? { podlozhkaState } : {}) };
}

export function parseHelpTurns(raw: unknown): StoredHelpTurn[] {
  if (!Array.isArray(raw)) return [];
  const out = raw.map(cleanHelpTurn).filter((t): t is StoredHelpTurn => !!t);
  return out.sort((a, b) => a.at - b.at).slice(-HELP_TURNS_KEPT);
}

/** Добавить ход или обновить его ответ (тот же id), по времени, последние HELP_TURNS_KEPT. */
export function upsertHelpTurn(list: readonly StoredHelpTurn[], turn: StoredHelpTurn): StoredHelpTurn[] {
  const prev = list.find((t) => t.id === turn.id);
  const merged: StoredHelpTurn = prev && !turn.answer && prev.answer ? { ...turn, answer: prev.answer } : turn;
  const rest = list.filter((t) => t.id !== turn.id);
  return [...rest, merged].sort((a, b) => a.at - b.at).slice(-HELP_TURNS_KEPT);
}

/** Ход без ответа младше этого ещё ждёт ответа сервера (после перезагрузки крутим точки и опрашиваем). */
export const HELP_TURN_PENDING_MS = 3 * 60 * 1000;

const DUPLICATE_TURN_MS = 8_000;

function answerText(answer: HelpAnswer | undefined): string {
  if (!answer) return "";
  return answer.kind === "cards" ? answer.summary : answer.text;
}

function isMediaplanChipPrompt(user: string): boolean {
  const text = user.trim().toLowerCase();
  return text === "поставить в медиаплан" || text === "add to media plan";
}

/**
 * Убрать случайный повтор: тот же вопрос и тот же ответ подряд за несколько секунд,
 * либо нажатие «Поставить в медиаплан» без видео, если OKI ответил тем же текстом.
 * Повтор того же вопроса позже и другой ответ не трогаем.
 */
export function collapseDuplicateChatTurns<T extends { at: number; user: string; answer?: HelpAnswer }>(
  turns: readonly T[],
): T[] {
  const out: T[] = [];
  for (const turn of turns) {
    const prev = out[out.length - 1];
    if (prev) {
      const sameUser = prev.user.trim() === turn.user.trim();
      const sameAnswer = Boolean(answerText(prev.answer)) && answerText(prev.answer) === answerText(turn.answer);
      if (sameUser && sameAnswer && turn.at - prev.at <= DUPLICATE_TURN_MS) continue;
      if (
        sameAnswer &&
        isMediaplanChipPrompt(turn.user) &&
        !chatMessageHasVideo(turn.user) &&
        !chatMessageHasVideo(prev.user)
      ) {
        continue;
      }
    }
    out.push(turn);
  }
  return out;
}

/** Ответ в ленте на просьбу переписать хуки после итогов: одинаковый у сервера и браузера. */
export function rewriteReplyText(
  results: { headlines: { text: string }[]; hooks: { text: string }[] } | null | undefined,
  lang: "ru" | "en",
): string {
  const list = (results?.headlines.length ? results.headlines : results?.hooks ?? []).slice(0, 5);
  if (!list.length)
    return lang === "en" ? "I could not rewrite the hooks. Try again." : "Не получилось переписать хуки. Попробуй ещё раз.";
  const head = lang === "en" ? "Rewrote the hooks for your request:" : "Переписал хуки под твою просьбу:";
  return [head, ...list.map((h, i) => `${i + 1}. ${h.text}`)].join("\n");
}
