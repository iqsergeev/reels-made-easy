/**
 * Сюжетный ролик: бриф, сценарий, сцены, смета. Чистый модуль без сети.
 */

export const STORY_DURATIONS = [30, 40, 60, 90] as const;
export type StoryDuration = (typeof STORY_DURATIONS)[number];

export type StoryBrief = {
  niche: string;
  product: string;
  audience: string;
  pain: string;
  topic: string;
  goal: string;
  duration: StoryDuration;
  cta: string;
  style: string;
};

export type StoryCrop = "center" | "left" | "right" | "top" | "bottom";
export const STORY_CROPS: readonly StoryCrop[] = ["center", "left", "right", "top", "bottom"];

export type StoryScene = {
  id: string;
  voice: string;
  plate: string;
  query: string;
  assetId: string;
  crop: StoryCrop;
  duration: number;
};

export type StoryAssetKind = "image" | "video";

/** Клиентское представление исходника: без внутренних адресов библиотек. */
export type StoryAssetView = {
  id: string;
  kind: StoryAssetKind;
  origin: "own" | "stock";
  license: string;
  label: string;
  url: string | null;
};

export type StoryStatus = "draft" | "voicing" | "queued" | "processing" | "ready" | "failed";

export type StoryQc = { ok: boolean; checks: { id: string; ok: boolean }[] };

export type StoryProjectView = {
  id: string;
  status: StoryStatus;
  brief: StoryBrief;
  hook: string;
  caption: string;
  scenes: StoryScene[];
  assets: StoryAssetView[];
  source: "stock" | "own";
  voiceId: string;
  musicId: string;
  estimate: StoryEstimate;
  videoUrl: string | null;
  durationSec: number | null;
  qc: StoryQc | null;
  error: string | null;
  plannedAt: string | null;
  updatedAt: string;
};

export const STORY_VOICES = [
  { id: "warm", name: "Тёплый", hint: "женский, мягкий" },
  { id: "bright", name: "Яркий", hint: "женский, энергичный" },
  { id: "deep", name: "Уверенный", hint: "мужской, глубокий" },
  { id: "lively", name: "Живой", hint: "мужской, бодрый" },
  { id: "calm", name: "Спокойный", hint: "ровный, нейтральный" },
] as const;
export type StoryVoiceId = (typeof STORY_VOICES)[number]["id"];

export const STORY_MUSIC = [
  { id: "soft", name: "Мягкая" },
  { id: "light", name: "Лёгкая" },
  { id: "chill", name: "Спокойная" },
  { id: "drive", name: "Бодрая" },
] as const;
export type StoryMusicId = (typeof STORY_MUSIC)[number]["id"];

export function isStoryVoice(v: unknown): v is StoryVoiceId {
  return STORY_VOICES.some((x) => x.id === v);
}
export function isStoryMusic(v: unknown): v is StoryMusicId {
  return STORY_MUSIC.some((x) => x.id === v);
}

export function cleanStoryText(raw: unknown, max = 600): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/\u0301/g, "")
    .replace(/#[\p{L}\p{N}_]+/gu, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function nearestStoryDuration(sec: number): StoryDuration {
  if (!Number.isFinite(sec) || sec <= 0) return 40;
  return STORY_DURATIONS.reduce(
    (best, d) => (Math.abs(d - sec) < Math.abs(best - sec) ? d : best),
    30 as StoryDuration,
  );
}

export function normalizeStoryBrief(raw: Partial<Record<keyof StoryBrief, unknown>>): StoryBrief {
  const d = Number(raw.duration);
  return {
    niche: cleanStoryText(raw.niche, 160),
    product: cleanStoryText(raw.product, 500),
    audience: cleanStoryText(raw.audience, 200),
    pain: cleanStoryText(raw.pain, 240),
    topic: cleanStoryText(raw.topic, 200),
    goal: cleanStoryText(raw.goal, 200),
    duration: nearestStoryDuration(d),
    cta: cleanStoryText(raw.cta, 160),
    style: cleanStoryText(raw.style, 120),
  };
}

/** Обязательные поля брифа: остальное OKI выводит из сказанного. */
export function missingStoryBrief(b: StoryBrief): ("niche" | "topic" | "cta")[] {
  const out: ("niche" | "topic" | "cta")[] = [];
  if (!b.niche) out.push("niche");
  if (!b.topic) out.push("topic");
  if (!b.cta) out.push("cta");
  return out;
}

export function storySceneCount(duration: StoryDuration): number {
  return duration === 30 ? 6 : duration === 40 ? 8 : duration === 60 ? 10 : 12;
}

/** Сколько знаков речи укладывается в ролик. */
export function storySpeechBudget(duration: StoryDuration): number {
  return Math.round((duration - 2) * 14);
}

export function storyScript(scenes: readonly Pick<StoryScene, "voice">[]): string {
  return scenes
    .map((s) => s.voice.trim())
    .filter(Boolean)
    .join(" ");
}

export function storyWords(text: string): string[] {
  return cleanStoryText(text, 4000).split(" ").filter(Boolean);
}

