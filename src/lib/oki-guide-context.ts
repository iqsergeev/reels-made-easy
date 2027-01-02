import type { GuideSession, GuideSetupFacts } from "./oki-guide";
import type { OnbLinkReport } from "./onboarding-chat";

const NOT_HANDLES = new Set([
  "ok", "okay", "yes", "no", "hi", "hello", "hey", "skip", "stop", "next", "start", "done",
  "ready", "go", "later", "cancel", "help", "oki", "thanks", "thank", "yep", "nope",
  "p", "reel", "reels", "stories", "explore", "instagram", "tiktok",
]);

const normalize = (s: string) => s.toLowerCase().replace(/ё/g, "е");

function valid(h: string): string | null {
  const v = h.replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(v)) return null;
  if (v.startsWith(".") || v.endsWith(".") || v.includes("..")) return null;
  if (/^(p|reel|reels|stories|explore)$/.test(v)) return null;
  return v;
}

/** Ник Instagram: @ник, ссылка или просто ник на шаге разбора. */
export function parseGuideInstagramHandle(text: string, allowBare: boolean): string | null {
  let t = text.trim().replace(/^["'«“]+|["'»”]+$/g, "").trim();
  let prefixed = false;
  const prefix = t.match(
    /^(?:(?:пожалуйста|давай|oki|оки)[,\s]+)*(разбери(?:\s+(?:мой\s+)?(?:аккаунт|профиль))?|проанализируй(?:\s+(?:мой\s+)?(?:аккаунт|профиль))?|сделай\s+разбор(?:\s+(?:моего\s+)?(?:аккаунта|профиля))?|хочу\s+разобрать(?:\s+(?:мой\s+)?(?:аккаунт|профиль))?|(?:мой\s+)?(?:аккаунт|профиль|ник|никнейм|инстаграм|инстаграмм|instagram)\s*[:-]?|analyze(?:\s+(?:my\s+)?account)?|analyse(?:\s+(?:my\s+)?account)?)\s+(.+)$/iu,
  );
  if (prefix?.[1] && prefix[2]) {
    const isRequest = /^(разбери|проанализируй|сделай|хочу|analyze|analyse)/iu.test(prefix[1]);
    if (isRequest || allowBare) {
      t = prefix[2].trim();
      prefixed = true;
    }
  }
  t = t.replace(/[!?]+$/, "").trim();
  const url = t.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([A-Za-z0-9._]+)\/?(?:\?[^\s]*)?$/i);
  if (url?.[1]) return valid(url[1]);
  if (/^@[A-Za-z0-9._]{1,30}$/.test(t)) return valid(t);
  if ((allowBare || prefixed) && /^[A-Za-z0-9._]{1,30}$/.test(t)) {
    if (!prefixed && NOT_HANDLES.has(t.toLowerCase())) return null;
    return valid(t);
  }
  return null;
}

export function isGuideAnalysisContext(session: GuideSession): boolean {
  if (session.currentStep === "analysis") return true;
  const users = session.messages;
  let previous: (typeof users)[number] | undefined;
  for (let i = users.length - 1; i >= 0; i--) {
    if (users[i]!.role === "assistant") {
      previous = users[i];
      break;
    }
  }
  if (previous?.widget?.type === "pending_action" && previous.widget.action.kind === "analysis") return true;
  if (previous && /^(Запустил разбор|Не получилось разобрать|Напиши сюда ник)/u.test(previous.text)) return true;
  if (previous && /Пришли сюда ник Instagram/u.test(previous.text)) return true;
  return false;
}

const tidy = (s: string | undefined | null, max = 240) => {
  const t = (s ?? "").replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "..." : t;
};

export function guidePublicAnalysis(
  handle: string,
  report: OnbLinkReport | null,
): { ok: true; text: string } | { ok: false; text: string } {
  const row = report?.results[0];
  const summary = report?.summary;
  if (row?.ok && (row.title || summary?.topic || summary?.points.length)) {
    const lines = [
      "Глянул @" + handle + " по открытым данным, без подключения аккаунта.",
      row.title ? "- Профиль: " + tidy(row.title) : "",
      summary?.topic ? "- Тема: " + tidy(summary.topic) : "",
      summary?.audience ? "- Аудитория: " + tidy(summary.audience) : "",
      summary?.tone ? "- Тон: " + tidy(summary.tone) : "",
      ...(summary?.points ?? []).slice(0, 3).map((p) => "- " + tidy(p.text)),
    ].filter(Boolean);
    if (!summary) lines.push("Подробный разбор сейчас подготовить не получилось - выше только открытые данные профиля.");
    lines.push("Можешь прислать другой ник или написать, что дальше переходим к подложкам.");
    return { ok: true, text: lines.join("\n") };
  }
  let reason: string;
  if (!report) reason = "проверка заняла слишком много времени или сервер не ответил.";
  else if (row?.reason === "blocked")
    reason = "Instagram не отдал открытые данные профиля. Так бывает, если профиль закрыт, такого ника нет или Instagram временно ограничил просмотр.";
  else if (row?.reason === "limit") reason = "сейчас слишком много запросов к данным Instagram. Попробуй чуть позже.";
  else if (row?.reason === "error") reason = "страница профиля не открылась - сервер не смог связаться с Instagram.";
  else if (row?.reason === "empty" && !row.ok) reason = "профиль не найден или на его открытой странице нет данных для разбора.";
  else reason = "на открытой странице профиля не нашлось данных для разбора.";
  return {
    ok: false,
    text: "Не получилось разобрать @" + handle + ": " + reason + " Пришли сюда ник Instagram ещё раз - можно с @ или без.",
  };
}

const SOCIAL = "(?:соц\\.?\\s*сети|социальные\\s+сети|соцсети|аккаунты?|инстаграм(?:м)?|instagram|тик\\s?ток|tiktok|facebook|фейсбук)";
const CONNECTED = "(?:подключен(?:ы|а|о)?|привязан(?:ы|а|о)?|подключил(?:а|и)?|подключились|привязал(?:а|и)?|соединен(?:ы|а)?)";
const FORWARD = new RegExp(SOCIAL + "[^.!?\\n]{0,65}?" + CONNECTED + "|(?:" + CONNECTED + ")[^.!?\\n]{0,35}?" + SOCIAL, "giu");

export function claimsSocialConnected(sentence: string): boolean {
  const s = normalize(sentence);
  if (/\?\s*$/.test(s)) return false;
  for (const m of s.matchAll(FORWARD)) {
    const part = m[0];
    const before = s.slice(Math.max(0, (m.index ?? 0) - 22), m.index ?? 0);
    if (/(?:не|нет|без)\s+(?:\S+\s+){0,2}$/.test(before)) continue;
    if (/(?:^|\s)не\s+(?:подключ|привяз|соедин)/.test(part)) continue;
    if (/(?:^|\s)(?:если|когда|чтобы|нужно|надо|можно|будет|будут|после)\s/.test(part)) continue;
    if (/(?:если|когда|чтобы|как только)\s*$/.test(before)) continue;
    return true;
  }
  if (/(?:^|\s)(?:подключение|подключения)\s+(?:успешно\s+)?(?:выполнено|завершено|готово|прошло)/u.test(s)) return true;
  return /(?:вижу|нашел|нашла|нашли)\s+(?:твои\s+|твой\s+)?подключенн\S+/u.test(s) && !/не\s+(?:вижу|нашел)/u.test(s);
}

function platformOf(sentence: string): string | null {
  const s = normalize(sentence);
  const found: string[] = [];
  if (/инстаграм|instagram/.test(s)) found.push("instagram");
  if (/тик\s?ток|tiktok/.test(s)) found.push("tiktok");
  if (/facebook|фейсбук/.test(s)) found.push("facebook");
  return found.length === 1 && !/соц/.test(s) ? found[0]! : null;
}

export function guardGuideSocialClaims(text: string, facts: GuideSetupFacts): { text: string; changed: boolean } {
  const parts = text.split(/(?<=[.!?])\s+|\n/);
  let changed = false;
  const out: string[] = [];
  for (const part of parts) {
    if (claimsSocialConnected(part)) {
      const platform = platformOf(part);
      const connected = facts.accounts.filter((a) => !platform || a.platform === platform);
      if (facts.accountsUnknown || connected.length === 0) {
        if (!changed) {
          out.push(
            facts.accountsUnknown
              ? "Не получилось проверить подключение соцсетей. Нажми «Проверить подключение» на карточке ниже."
              : "Подключённых соцсетей пока нет. Можешь подключить аккаунт на карточке ниже. Пришли сюда ник Instagram, если хочешь разобрать открытый профиль без подключения.",
          );
        }
        changed = true;
        continue;
      }
    }
    out.push(part);
  }
  return changed ? { text: out.join(" ").trim(), changed: true } : { text, changed: false };
}

export function mentionsGuideBackings(text: string): boolean {
  return /(?:вот|ниже|показываю|посмотри)[^.!?\n]{0,40}(?:подлож|видео-?фон)|(?:твои|ваши)\s+(?:\d+\s+)?подлож|(?:подлож\S*|видео-?фон\S*)\s*(?:\(\d+[^)]*\))?\s*(?:уже\s+)?(?:готов|загружен|сохранен)/iu.test(
    normalize(text),
  );
}

