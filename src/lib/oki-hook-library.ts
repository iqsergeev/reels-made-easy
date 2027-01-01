/**
 * Отраслевая библиотека хуков OKI (XR-OKI-018) - чистый модуль без сети и React.
 */
import { sanitizeDashes } from "./hook-text";
import { isGenericOverlayCliche } from "./oki-overlay-hooks";

export type HookGoal = "reach" | "trust" | "booking" | "sale" | "awareness";
export type HookEvidenceLevel = "multi_source" | "single_source" | "editorial" | "insufficient";
export type HookMechanismStatus =
  | "draft"
  | "pending_review"
  | "approved"
  | "rejected"
  | "duplicate"
  | "stale"
  | "archived";

export type HookFrameRequirements = {
  needs_visual?: boolean;
  visual_elements?: string[];
  works_without_frame?: boolean;
};

export type HookMechanismRecord = {
  id: string;
  niche_id: string;
  niche_slug?: string;
  language: string;
  name: string;
  target_audience: string;
  audience_code: string;
  trigger: string;
  trigger_code: string;
  structure: string[];
  structure_code: string;
  frame_condition_code: string;
  short_template: string;
  long_template: string;
  frame_requirements: HookFrameRequirements;
  goals: string[];
  contraindications: string;
  dedup_key: string;
  status: HookMechanismStatus;
  evidence_level: HookEvidenceLevel;
  quality_score: number;
  last_verified_at?: string | null;
};

export type NicheAliasRow = {
  niche_slug: string;
  alias_normalized: string;
};

export type HookValidationResult = {
  ok: boolean;
  reasons: string[];
};

const STOP_WORDS_RU = new Set([
  "и", "в", "во", "не", "что", "он", "на", "я", "с", "со", "как", "а", "то", "все", "всё",
  "она", "так", "его", "но", "да", "ты", "к", "у", "же", "вы", "за", "бы", "по", "только",
  "ее", "её", "мне", "было", "вот", "от", "меня", "еще", "ещё", "нет", "о", "из", "ему",
  "теперь", "когда", "даже", "ну", "вдруг", "ли", "если", "уже", "или", "ни", "быть", "был",
  "него", "до", "вас", "нибудь", "опять", "уж", "вам", "ведь", "там", "потом", "себя",
  "ничего", "ей", "может", "они", "тут", "где", "есть", "надо", "ней", "для", "мы", "тебя",
  "их", "чем", "была", "сам", "чтоб", "без", "будто", "чего", "раз", "тоже", "себе", "под",
  "будет", "ж", "тогда", "кто", "этот", "того", "потому", "этого", "какой", "совсем", "ним",
  "здесь", "этом", "один", "почти", "мой", "тем", "чтобы", "нее", "неё", "сейчас", "были",
  "куда", "зачем", "всех", "никогда", "можно", "при", "наконец", "два", "об", "другой",
  "хоть", "после", "над", "больше", "тот", "через", "эти", "нас", "про", "всего", "них",
  "какая", "много", "разве", "три", "эту", "моя", "впрочем", "хорошо", "свою", "этой",
  "перед", "иногда", "лучше", "чуть", "том", "нельзя", "такой", "им", "более", "всегда",
  "конечно", "всю", "между", "это", "просто", "очень", "тебе", "твой", "твоя", "твои", "твоё",
]);

const BANNED_PROVIDERS_RE =
  /\b(zernio|kie\.ai|openai|elevenlabs|scrapecreators|heygen|ffmpeg|whisperx|ruaccent|virale|vidiq|onedash|runware|higgsfield|pollo|poyo|apimart|pexels|pixabay|lovable)\b/i;

const BANNED_EN_TERMS_RE =
  /\b(outlier|punchline|preset|prompt|draft|publish|batch|hook)\b/i;

const EXTRA_CLICHE_RE = [
  /секрет\s+успеха/i,
  /то,\s*что\s+я\s+делаю\s+каждый\s+день/i,
  /главная\s+деталь\s+в\s+этом\s+видео/i,
  /короткий\s+разбор:/i,
  /один\s+простой\s+шаг/i,
  /то,\s*что\s+многие\s+упускают/i,
];

