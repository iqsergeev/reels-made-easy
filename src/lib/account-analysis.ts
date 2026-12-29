/**
 * «Разбор аккаунта» (1.457): чистые правила без сети и базы.
 *
 * Как у конкурентов-аналитиков: привязанный Instagram разбирается ОДИН раз на сервере (профиль, рилсы, просмотры,
 * охваты, сохранения), итог - редактируемый бренд-профиль текстом до 10 000 символов (account_analyses, миграция 0093).
 * Ссылки на рилсы стоят прямо в тексте рядом с выводами, которые на них опираются; сервер оставляет только
 * ссылки из переданного модели набора (профиль и рилсы аккаунта), выдуманные вырезает.
 */
import { sanitizeDashes } from "./hook-text";
import { describeAnomaly, reelAnomalies } from "./account-packaging";

/** Жёсткий предел текста бренд-профиля вместе со ссылками (то же ограничение - CHECK в базе). */
export const BRAND_PROFILE_MAX = 10_000;
/** Сколько символов просим у модели: запас под ссылки и под разброс длины ответа. */
/** С 1.480 короче: длинный ответ не успевал за 5 минут. */
export const BRAND_PROFILE_TARGET = 4_800;
/** Один разбор аккаунта в сутки. */
export const ANALYSIS_COOLDOWN_MS = 24 * 60 * 60 * 1000;
/** Разбор, который «висит» дольше этого (например, сервер перезапустился), считается упавшим. */
export const ANALYSIS_STALE_MS = 15 * 60 * 1000;
/** Модель разбора; если её нет на сервере ИИ - берётся модель по умолчанию (и это пишется в account_analyses.model). */
export const ANALYSIS_MODEL = "gpt-6.3-astra";
/** Запасная лёгкая модель OpenAI, если основной нет (400/404). */
export const ANALYSIS_FALLBACK_MODEL = "gpt-5.4-mini";
/** Сколько последних рилсов уходит модели. */
export const ANALYSIS_REELS_FOR_MODEL = 18;
/** Сколько рилсов храним и показываем. */
export const ANALYSIS_REELS_STORED = 100;

export type AnalysisStatus = "queued" | "running" | "completed" | "failed";

export type AnalysisReel = {
  mediaId: string;
  permalink: string | null;
  caption: string;
  publishedAt: string | null;
  views: number | null;
  reach: number | null;
  saved: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  /** Среднее время просмотра рилса, мс (если сервис его отдал). */
  avgWatchMs?: number | null;
};

export type AnalysisRow = {
  status: AnalysisStatus;
  brand_profile: string | null;
  error: string | null;
  model: string | null;
  started_at: string | null;
  analyzed_at: string | null;
  updated_at: string | null;
  stats: Record<string, unknown> | null;
};

/** Ключ аккаунта в account_analyses / account_reels. */
export function accountKeyOf(platform: string, accountId: string): string {
  return platform + ":" + accountId;
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Ссылка на профиль Instagram по нику. Ник проверяем, чтобы в текст не попало что-то чужое. */
export function instagramProfileUrl(username: string | null | undefined): string | null {
  const u = (username ?? "").trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9._]{1,30}$/.test(u)) return null;
  return "https://www.instagram.com/" + u + "/";
}

/** Только ссылки на сам Instagram (https, instagram.com). Остальное - null. */
export function cleanInstagramUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase();
    if (host !== "instagram.com" && host !== "www.instagram.com") return null;
    const path = u.pathname.endsWith("/") ? u.pathname : u.pathname + "/";
    if (!/^\/[A-Za-z0-9._/-]+\/$/.test(path)) return null;
    return "https://www.instagram.com" + path;
  } catch {
    return null;
  }
}

/** Сравнение ссылок без www, query, якоря и хвостового слеша. */
export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    return host + path;
  } catch {
    return raw.trim().toLowerCase();
  }
}

const TYPE_KEYS = ["mediaType", "media_type", "mediaProductType", "media_product_type", "productType", "contentType", "postType", "type"];

/**
 * Только рилсы и видео: сервис публикации отдаёт в том же списке и сторис (их в разбор, базу и графики не берём).
 * Сторис - по типу (STORY/story) или по ссылке /stories/. Известный тип, но не видео/рилс (фото, карусель) - тоже мимо.
 * Типа нет - оставляем, если ссылка не на сторис.
 */