export function wantsGuideBackings(text: string): boolean {
  const s = normalize(text);
  if (/(?:покажи|показать|открой|глянуть|посмотреть)[^.!?\n]{0,45}(?:подлож|поддож|подлаж|видео-?фон)/u.test(s)) return true;
  return /(?:загрузил|загрузила|закинул|закинула|добавил|добавила|отправил|отправила)[^.!?\n]{0,45}(?:подлож|видео-?фон)/u.test(s);
}

export function manualPublishIntent(text: string): boolean {
  const s = normalize(text);
  if (/\?/.test(s)) return false;
  return (
    /(?:^|[^\p{L}])(?:опубликую|публикую|выложу|выкладываю)\s+(?:все\s+)?(?:сам|сама|самостоятельно|вручную)/u.test(s) ||
    /(?:буду|хочу|выбрал|выбрала|выбираю)\s+(?:(?:сам|сама|самостоятельно|вручную)\s+)?(?:публиковать|опубликовать|выкладывать|выложить)(?:\s+(?:все\s+)?(?:сам|сама|самостоятельно|вручную)|(?=\s*$|[.!,]))/u.test(s) && /сам|вручную/u.test(s) ||
    /^\s*(?:опубликовать|публиковать|публикация)\s+(?:сам|сама|вручную|самостоятельно)[.!\s]*$/u.test(s) ||
    /^\s*(?:ручная публикация|публикация вручную)[.!\s]*$/u.test(s)
  );
}