/** Чистит текст хука: только короткое тире (-), без лишних кавычек, нумерации и хештегов. */
export function sanitizeHookText(raw: string): string {
  return sanitizeDashes(String(raw ?? ""))
    .replace(/#[^\s#]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\d+[.)]\s*/, "")
    .replace(/^["«»'„“]+|["«»'„“]+$/g, "")
    .trim();
}

/** Нормализует текст для сравнения на повторы. */
export function normalizeForCompare(text: string): string {
  return sanitizeHookText(text)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Значимые слова текста (без стоп-слов и плейсхолдеров). */
export function significantWords(text: string): string[] {
  const cleaned = text.replace(/\{[^}]+\}/g, " ");
  return normalizeForCompare(cleaned)
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP_WORDS_RU.has(w));
}

/** Коэффициент Жаккара по значимым словам (0..1). */
export function jaccardWords(a: string, b: string): number {
  const sa = new Set(significantWords(a));
  const sb = new Set(significantWords(b));
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** Проверяет дословное совпадение 5 подряд значимых слов между шаблоном и исходником. */
export function hasFiveWordOverlap(template: string, sourceText: string): boolean {
  const tWords = normalizeForCompare(template.replace(/\{[^}]+\}/g, " ")).split(" ").filter(Boolean);
  const sWords = normalizeForCompare(sourceText).split(" ").filter(Boolean);
  if (tWords.length < 5 || sWords.length < 5) return false;
  const sGrams = new Set<string>();
  for (let i = 0; i <= sWords.length - 5; i++) {
    sGrams.add(sWords.slice(i, i + 5).join(" "));
  }
  for (let i = 0; i <= tWords.length - 5; i++) {
    if (sGrams.has(tWords.slice(i, i + 5).join(" "))) return true;
  }
  return false;
}

/** Автоматическая проверка механизма перед включением в общую библиотеку. */
export function validateMechanismAuto(
  rec: {
    name?: string;
    target_audience?: string;
    trigger?: string;
    short_template?: string;
    long_template?: string;
    language?: string;
  },
  sourceCaption?: string | null,
): HookValidationResult {
  const reasons: string[] = [];
  const name = sanitizeHookText(rec.name ?? "");
  const audience = sanitizeHookText(rec.target_audience ?? "");
  const trigger = sanitizeHookText(rec.trigger ?? "");
  const shortT = sanitizeHookText(rec.short_template ?? "");
  const longT = sanitizeHookText(rec.long_template ?? "");
  const lang = (rec.language ?? "ru").toLowerCase();

  if (name.length < 3) reasons.push("missing_name");
  if (audience.length < 3) reasons.push("missing_audience");
  if (trigger.length < 3) reasons.push("missing_trigger");
  if (shortT.length < 8) reasons.push("short_template_too_short");
  if (shortT.length > 95) reasons.push("short_template_too_long");
  if (longT.length < 15) reasons.push("long_template_too_short");
  if (longT.length > 240) reasons.push("long_template_too_long");

  const combined = [name, audience, trigger, shortT, longT].join(" ");
  if (lang === "ru") {
    if (!/[а-яё]/i.test(shortT)) reasons.push("not_russian");
    if (BANNED_EN_TERMS_RE.test(combined)) reasons.push("banned_english_term");
  }
  if (BANNED_PROVIDERS_RE.test(combined)) reasons.push("banned_provider_mention");
  if (isGenericOverlayCliche(shortT) || EXTRA_CLICHE_RE.some((re) => re.test(shortT))) {
    reasons.push("generic_cliche");
  }
  if (sourceCaption && (hasFiveWordOverlap(shortT, sourceCaption) || hasFiveWordOverlap(longT, sourceCaption))) {
    reasons.push("copied_from_source");
  }
  return { ok: reasons.length === 0, reasons };
}

/** Определяет нишу по тексту запроса/профиля с приоритетом более узких отраслей. */
const BUILTIN_NICHE_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ["auto_service", /автосервис|шиномонтаж|детейлинг|кузовн\w*\s+ремонт|ремонт\w*\s+авто|диагностик\w*\s+авто|\bсто\b|автомастерск|полировк\w*\s+авто|автомойк|автоэлектрик|замена\s+масла/i],
  ["food_service", /общепит|ресторан|кофейн|бариста|кафе\b|пекарн|кондитерск|доставк\w*\s+еды|бистро|шеф[-\s]?повар|гастробар|пиццери|суши[-\s]?бар|булочн/i],
  ["beauty", /салон\s+красот|косметолог|маникюр|педикюр|ногот|ногт[ией]|бров[ией]|ресниц|визажист|макияж|парикмахер|колорист|барбер|депиляц|эпиляц|бьюти|уход\s+за\s+(кож|лиц|волос)/i],
  ["real_estate", /недвижим|риелт|риэлт|новострой|застройщик|ипотек|квартир|апартамент|таунхаус|коммерческ\w*\s+помещен|аренд\w*\s+жиль|покупк\w*\s+квартир/i],
  ["mlm_network", /сетев(ой|ом|ого)\s+(бизнес|маркетинг)|\bмлм\b|\bmlm\b|рекрутинг\s+в\s+команд|партнерск\w*\s+сеть|партнёрск\w*\s+сеть|greenway|nl\s+international|faberlic|oriflame|herbalife|сибирск\w*\s+здоров/i],
  ["clothing", /бренд\s+одежд|шоурум|магазин\s+одежд|пошив\s+одежд|ателье|стилист\s+по\s+одежд|гардероб/i],
  ["ai_tech", /нейросет|искусственн\w*\s+интеллект|разработк\w*\s+(сайт|приложен)|программист|автоматизац\w*\s+бизнес/i],
  ["business_marketing", /маркетинг|маркетолог|таргет|продвижен\w*\s+бизнес|агентств\w*\s+реклам|отдел\s+продаж/i],
  ["experts_education", /онлайн[-\s]?школ|репетитор|наставни|курс\w*\s+по\s|юрист|адвокат|бухгалтер/i],
  ["finance_investing", /инвестиц|финанс\w*\s+грамотн|трейдинг|крипт|накоплен|капитал/i],
  ["psychology_relationships", /психолог|психотерап|отношени|самооценк|коуч/i],
  ["fitness_nutrition", /фитнес|трениров|тренер|похуден|нутрициолог|йог[аи]\b/i],
  ["personal_lifestyle", /личн\w*\s+(блог|бренд)|лайфстайл/i],
];

export function detectNicheFromText(
  text: string | null | undefined,
  aliases: readonly NicheAliasRow[] = [],
): string | null {
  const norm = normalizeForCompare(text ?? "");
  if (!norm) return null;
  const sorted = [...aliases].sort((a, b) => b.alias_normalized.length - a.alias_normalized.length);
  for (const a of sorted) {
    const needle = normalizeForCompare(a.alias_normalized);
    if (
      needle.length >= 3 &&
      (norm === needle ||
        norm.includes(" " + needle + " ") ||
        norm.startsWith(needle + " ") ||
        norm.endsWith(" " + needle))
    ) {
      return a.niche_slug;
    }
  }
  for (const [slug, re] of BUILTIN_NICHE_PATTERNS) {
    if (re.test(text ?? "")) return slug;
  }
  return null;
}

/** Проверяет, уникален ли новый хук относительно уже выданных в ответе/пачке. */
export function isHookUniqueInBatch(
  candidate: string,
  usedHooks: readonly string[],
  jaccardThreshold = 0.6,
): boolean {
  const norm = normalizeForCompare(candidate);
  if (!norm || norm.length < 6) return false;
  const prefix = norm.split(" ").slice(0, 3).join(" ");
  for (const used of usedHooks) {
    const uNorm = normalizeForCompare(used);
    if (!uNorm) continue;
    if (norm === uNorm) return false;
    const uPrefix = uNorm.split(" ").slice(0, 3).join(" ");
    if (prefix.length >= 10 && prefix === uPrefix) return false;
    if (jaccardWords(candidate, used) >= jaccardThreshold) return false;
  }
  return true;
}

const EVIDENCE_WEIGHT: Record<HookEvidenceLevel, number> = {
  multi_source: 15,
  single_source: 8,
  editorial: 5,
  insufficient: -20,
};

/** Ранжирует механизмы под контекст и возвращает 8-10 разнообразных. */
export function rankMechanismsForContext(
  mechanisms: readonly HookMechanismRecord[],
  opts: {
    hasFrames: boolean;
    goal?: HookGoal | null;
    excludeIds?: ReadonlySet<string>;
    limit?: number;
  },
): HookMechanismRecord[] {
  const limit = opts.limit ?? 9;
  const exclude = opts.excludeIds ?? new Set<string>();
  const now = Date.now();

  const scored = mechanisms
    .filter((m) => m.status === "approved" && !exclude.has(m.id))
    .filter((m) => {
      if (!opts.hasFrames && m.frame_requirements?.works_without_frame === false) {
        return false;
      }
      return true;
    })
    .map((m) => {
      let score = Number(m.quality_score || 70) + (EVIDENCE_WEIGHT[m.evidence_level] ?? 0);
      if (opts.goal && Array.isArray(m.goals) && m.goals.includes(opts.goal)) score += 12;
      if (opts.hasFrames && m.frame_requirements?.needs_visual) score += 6;
      if (m.last_verified_at) {
        const ageDays = (now - Date.parse(m.last_verified_at)) / 86_400_000;
        if (Number.isFinite(ageDays)) {
          if (ageDays <= 30) score += 5;
          else if (ageDays > 90) score -= 10;
        }
      }
      return { m, score };
    })
    .sort((a, b) => b.score - a.score);

  const picked: HookMechanismRecord[] = [];
  const usedTriggers = new Map<string, number>();
  const usedStructures = new Map<string, number>();

  for (const { m } of scored) {
    if (picked.length >= limit) break;
    const tCount = usedTriggers.get(m.trigger_code) ?? 0;
    const sCount = usedStructures.get(m.structure_code) ?? 0;
    if (tCount >= 2 || sCount >= 2) continue;
    picked.push(m);
    usedTriggers.set(m.trigger_code, tCount + 1);
    usedStructures.set(m.structure_code, sCount + 1);
  }
  if (picked.length < limit) {
    const pickedIds = new Set(picked.map((x) => x.id));
    for (const { m } of scored) {
      if (picked.length >= limit) break;
      if (!pickedIds.has(m.id)) picked.push(m);
    }
  }
  return picked;
}

/** Честное пояснение клиенту на русском («ты», короткое тире, без сторонних сервисов). */
export function honestFallbackMessage(
  kind: "scarce_niche" | "unknown_niche" | "no_frames",
  lang: "ru" | "en" = "ru",
): string {
  if (lang === "en") {
    if (kind === "scarce_niche") {
      return "We still have few verified hooks for your niche. Here are cross-industry formulas adapted to your video and goal.";
    }
    if (kind === "unknown_niche") {
      return "Here are several options for your video. Tell me what you do and I will tailor the next ones to your niche.";
    }
    return "Could not read video frames. Prepared options based on your description.";
  }
  if (kind === "scarce_niche") {
    return "По твоей нише у меня пока мало проверенных вариантов. Вот несколько общих, я адаптировал их под твоё видео и задачу.";
  }
  if (kind === "unknown_niche") {
    return "Вот несколько вариантов под твоё видео. Если напишешь, чем ты занимаешься, я точнее подстрою следующие.";
  }
  return "Не получилось разобрать видео. Подготовил варианты по твоему описанию.";
}

/** Формирует компактный блок механизмов библиотеки для системного промпта OKI. */
export function formatMechanismsForPrompt(
  mechanisms: readonly HookMechanismRecord[],
  lang: "ru" | "en" = "ru",
): string {
  if (!mechanisms.length) return "";
  const header =
    lang === "en"
      ? "Verified hook mechanisms from the library (adapt the mechanism to the actual frame and client goal; NEVER copy templates verbatim and NEVER invent facts):"
      : "Проверенные механизмы хуков из библиотеки (адаптируй сам приём под реальный кадр и задачу клиента; НИКОГДА не копируй шаблоны дословно и НЕ выдумывай факты):";
  const lines = mechanisms.map((m, idx) => {
    const struct = Array.isArray(m.structure) ? m.structure.join(" - ") : "";
    const contra = m.contraindications ? " | Не подходит: " + m.contraindications : "";
    return (
      String(idx + 1) +
      ". [" + m.id + "] " + m.name +
      " | ЦА: " + m.target_audience +
      " | Триггер: " + m.trigger +
      " | Короткий шаблон: " + m.short_template +
      " | Длинный: " + m.long_template +
      (struct ? " | Структура: " + struct : "") +
      contra
    );
  });
  return [header, ...lines].join("\n");
}