export function isReelPost(raw: Record<string, unknown>, ig?: Record<string, unknown> | undefined): boolean {
  const types: string[] = [];
  for (const src of [raw, ig ?? {}]) {
    for (const k of TYPE_KEYS) {
      const v = src[k];
      if (typeof v === "string" && v) types.push(v.toLowerCase());
    }
    if (src["isStory"] === true) return false;
  }
  const urls = [raw["platformPostUrl"], ig?.["platformPostUrl"]].filter((u): u is string => typeof u === "string");
  if (urls.some((u) => /\/stories\//i.test(u))) return false;
  if (types.some((t) => t.includes("story") || t.includes("stories"))) return false;
  if (!types.length) return true;
  return types.some((t) => t.includes("reel") || t.includes("video") || t.includes("clip"));
}

/**
 * Посты аккаунта из ответа списка аналитики сервиса публикации (GET /v1/analytics?accountId=).
 * Берём только Instagram; ссылка - platformPostUrl (без неё рилс в тексте не цитируется).
 */
export function parseAnalyticsPosts(body: unknown): AnalysisReel[] {
  const posts = (body as { posts?: unknown })?.posts;
  if (!Array.isArray(posts)) return [];
  const out: AnalysisReel[] = [];
  for (const raw of posts as Array<Record<string, unknown>>) {
    if (!raw || typeof raw !== "object") continue;
    const platforms = Array.isArray(raw["platformAnalytics"])
      ? (raw["platformAnalytics"] as Array<Record<string, unknown>>)
      : [];
    const ig = platforms.find((p) => str(p["platform"]) === "instagram");
    const platform = str(raw["platform"]) || (ig ? "instagram" : "");
    if (platform && platform !== "instagram") continue;
    if (!platform && platforms.length) continue;
    if (!isReelPost(raw, ig)) continue;
    const a = ((ig?.["analytics"] as Record<string, unknown> | undefined) ??
      (raw["analytics"] as Record<string, unknown> | undefined) ??
      {}) as Record<string, unknown>;
    const id =
      str(raw["platformPostId"]) || str(ig?.["platformPostId"]) || str(raw["postId"]) || str(raw["_id"]) || str(raw["id"]);
    if (!/^[A-Za-z0-9_:.-]{1,96}$/.test(id)) continue;
    const published = str(raw["publishedAt"]) || str(ig?.["publishedAt"]);
    out.push({
      mediaId: id,
      permalink: cleanInstagramUrl(ig?.["platformPostUrl"] ?? raw["platformPostUrl"]),
      caption: str(raw["content"]).slice(0, 2_000),
      publishedAt: published && !Number.isNaN(Date.parse(published)) ? new Date(published).toISOString() : null,
      views: num(a["views"]) ?? num(a["impressions"]),
      reach: num(a["reach"]),
      saved: num(a["saves"]) ?? num(a["saved"]),
      likes: num(a["likes"]),
      comments: num(a["comments"]),
      shares: num(a["shares"]),
      avgWatchMs: num(a["igReelsAvgWatchTime"]) || num(a["avgWatchTime"]) || null,
    });
  }
  const seen = new Set<string>();
  return out.filter((r) => (seen.has(r.mediaId) ? false : (seen.add(r.mediaId), true)));
}

/** Число подписчиков аккаунта из того же ответа (accounts[].followerCount), если сервис его отдал. */
export function followersFromAnalytics(body: unknown, accountId: string): number | null {
  const list = (body as { accounts?: unknown })?.accounts;
  if (!Array.isArray(list)) return null;
  const acc = (list as Array<Record<string, unknown>>).find(
    (a) => str(a["_id"]) === accountId || str(a["id"]) === accountId,
  );
  return acc ? (num(acc["followerCount"]) ?? num(acc["followersCount"])) : null;
}

/** Новые сверху. */
export function sortReelsDesc(reels: AnalysisReel[]): AnalysisReel[] {
  return [...reels].sort((a, b) => (Date.parse(b.publishedAt ?? "") || 0) - (Date.parse(a.publishedAt ?? "") || 0));
}

export type AnalysisSummary = {
  reels: number;
  views: number | null;
  reach: number | null;
  saved: number | null;
  medianViews: number | null;
  followers: number | null;
};

const sum = (xs: Array<number | null>): number | null => {
  const ok = xs.filter((x): x is number => x !== null);
  return ok.length ? ok.reduce((s, x) => s + x, 0) : null;
};

export function summarizeReels(reels: AnalysisReel[], followers: number | null): AnalysisSummary {
  const views = reels.map((r) => r.views).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const mid = views.length ? views[Math.floor(views.length / 2)]! : null;
  return {
    reels: reels.length,
    views: sum(reels.map((r) => r.views)),
    reach: sum(reels.map((r) => r.reach)),
    saved: sum(reels.map((r) => r.saved)),
    medianViews: mid,
    followers,
  };
}

export const ANALYSIS_SECTIONS: readonly string[] = [
  "Кто автор и ниша",
  "Аудитория",
  "Форматы, что заходит и почему (с цифрами)",
  "Формулы хуков",
  "Визуальный стиль и монтаж",
  "Тон и язык",
  "Подписи, эмодзи, хэштеги, призывы",
  "Что делать и чего избегать",
  "Правила для директа и комментариев",
  "5 идей рилсов на неделю",
  "Короткий блок «База знаний о тебе для ассистента»",
];

/** Инструкции модели: структура бренд-профиля, ссылки прямо в тексте, предел длины. */
export function analysisInstructions(): string {
  return [
    "Ты - аналитик коротких видео. По данным Instagram-аккаунта составь бренд-профиль автора: это база знаний о тебе, на которую дальше опирается ассистент при придумывании рилсов.",
    "Пиши по-русски, обращайся к автору на «ты». Используй только короткое тире «-», никогда не используй длинное или среднее тире.",
    "Заголовки разделов ровно такие, каждый на отдельной строке. Все 11 разделов обязательны:",
    ...ANALYSIS_SECTIONS.map((s, i) => "## " + (i + 1) + ". " + s),
    "",
    "ССЫЛКИ - обязательно:",
    "- После каждого вывода, который опирается на конкретный рилс или на профиль, сразу в скобках ставь его ссылку из данных, например: «мем про свидание набрал 278 тыс. просмотров (https://www.instagram.com/reel/XXXX/)».",
    "- Ссылки стоят в тексте рядом с выводом. Отдельного списка ссылок в конце не делай.",
    "- Используй только ссылки из блока ДАННЫЕ, дословно. Не придумывай и не меняй ссылки. Если ссылки на рилс нет - не ставь ссылку.",
    "",
    "ПРАВИЛА:",
    "- Опирайся только на данные. Не выдумывай цифры.",
    "- Разделяй факты и гипотезы: каждый пункт начинай с «Факт:» (то, что прямо видно в данных) или «Гипотеза:» (твоё предположение или совет). В разделе 10 пункты без пометок.",
    "- Пункты внутри разделов начинай с «-», не нумеруй их.",
    "- Пиши только про аккаунт из строки «Аккаунт». Не упоминай другие аккаунты и старые ники.",
    "- Метрики с пометкой «аномалия» не используй для выводов и не пересказывай их.",
    "- Видео рилсов ты не видишь - только подписи и цифры; про визуальный стиль пиши как гипотезу из подписей и результатов.",
    "- Без англицизмов вроде CTA, Hook, Outlier, ER. Не упоминай сторонние сервисы.",
    "- Не используй слова «тариф», «Цех», «Производство», «Контент-завод».",
    "- Подписи есть не у всех рилсов, описания профиля нет: где подписи нет, опирайся только на цифры и не придумывай, о чём ролик.",
    "- Без вступлений и заключений вне разделов, без markdown-таблиц.",
    "- Пиши сжато: в каждом разделе 2-4 коротких пункта или предложения, без повторов.",
    "- Весь ответ вместе со ссылками - не больше " + BRAND_PROFILE_TARGET + " символов.",
  ].join("\n");
}

const fmtN = (n: number | null) => (n === null ? "нет данных" : String(n));

/** Данные для модели: профиль и рилсы с метриками и ссылками. allowed - набор ссылок, которые можно цитировать. */
export function buildAnalysisInput(p: {
  username: string | null;
  followers: number | null;
  reels: AnalysisReel[];
  bio?: string | null | undefined;
  audience?: Audience | null | undefined;
  growth?: FollowerPoint[] | null | undefined;
}): { input: string; allowed: string[] } {
  const profile = instagramProfileUrl(p.username);
  const reels = sortReelsDesc(p.reels).slice(0, ANALYSIS_REELS_FOR_MODEL);
  const allowed = [profile, ...reels.map((r) => r.permalink)].filter((u): u is string => Boolean(u));
  const s = summarizeReels(reels, p.followers);
  const lines = [
    "ДАННЫЕ",
    "Аккаунт: " + (p.username ? "@" + p.username.replace(/^@/, "") : "без ника") + (profile ? " (" + profile + ")" : ""),
    "Подписчиков: " + fmtN(p.followers),
    "Рилсов в разборе: " + s.reels + ", медиана просмотров: " + fmtN(s.medianViews),
    p.reels.length > reels.length
      ? "Всего рилсов со статистикой: " + p.reels.length + ". Ниже " + reels.length + " самых новых. Если упоминаешь размер выборки, напиши: «" + reels.length + " последних из " + p.reels.length + "»."
      : "",
    "Описание профиля: " + (p.bio?.trim() ? "«" + sanitizeDashes(p.bio.trim()).slice(0, BIO_MAX) + "»" : "нет"),
    "Аудитория: " + (p.audience ? audienceLine(p.audience) : "нет данных"),
    "Подписчики по дням: " + growthLine(p.growth ?? []),
    "",
    "РИЛСЫ (новые сверху):",
  ];
  reels.forEach((r, i) => {
    const caption = sanitizeDashes(r.caption).replace(/\s+/g, " ").trim().slice(0, 300);
    const bad = reelAnomalies(r);
    const m = (k: "reach" | "saved" | "likes" | "comments" | "shares") => {
      const a = bad.find((x) => x.metric === k);
      return a ? "аномалия (" + describeAnomaly(a) + ", не использовать)" : fmtN(r[k]);
    };
    lines.push(
      [
        String(i + 1) + ".",
        r.publishedAt ? r.publishedAt.slice(0, 10) : "дата неизвестна",
        "| просмотры " + fmtN(r.views),
        "| охват " + m("reach"),
        "| сохранения " + m("saved"),
        "| лайки " + m("likes"),
        "| комментарии " + m("comments"),
        "| репосты " + m("shares"),
        "| ср. время просмотра " + (r.avgWatchMs ? (r.avgWatchMs / 1000).toFixed(1) + " с" : "нет данных"),
        "| ссылка " + (r.permalink ?? "нет"),
        "| подпись: " + (caption ? "«" + caption + "»" : "нет (подписи нет - выводы по этому рилсу только по цифрам)"),
      ].join(" "),
    );
  });
  return { input: lines.join("\n"), allowed };
}

const URL_RE = /https?:\/\/[^\s<>()«»"'\[\]]+/g;
const TRAIL = /[.,;:!?…]+$/;

/**
 * Оставляет в тексте только ссылки из allowed (в каноническом виде), остальные вырезает
 * вместе с опустевшими скобками. removed - сколько ссылок вырезано.
 */
export function filterProfileUrls(text: string, allowed: string[]): { text: string; removed: number; cited: number } {
  const map = new Map(allowed.map((u) => [normalizeUrl(u), u] as const));
  let removed = 0;
  let cited = 0;
  const out = text.replace(URL_RE, (m) => {
    const tail = m.match(TRAIL)?.[0] ?? "";
    const url = tail ? m.slice(0, -tail.length) : m;
    const hit = map.get(normalizeUrl(url));
    if (hit) {
      cited++;
      return hit + tail;
    }
    removed++;
    return tail;
  });
  const cleaned = out
    .replace(/\(\s*[,;]?\s*\)/g, "")
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ");
  return { text: cleaned, removed, cited };
}

/** Режет текст до max по границе абзаца/строки/пробела: ссылка не разрывается посередине. */
export function clampProfile(text: string, max = BRAND_PROFILE_MAX): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const floor = Math.floor(max * 0.6);
  for (const sep of ["\n\n", "\n", ". ", " "]) {
    const i = cut.lastIndexOf(sep);
    if (i >= floor) return cut.slice(0, sep === ". " ? i + 1 : i).trimEnd();
  }
  // Длинное слово без пробелов: убеждаемся, что не оставили обрубок ссылки.
  return cut.replace(/https?:\/\/\S*$/, "").trimEnd();
}

/** Ответ модели → бренд-профиль: тире, ссылки только из набора, предел 10 000. */
export function finalizeBrandProfile(raw: string, allowed: string[]): { text: string; removed: number; cited: number } {
  const noFence = raw.replace(/^\s*\`\`\`[a-z]*\s*/i, "").replace(/\s*\`\`\`\s*$/, "");
  const f = filterProfileUrls(sanitizeDashes(noFence), allowed);
  return { ...f, text: clampProfile(f.text, BRAND_PROFILE_MAX) };
}

/** Текст профиля для показа: куски текста и ссылки (только https). */
export type ProfilePart = { type: "text"; value: string } | { type: "link"; value: string; href: string };

export function linkifyProfile(text: string): ProfilePart[] {
  const parts: ProfilePart[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const tail = m[0].match(TRAIL)?.[0] ?? "";
    const url = tail ? m[0].slice(0, -tail.length) : m[0];
    const start = m.index ?? 0;
    if (start > last) parts.push({ type: "text", value: text.slice(last, start) });
    if (url.startsWith("https://")) parts.push({ type: "link", value: url, href: url });
    else parts.push({ type: "text", value: url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
}

/** Проверка текста, который человек сохраняет сам. */
export function validateBrandProfile(text: unknown): { ok: true; text: string } | { ok: false; error: "too_long" | "bad" } {
  if (typeof text !== "string") return { ok: false, error: "bad" };
  const t = text.replace(/\r\n/g, "\n");
  if (t.length > BRAND_PROFILE_MAX) return { ok: false, error: "too_long" };
  return { ok: true, text: t };
}

/** Можно ли запустить разбор сейчас: busy - идёт, cooldown - сутки ещё не прошли (с датой, когда можно). */
export function analysisGate(
  row: Pick<AnalysisRow, "status" | "started_at" | "analyzed_at"> | null,
  now: Date,
): { ok: true } | { ok: false; reason: "busy" | "cooldown"; nextAt: string | null } {
  if (!row) return { ok: true };
  const started = Date.parse(row.started_at ?? "") || 0;
  if ((row.status === "queued" || row.status === "running") && now.getTime() - started < ANALYSIS_STALE_MS) {
    return { ok: false, reason: "busy", nextAt: null };
  }
  const done = Date.parse(row.analyzed_at ?? "") || 0;
  if (row.status === "completed" && done && now.getTime() - done < ANALYSIS_COOLDOWN_MS) {
    return { ok: false, reason: "cooldown", nextAt: new Date(done + ANALYSIS_COOLDOWN_MS).toISOString() };
  }
  return { ok: true };
}

/** Статус для экрана: «висящий» разбор показываем как упавший. */
export function effectiveStatus(row: Pick<AnalysisRow, "status" | "started_at"> | null, now: Date): AnalysisStatus | null {
  if (!row) return null;
  if ((row.status === "queued" || row.status === "running") && now.getTime() - (Date.parse(row.started_at ?? "") || 0) >= ANALYSIS_STALE_MS) {
    return "failed";
  }
  return row.status;
}

export type ChartPoint = { date: string; label: string; views: number | null; reach: number | null; saved: number | null };

/** Точки графиков: рилсы с датой, старые слева. */
export function chartSeries(reels: AnalysisReel[]): ChartPoint[] {
  return [...reels]
    .filter((r) => r.publishedAt)
    .sort((a, b) => Date.parse(a.publishedAt!) - Date.parse(b.publishedAt!))
    .map((r) => {
      const d = new Date(r.publishedAt!);
      const label = String(d.getUTCDate()).padStart(2, "0") + "." + String(d.getUTCMonth() + 1).padStart(2, "0");
      return { date: r.publishedAt!, label, views: r.views, reach: r.reach, saved: r.saved };
    });
}

/** Описание из шапки профиля: не длиннее 2200 символов (как в Instagram). */
export const BIO_MAX = 2_200;
/** Блок «Аудитория» показываем только от 100 подписчиков (раньше сервис демографию не отдаёт). */
export const AUDIENCE_MIN_FOLLOWERS = 100;

export type AudienceEntry = { label: string; share: number };
export type Audience = { age: AudienceEntry[]; gender: AudienceEntry[]; city: AudienceEntry[] };
export type FollowerPoint = { date: string; followers: number };

const GENDER: Record<string, string> = { f: "Женщины", female: "Женщины", m: "Мужчины", male: "Мужчины", u: "Не указан", unknown: "Не указан" };

function entries(list: unknown, gender = false): AudienceEntry[] {
  if (!Array.isArray(list)) return [];
  const rows = (list as Array<Record<string, unknown>>)
    .map((e) => {
      let label = "";
      for (const k of ["dimension", "key", "name", "label", "value"]) {
        if (typeof e?.[k] === "string" && e[k]) { label = e[k] as string; break; }
      }
      let v: number | null = null;
      for (const k of ["percentage", "percent", "share", "count", "value"]) {
        if (typeof e?.[k] === "number" && Number.isFinite(e[k] as number)) { v = e[k] as number; break; }
      }
      return { label: gender ? (GENDER[label.toLowerCase()] ?? label) : label, v: v ?? 0 };
    })
    .filter((x) => x.label && x.v > 0);
  const total = rows.reduce((t, x) => t + x.v, 0);
  if (!total) return [];
  return rows
    .sort((a, b) => b.v - a.v)
    .slice(0, 5)
    .map((x) => ({ label: x.label.slice(0, 60), share: Math.round((x.v / total) * 1000) / 10 }));
}

/** Демография подписчиков из ответа сервиса: возраст, пол, топ городов (доли в %). null - данных нет. */
export function parseDemographics(body: unknown): Audience | null {
  const d = (body as { demographics?: unknown } | null)?.demographics as Record<string, unknown> | undefined;
  if (!d || typeof d !== "object") return null;
  const a: Audience = { age: entries(d["age"]), gender: entries(d["gender"], true), city: entries(d["city"]) };
  return a.age.length || a.gender.length || a.city.length ? a : null;
}

export function audienceVisible(followers: number | null | undefined, a: Audience | null | undefined): a is Audience {
  if (!a) return false;
  if (typeof followers === "number" && followers < AUDIENCE_MIN_FOLLOWERS) return false;
  return Boolean(a.age.length || a.gender.length || a.city.length);
}

function audienceLine(a: Audience): string {
  const part = (name: string, xs: AudienceEntry[]) => (xs.length ? name + ": " + xs.map((x) => x.label + " " + x.share + "%").join(", ") : "");
  return [part("возраст", a.age), part("пол", a.gender), part("города", a.city)].filter(Boolean).join("; ") || "нет данных";
}

/** Подписчики по дням из ответа follower-stats. Принимает stats[accountId] или accounts[].stats; точки по возрастанию дат. */
export function parseFollowerSeries(body: unknown, accountId: string): FollowerPoint[] {
  const b = body as { stats?: unknown; accounts?: unknown } | null;
  let raw: unknown = null;
  if (b?.stats && typeof b.stats === "object" && !Array.isArray(b.stats)) raw = (b.stats as Record<string, unknown>)[accountId];
  if (!raw && Array.isArray(b?.accounts)) {
    const acc = (b!.accounts as Array<Record<string, unknown>>).find((x) => x?.["_id"] === accountId || x?.["id"] === accountId || x?.["accountId"] === accountId);
    raw = acc?.["stats"] ?? acc?.["data"] ?? null;
  }
  if (!Array.isArray(raw)) return [];
  const out: FollowerPoint[] = [];
  for (const e of raw as Array<Record<string, unknown>>) {
    const date = typeof e?.["date"] === "string" ? (e["date"] as string) : typeof e?.["_id"] === "string" ? (e["_id"] as string) : "";
    const f = num(e?.["followers"]) ?? num(e?.["followerCount"]) ?? num(e?.["count"]) ?? num(e?.["value"]);
    if (!date || Number.isNaN(Date.parse(date)) || f === null) continue;
    out.push({ date: new Date(date).toISOString().slice(0, 10), followers: f });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(-120);
}

function growthLine(g: FollowerPoint[]): string {
  if (g.length < 2) return "нет данных";
  const first = g[0]!, last = g[g.length - 1]!;
  const d = last.followers - first.followers;
  return first.date + ": " + first.followers + " → " + last.date + ": " + last.followers + " (" + (d >= 0 ? "+" : "") + d + ")";
}

/** Ник Instagram: без @ и пробелов, нижний регистр; неверный - null. */
export function normalizeNick(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "").toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(v) ? v : null;
}

/** Среднее время просмотра для списка: «4,2 с». */
export function fmtWatch(ms: number | null | undefined): string | null {
  if (!ms || ms <= 0) return null;
  return (ms / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + " с";
}

/** Вход в «Разбор аккаунта» из меню и кнопки под чатом: с подпиской или владельцу - раздел, иначе заглушка. Сервер проверяет сам. */
export function analysisEntry(p: { plan: string; admin: boolean }): "open" | "paywall" {
  return p.plan === "active" || p.admin ? "open" : "paywall";
}

export type BrandProfileSection = { index: number; title: string; body: string };

const SECTION_HEADING_RE = /^\s*(?:#+\s*)?(?:\*\*)?(\d{1,2})\.\s+(.+?)(?:\*\*)?\s*$/;

/** Разбирает бренд-профиль на структурированные блоки по нумерованным заголовкам «1. ...», «2. ...». */
export function parseBrandProfileSections(text: string): BrandProfileSection[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: BrandProfileSection[] = [];
  let cur: { index: number; title: string; lines: string[] } | null = null;
  // Если заголовки оформлены через #, обычные нумерованные строки - это пункты внутри раздела.
  const hashed = lines.filter((l) => /^\s*#+\s*(?:\*\*)?\d{1,2}\.\s/.test(l)).length >= 2;
  for (const line of lines) {
    const m = line.match(SECTION_HEADING_RE);
    const idx = m ? Number(m[1]) : 0;
    const isHeading = Boolean(m) && (hashed ? /^\s*#/.test(line) : !cur || idx > cur.index);
    if (m && isHeading) {
      if (cur) out.push({ index: cur.index, title: cur.title, body: cur.lines.join("\n").trim() });
      cur = { index: Number(m[1]), title: m[2]!.replace(/\*\*$/g, "").trim(), lines: [] };
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  if (cur) out.push({ index: cur.index, title: cur.title, body: cur.lines.join("\n").trim() });
  const filled = out.filter((s) => s.title && s.body);
  return filled.length >= 2 ? filled : [];
}

/** Номера обязательных разделов, которых нет в тексте. */
export function missingAnalysisSections(text: string): number[] {
  const have = new Set(parseBrandProfileSections(text).map((s) => s.index));
  return ANALYSIS_SECTIONS.map((_, i) => i + 1).filter((i) => !have.has(i));
}

/** Дописывает недостающие разделы из второго ответа и собирает текст по порядку. */
export function mergeAnalysisSections(base: string, extra: string): string {
  const map = new Map<number, BrandProfileSection>();
  for (const s of parseBrandProfileSections(base)) if (!map.has(s.index)) map.set(s.index, s);
  const more = parseBrandProfileSections(extra);
  const single = more.length ? more : (() => {
    const ls = extra.trim().split("\n");
    const m = ls[0]?.match(SECTION_HEADING_RE);
    const body = ls.slice(1).join("\n").trim();
    return m && body ? [{ index: Number(m[1]), title: m[2]!.trim(), body }] : [];
  })();
  for (const s of single) if (!map.has(s.index) && s.index >= 1 && s.index <= ANALYSIS_SECTIONS.length) map.set(s.index, s);
  return [...map.values()].sort((a, b) => a.index - b.index).map((s) => "## " + s.index + ". " + s.title + "\n" + s.body).join("\n\n");
}

/** Пояснение, если роликов в шапке больше, чем вошло в текстовый разбор. */
export function reelCountNote(total: number, analyzed: number): string | null {
  if (!total || !analyzed || total <= analyzed) return null;
  return "Всего найдено роликов со статистикой: " + total + ". Итоговые цифры посчитаны по всем, а текстовый разбор сделан по " + analyzed + " самым новым.";
}

const PROFILE_LINK_RE = /instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?=[\s)»",;]|$)/gi;
const RESERVED = new Set(["reel", "reels", "p", "stories", "explore", "tv"]);

/** Ники профилей Instagram, на которые ссылается текст. */
export function profileHandlesIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(PROFILE_LINK_RE)) {
    const h = m[1]!.toLowerCase();
    if (!RESERVED.has(h)) out.add(h);
  }
  return [...out];
}

/** Заменяет старый ник того же аккаунта на актуальный. */
export function withLiveHandle(text: string, live: string | null | undefined): string {
  const now = normalizeNick(live);
  if (!now || !text) return text;
  const handles = profileHandlesIn(text);
  // Если актуальный ник уже есть в тексте, другие ссылки могли быть добавлены вручную.
  if (handles.includes(now)) return text;
  let out = text;
  for (const old of handles) {
    if (old === now) continue;
    const esc = old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out
      .replace(new RegExp("(instagram\\.com/)" + esc + "(?=/|[\\s)»\",;]|$)", "gi"), "$1" + now)
      .replace(new RegExp("@" + esc + "(?![A-Za-z0-9._])", "gi"), "@" + now);
  }
  return out;
}

/** Портрет из общей памяти, собранный по другому аккаунту, не подмешиваем. */
export function memoryBelongsElsewhere(memory: string, username: string | null | undefined): boolean {
  const now = normalizeNick(username);
  const handles = profileHandlesIn(memory);
  if (handles.length) return !now || !handles.includes(now);
  const lead = memory.slice(0, 400).match(/(?:ведёшь|ведешь|аккаунт)\s+@([A-Za-z0-9._]{2,30})/iu);
  return Boolean(lead && normalizeNick(lead[1]) !== now);
}

/** Выбирает короткий главный инсайт из структурированных блоков профиля (только реальный текст, без выдумок). */
export function pickKeyInsight(sections: BrandProfileSection[]): string | null {
  if (!sections.length) return null;
  const pick =
    sections.find((s) => /память для ассистента|база знаний о тебе для ассистента/i.test(s.title)) ??
    sections.find((s) => /форматы|что заходит/i.test(s.title)) ??
    sections[0]!;
  const clean = pick.body.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (clean.length <= 240) return clean;
  const cut = clean.slice(0, 240);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (stop >= 80) return cut.slice(0, stop + 1).trim();
  const space = cut.lastIndexOf(" ");
  return (space >= 80 ? cut.slice(0, space) : cut).replace(/https?:\/\/\S*$/, "").trim() + "…";
}

export type DashboardMetric = { key: "views" | "median" | "reach" | "saved" | "followers"; label: string; value: number };

/** Реальные KPI-плитки для дашборда «Базы знаний о тебе». Пропускает метрики без данных - никаких заглушек и выдуманных цифр. */
export function extractDashboardMetrics(
  stats: { views?: number | null; reach?: number | null; saved?: number | null; medianViews?: number | null; followers?: number | null },
  reels: AnalysisReel[],
  accountFollowers: number | null | undefined,
): DashboardMetric[] {
  const s = reels.length ? summarizeReels(reels, accountFollowers ?? null) : null;
  const views = typeof stats.views === "number" ? stats.views : s?.views ?? null;
  const median = typeof stats.medianViews === "number" ? stats.medianViews : s?.medianViews ?? null;
  const reach = typeof stats.reach === "number" ? stats.reach : s?.reach ?? null;
  const saved = typeof stats.saved === "number" ? stats.saved : s?.saved ?? null;
  const followers = typeof stats.followers === "number" ? stats.followers : typeof accountFollowers === "number" ? accountFollowers : null;

  const out: DashboardMetric[] = [];
  if (typeof views === "number") out.push({ key: "views", label: "Просмотры", value: views });
  if (typeof median === "number") out.push({ key: "median", label: "Медиана просмотров", value: median });
  else if (typeof reach === "number") out.push({ key: "reach", label: "Охват", value: reach });
  if (typeof saved === "number") out.push({ key: "saved", label: "Сохранения", value: saved });
  if (typeof followers === "number") out.push({ key: "followers", label: "Подписчики", value: followers });
  return out.slice(0, 4);
}

/** Топ рилсов по реальным просмотрам (для горизонтальных баров в блоке контента). */
export function topReelsByViews(reels: AnalysisReel[], limit = 4): AnalysisReel[] {
  return [...reels]
    .filter((r) => typeof r.views === "number" && r.views > 0)
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, limit);
}

/** Инициалы аккаунта для монохромного аватара. */
export function accountInitials(username: string | null | undefined): string {
  const clean = (username ?? "").replace(/^@/, "").trim();
  if (!clean) return "IG";
  const parts = clean.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}