export function wantsGuideMediaPlan(text: string): boolean {
  const s = normalize(text);
  return (
    /(?:покажи|посмотреть|открой|составь|сделай|настрой|установи|предложи|создай)[^.!?\n]{0,30}(?:медиа\s?-?план|расписание\s+публикаций)/u.test(s) ||
    /что\s+(?:ты\s+)?(?:будешь|собираешься|планируешь)\s+(?:автоматически\s+)?(?:выкладывать|публиковать|опубликовать)/u.test(s)
  );
}

/** Убираем повторную просьбу загрузить файлы и советы открыть другие разделы. */
export function guideBackingReply(text: string, facts: GuideSetupFacts): string {
  if (facts.backingsCount <= 0) {
    return "Пока не вижу сохранённых подложек. Если видео ещё загружается, подожди - оно появится здесь автоматически.";
  }
  const pieces = text.split(/(?<=[.!?])\s+|\n/).filter(Boolean);
  const kept = pieces.filter((p) => {
    const s = normalize(p);
    if (/(?:загрузи|закинь|скинь|кинь|добавь|пришли|выбери|отправь)[^.!?\n]{0,60}(?:видео|подлож|файл|фон)/u.test(s) && !/не\s+(?:нужно|надо)/u.test(s)) return false;
    if (/подложки\s+загружены\?/u.test(s)) return false;
    if (/(?:перейд|перейт|открой|зайди|загляни|посмотри|найдешь|доступн|лежат|смотри)[^.!?\n]{0,65}(?:раздел|вкладк|моем контенте|мой контент|график|календар|медиаплан|библиотек)/u.test(s)) return false;
    if (/cabinet:|\]\(|https?:\/\//u.test(p)) return false;
    return true;
  });
  let result = kept.join(" ").trim();
  if (!result || !mentionsGuideBackings(result)) {
    result = ("Вот твои подложки (" + String(facts.backingsCount) + "). Их можно посмотреть прямо здесь.\n" + result).trim();
  }
  return result;
}

export type GuidePlanItem = {
  id: string;
  title: string;
  caption: string;
  scheduledFor: string | null;
  kind: "reel" | "backing" | "generated";
  scheduled?: boolean | undefined;
};

/** Предварительный план: уже назначенные публикации и свободные будущие слоты. Ничего не записывает. */
export function buildGuidePlanPreview(items: GuidePlanItem[], slots: string[], now: number): GuidePlanItem[] {
  const scheduled = items.filter((i) => i.scheduledFor && Date.parse(i.scheduledFor) > now);
  const used = new Set(scheduled.map((i) => Date.parse(i.scheduledFor!)));
  const result = scheduled.slice(0, 6);
  const pending = items.filter((i) => !scheduled.includes(i));
  const times = (slots.length ? slots : ["09:00", "13:00", "18:00"]).filter((t) => /^\d{2}:\d{2}$/.test(t)).sort();
  const free: string[] = [];
  for (let day = 0; day < 8 && free.length < 6; day++) {
    const key = new Date(now + 3 * 3600_000 + day * 86400_000).toISOString().slice(0, 10);
    for (const t of times) {
      const ms = Date.parse(key + "T" + t + ":00+03:00");
      if (ms > now && !used.has(ms)) free.push(new Date(ms).toISOString());
    }
  }
  for (const item of pending) {
    if (result.length >= 6 || !free.length) break;
    result.push({ ...item, scheduledFor: free.shift()!, scheduled: false });
  }
  return result.sort((a, b) => Date.parse(a.scheduledFor ?? "") - Date.parse(b.scheduledFor ?? ""));
}