export function estimateSceneDurations(scenes: StoryScene[], total: number): StoryScene[] {
  const weights = scenes.map((s) => Math.max(10, s.voice.length));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return scenes.map((s, i) => ({
    ...s,
    duration: Math.round((weights[i]! / sum) * total * 10) / 10,
  }));
}

/** Ключевое слово призыва, которое обязано прозвучать в финале. */
export function storyCtaKeyword(cta: string): string {
  const quoted = /[«"']([^»"']{2,40})[»"']/.exec(cta)?.[1];
  if (quoted) return quoted.trim();
  const caps = /(?:^|\s)([А-ЯЁA-Z]{3,})(?=\s|$|[.,!])/u.exec(cta)?.[1];
  return caps ?? "";
}

export function storyHasCta(scenes: readonly StoryScene[], cta: string): boolean {
  const last = scenes[scenes.length - 1];
  if (!last || !last.voice.trim()) return false;
  const key = storyCtaKeyword(cta);
  if (!key) return true;
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Ключевое слово должно прозвучать именно как призыв: в кавычках или после глагола действия.
  const quoted = new RegExp(`[«"']\\s*${esc}\\s*[»"']`, "i").test(last.voice);
  const action = new RegExp(
    `(напиш|пиш|пришл|отправ|назов|оставь|скажи|набер|введ)\\S*\\s+(\\S+\\s+){0,3}${esc}`,
    "i",
  ).test(last.voice);
  return quoted || action;
}

function ctaSentence(cta: string, key: string): string {
  const t = cta.trim();
  if (t.split(/\s+/).length < 2) return `Напиши «${key}».`;
  const bare = t.replace(/[«»"']/g, "");
  return bare.replace(key, `«${key}»`).replace(/[.!?]*$/, ".");
}

export function ensureStoryCta(scenes: StoryScene[], cta: string): StoryScene[] {
  if (!scenes.length || storyHasCta(scenes, cta)) return scenes;
  const key = storyCtaKeyword(cta);
  const last = scenes[scenes.length - 1]!;
  const fixed: StoryScene = {
    ...last,
    voice: cleanStoryText(`${last.voice.slice(0, 220)} ${ctaSentence(cta, key)}`, 400),
    plate: key.toUpperCase().slice(0, 40),
  };
  return [...scenes.slice(0, -1), fixed];
}

export type StoryEstimate = {
  stages: { id: "script" | "voice" | "subtitles" | "render"; credits: number }[];
  total: number;
};

/** Смета по этапам. Повторная сборка без смены текста и голоса не берёт плату за озвучку. */
export function storyEstimate(
  duration: StoryDuration,
  opts: { reuseVoice?: boolean } = {},
): StoryEstimate {
  const k = duration / 30;
  const stages: StoryEstimate["stages"] = [
    { id: "script", credits: 0 },
    { id: "voice", credits: opts.reuseVoice ? 0 : Math.ceil(4 * k) },
    { id: "subtitles", credits: opts.reuseVoice ? 0 : Math.ceil(2 * k) },
    { id: "render", credits: Math.ceil(9 * k) },
  ];
  return { stages, total: stages.reduce((a, s) => a + s.credits, 0) };
}

/** Запрос из общего чата на готовый сюжетный ролик. */
export function isStoryVideoRequest(text: string): boolean {
  const t = text.toLowerCase().replace(/ё/g, "е");
  if (t.length < 12) return false;
  if (/(раскадровк|storyboard)/.test(t) && !/(не|без|вместо)\s+(нужн\S*\s+)?раскадровк/.test(t))
    return false;
  if (/(только|просто)\s+(сценарий|текст)|напиши\s+(сценарий|текст)|сценарий\s+для\s+суфл/.test(t))
    return false;
  const video = /(ролик|видео|рилс|reels|reel|shorts|клип)/.test(t);
  if (!video) return false;
  if (/сюжетн\S*\s+(ролик|видео|рилс)|(ролик|видео|рилс)\S*\s+с\s+сюжет/.test(t)) return true;
  const stock =
    /(сток|stock|без\s+(своих|моих)\s+(видео|исходник|ролик|материал)|своих\s+(видео|исходник|ролик)\S*\s+нет|нет\s+(своих\s+)?(видео|исходник))/.test(
      t,
    );
  const voice = /(озвуч|диктор|закадров|голос\S*\s+за\s+кадр|voiceover)/.test(t);
  const subs = /(субтитр|subtitle)/.test(t);
  const music = /музык/.test(t);
  const scenes = /(сцен|кадр\S*\s+сменя|монтаж)/.test(t);
  const score = [stock, voice, subs, music, scenes].filter(Boolean).length;
  if (stock && score >= 2) return true;
  if (voice && score >= 3) return true;
  return /(готов\S*\s+(ролик|видео|рилс))/.test(t) && voice && (subs || music || scenes);
}

export const STORY_QC_LABELS: Record<string, string> = {
  format: "Формат 1080x1920, 30 кадров/с",
  duration: "Длительность",
  audio: "Звук",
  sync: "Синхрон речи и субтитров",
  readability: "Читаемость",
  frames: "Нет чёрных и застывших кадров",
  cta: "Завершённый призыв",
};
