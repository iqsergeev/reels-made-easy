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

/** Определяет цель ролика по тексту запроса/брифа. */
export function detectGoalFromText(text: string | null | undefined): HookGoal | null {
  const s = (text ?? "").trim();
  if (!s) return null;
  if (/продаж|покупател|купи[тл]|акци[яюи]|скидк|оффер|тариф|средн\w*\s+чек|заказ\w*\s+(на|ед|услуг)/i.test(s)) return "sale";
  if (/запис|консультац|сопровожден|заявк|диагностик|брон[ьи]|окошк|на\s+при[её]м/i.test(s)) return "booking";
  if (/довер|эксперт|стерильн|честн|безопасн|репутац|качество|проверк/i.test(s)) return "trust";
  if (/охват|вирус|вовлеч|комментар|репост|сохранен|подпис/i.test(s)) return "reach";
  if (/знакомств|узнаваем|бренд|истори|интерес/i.test(s)) return "awareness";
  return null;
}

const EVIDENCE_WEIGHT: Record<HookEvidenceLevel, number> = {
  multi_source: 15,
  single_source: 8,
  editorial: 5,
  insufficient: -20,
};

const GOAL_TRIGGER_PREFS: Record<HookGoal, readonly string[]> = {
  trust: ["expert_care", "empathy", "social_proof", "myth_busting", "contrast"],
  booking: ["expert_care", "benefit", "empathy", "social_proof", "contrast"],
  sale: ["benefit", "contrast", "social_proof", "curiosity", "expert_care"],
  reach: ["contrast", "curiosity", "empathy", "myth_busting", "risk_warning"],
  awareness: ["curiosity", "empathy", "myth_busting", "contrast", "expert_care"],
};

const TRIGGER_LABELS_RU: Record<string, string> = {
  empathy: "Узнавание ситуации и эмпатия",
  expert_care: "Экспертная забота и позиция мастера",
  contrast: "Контраст и смена оптики",
  curiosity: "Интрига и закулисье",
  benefit: "Прямая выгода и результат",
  myth_busting: "Разрушение мифа",
  social_proof: "Доказательство делом",
  risk_warning: "Спокойное предупреждение об ошибке",
};

const TRIGGER_LABELS_EN: Record<string, string> = {
  empathy: "Situational empathy",
  expert_care: "Expert care and trust",
  contrast: "Contrast and reframing",
  curiosity: "Curiosity and behind the scenes",
  benefit: "Direct benefit and outcome",
  myth_busting: "Myth busting",
  social_proof: "Proof by action",
  risk_warning: "Calm mistake warning",
};

const GOAL_LABELS_RU: Record<HookGoal, string> = {
  trust: "доверие к эксперту и бизнесу",
  booking: "запись, заявка или консультация",
  sale: "продажа и выбор услуги/продукта",
  reach: "охват, удержание и вовлечение",
  awareness: "знакомство и интерес к теме",
};

/** Ранжирует механизмы под контекст и возвращает 5-6 углов из разных семейств триггеров. */
export function rankMechanismsForContext(
  mechanisms: readonly HookMechanismRecord[],
  opts: {
    hasFrames: boolean;
    goal?: HookGoal | null;
    excludeIds?: ReadonlySet<string>;
    limit?: number;
  },
): HookMechanismRecord[] {
  const limit = opts.limit ?? 6;
  const exclude = opts.excludeIds ?? new Set<string>();
  const now = Date.now();
  const preferredTriggers = opts.goal ? GOAL_TRIGGER_PREFS[opts.goal] : null;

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
      if (opts.goal && Array.isArray(m.goals) && m.goals.includes(opts.goal)) score += 14;
      if (preferredTriggers) {
        const prefIdx = preferredTriggers.indexOf(m.trigger_code);
        if (prefIdx >= 0) score += 12 - prefIdx * 2;
        if (m.trigger_code === "risk_warning" && (opts.goal === "trust" || opts.goal === "booking" || opts.goal === "sale")) {
          score -= 12;
        }
      }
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

  // Первый проход: строго по 1 механизму на каждое семейство триггеров
  for (const { m } of scored) {
    if (picked.length >= limit) break;
    const tCount = usedTriggers.get(m.trigger_code) ?? 0;
    const sCount = usedStructures.get(m.structure_code) ?? 0;
    if (tCount >= 1 || sCount >= 2) continue;
    picked.push(m);
    usedTriggers.set(m.trigger_code, tCount + 1);
    usedStructures.set(m.structure_code, sCount + 1);
  }
  // Второй проход: добираем при нехватке, но risk_warning никогда не больше 1
  if (picked.length < limit) {
    const pickedIds = new Set(picked.map((x) => x.id));
    for (const { m } of scored) {
      if (picked.length >= limit) break;
      if (pickedIds.has(m.id)) continue;
      if (m.trigger_code === "risk_warning" && (usedTriggers.get("risk_warning") ?? 0) >= 1) continue;
      picked.push(m);
      pickedIds.add(m.id);
      usedTriggers.set(m.trigger_code, (usedTriggers.get(m.trigger_code) ?? 0) + 1);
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

/** Формирует компактный блок абстрактных отраслевых углов для дополнения базового промпта OKI. */
export function formatMechanismsForPrompt(
  mechanisms: readonly HookMechanismRecord[],
  lang: "ru" | "en" = "ru",
  goal?: HookGoal | null,
): string {
  if (!mechanisms.length) return "";
  if (lang === "en") {
    const header = [
      "Industry hook angles to enhance your ideas (keep your natural conversational tone; DO NOT copy templates verbatim):",
      "- Pick a DIFFERENT trigger family for each of the 3 hooks (e.g., empathy, expert care, contrast/curiosity/benefit). Use at most 1 mistake-warning hook and avoid cheap fear-mongering.",
      "- Anchor every hook to a real detail visible in the frame and to the video's stated goal.",
      "- STRICT NO-INVENTED-FACTS RULE: use ONLY details actually shown in the frame or explicitly stated in the brief. Never invent prices, timelines, damages, diagnoses, past bad experiences, or unconfirmed claims.",
    ].join("\n");
    const lines = mechanisms.map((m, idx) => {
      const label = TRIGGER_LABELS_EN[m.trigger_code] ?? m.trigger_code;
      const contra = m.contraindications ? " | Avoid when: " + m.contraindications : "";
      return (
        String(idx + 1) +
        ". [" + m.id + "] " + label + " - " + m.name +
        " | Angle: " + m.trigger +
        (m.short_template ? " | Approach: " + m.short_template : "") +
        contra
      );
    });
    return [header, ...lines].join("\n");
  }

  const goalLine = goal ? "- Главная цель ролика: " + GOAL_LABELS_RU[goal] + ". Каждый хук должен работать именно на эту цель." : "";
  const header = [
    "Отраслевые углы подачи из библиотеки (дополняют твой живой разговорный стиль OKI на «ты», НЕ заменяют его):",
    goalLine,
    "- Разнообразие триггеров: каждый из 3 вариантов ОБЯЗАН опираться на РАЗНЫЙ тип триггера из списка ниже (например: 1 - узнавание ситуации/эмпатия, 2 - экспертная забота или доказательство делом, 3 - контраст, интрига, выгода или разбор мифа). Не более 1 предупреждения об ошибке, без дешёвого запугивания.",
    "- Естественный живой русский: пиши от первого лица или прямо на «ты», без сленга, канцелярита, длинных тире (только короткий дефис «-») и без смены лица внутри одной фразы.",
    "- ЖЁСТКИЙ ЗАПРЕТ НА ВЫДУМАННЫЕ ФАКТЫ: используй ТОЛЬКО то, что реально видно на кадре или прямо написано в брифе. Никогда не додумывай цены, сроки, поломки, диагнозы, ремонт, прошлый плохой опыт клиента или детали, которых нет в исходнике.",
  ]
    .filter(Boolean)
    .join("\n");

  const lines = mechanisms.map((m, idx) => {
    const label = TRIGGER_LABELS_RU[m.trigger_code] ?? m.trigger_code;
    const contra = m.contraindications ? " | Не применять: " + m.contraindications : "";
    return (
      String(idx + 1) +
      ". [" + m.id + "] " + label + " (" + m.name + ")" +
      " | Угол: " + m.trigger +
      (m.short_template ? " | Как подать: " + m.short_template : "") +
      contra
    );
  });
  return [header, ...lines].join("\n");
}


export type HookLibraryMode = "frame_only" | "full";

type FrameCueCategory = { match: RegExp; context?: RegExp; ru: string; en: string };

const FRAME_CUE_SKIP_RE =
  /текст|надпис|инфограф|титр|субтит|монтаж|сплит|разделени\w*\s+на|разделенн\w*\s+экран|звук|голос|за\s+кадром|скриншот|буллит|списк|перечислен|на экране|график|[\x7b\x7d\x5b\x5d<>]/i;

const FRAME_CUE_CATEGORIES: Record<string, FrameCueCategory[]> = {
  auto_service: [
    {
      match: /детал|узл|диск|панел|капот|индикатор|прибор|шин[аыу]|резин|колес|колёс|проводк/i,
      context: /тормоз|диск|детал|шин|резин|двигател|чеке|индикатор|масл/i,
      ru: "конкретная деталь автомобиля или приборной панели",
      en: "a specific car part or dashboard detail",
    },
    {
      match: /инструмент|диагности|процесс|работ|сканер|мультиметр|действ|очист|осмотр|провер/i,
      context: /диагности|ремонт|замен|полир|детейл|чист/i,
      ru: "действие мастера и инструмент у него в руках",
      en: "the mechanic's action and the tool in their hands",
    },
    {
      match: /гряз|ржав|сломан|результат|покрыти|дефект|повреж|износ/i,
      context: /детейл|полир|повреж|износ|кузов/i,
      ru: "видимое состояние автомобиля, детали или покрытия",
      en: "the visible condition of the car, a part, or its finish",
    },
    {
      match: /автомобил|машин|подъ[её]мник|на фоне.*сервис/i,
      context: /авто|машин/i,
      ru: "сам автомобиль или то, что окружает его в сервисе",
      en: "the car itself or its surroundings in the workshop",
    },
  ],
  beauty: [
    {
      match: /инструмент|баноч|упаков|средств|косметик|стерилиз|щет|щёт/i,
      context: /стериль|инструмент|уход|кошм|средств|банк|банок|косметик|крем/i,
      ru: "инструмент или средство, с которым работает мастер",
      en: "the tool or product the specialist is using",
    },
    {
      match: /процесс|нанесен|движен|действ|работ.*мастер/i,
      context: /маникюр|окраш|брови|бров|педикюр|стриж|макияж|процедур|покрыт/i,
      ru: "движение мастера во время процедуры",
      en: "the specialist's movement during the treatment",
    },
    {
      match: /результат|волос|кож[аиуе]|ногт|фактур|текстур|свотч/i,
      context: /волос|кож|ногт|маникюр|окраш|бров|покрыт|результат/i,
      ru: "видимое состояние волос, кожи, ногтей или бровей",
      en: "the visible state of hair, skin, nails, or brows",
    },
    {
      match: /лиц[оаеу]|мимик|эмоци|улыб|взаимодейств/i,
      ru: "человек в кадре и его жест или выражение лица",
      en: "the person in the frame and their gesture or expression",
    },
  ],
  food_service: [
    {
      match: /блю[дв]|ед[аыу]|продукт|ингредиент|напит|кофе|выпеч|подач|заказ|фасов|упаков/i,
      context: /кофе|напит|блюд|пицц|еды|еда|выпеч|заказ|достав|ужин|завтрак|обед/i,
      ru: "само блюдо или напиток, его фактура или упаковка",
      en: "the dish or drink itself, its texture, or its packaging",
    },
    {
      match: /приготов|готовк|готов|процесс|рук|персонал|повар|бариста/i,
      context: /кухн|приготов|готов|закулись|выпеч|повар/i,
      ru: "действие по приготовлению, подаче или упаковке",
      en: "the action of preparing, serving, or packing",
    },
    {
      match: /оборудован|кухн|рабоч.*зон|рабоч.*мест|посуд|печ[ьи]/i,
      context: /кухн|печ|оборуд/i,
      ru: "посуда, печь или другой предмет на кухне",
      en: "tableware, the oven, or another kitchen object",
    },
    {
      match: /интерьер|зал|фасад|заведен|локаци|помещен/i,
      context: /кофейн|ресторан|кафе|гост|заведен|интерьер|столик/i,
      ru: "деталь зала или обстановки заведения",
      en: "a detail of the venue or its interior",
    },
  ],
  mlm_network: [
    {
      match: /продукт|планшет|доск|телефон|ноутбук|предмет|реквизит/i,
      context: /продукт|план|телефон|ноутбук/i,
      ru: "предмет перед человеком или у него в руках",
      en: "an object in front of the person or in their hands",
    },
    {
      match: /поз[аыу]|лиц[оаеу]|улыб|мимик|эмоци|спикер|жестик|взгляд|контакт/i,
      context: /общен|разговор|возражен/i,
      ru: "действие, жест или поза человека в кадре",
      en: "the action, gesture, or pose of the person in the frame",
    },
    {
      match: /команд|два человека|два сотрудник|взаимодейств|встреч|партн/i,
      context: /команд|партн|встреч|знаком|люд/i,
      ru: "взаимодействие людей в кадре",
      en: "the interaction between people in the frame",
    },
    {
      match: /фон|интерьер|пейзаж|локаци|обстановк|мест/i,
      context: /дом|офис|улиц/i,
      ru: "характерная деталь места, где находится человек",
      en: "a distinctive detail of the place where the person is",
    },
  ],
  real_estate: [
    {
      match: /квартир|интерьер|планиров|ремонт|материал|стык|отделк|помещен/i,
      context: /квартир|новострой|планиров|ремонт|при[её]мк|интерьер|вторич/i,
      ru: "конкретная деталь помещения, отделки или планировки",
      en: "a specific detail of the room, its finish, or its layout",
    },
    {
      match: /фасад|застрой|панорам|локаци|жилого комплекса|жк|недвижим/i,
      context: /вид|дом| complex|комплекс|район|локаци/i,
      ru: "фасад здания или вид за окном и вокруг",
      en: "the building facade or the view outside",
    },
    {
      match: /ключ|договор|документ|калькулятор/i,
      context: /документ|договор|ипотек|аванс|сделк|покуп/i,
      ru: "предмет или документы, которые держит или показывает человек",
      en: "an object or documents the person is holding or showing",
    },
    {
      match: /спикер|эксперт|агент|риелтор|подписан/i,
      ru: "действие или жест человека в кадре",
      en: "the action or gesture of the person in the frame",
    },
  ],
};

const GENERIC_FRAME_CUE_CATEGORIES: FrameCueCategory[] = [
  {
    match: /детал|предмет|продукт|инструмент|средств|договор|ключ|блюд/i,
    ru: "конкретный предмет или деталь в кадре",
    en: "a specific object or detail in the frame",
  },
  {
    match: /процесс|действ|движен|работ|рук/i,
    ru: "действие, которое происходит в кадре",
    en: "the action happening in the frame",
  },
  {
    match: /интерьер|фон|локаци|помещен|место|обстановк/i,
    ru: "заметная деталь окружающего места",
    en: "a noticeable detail of the surrounding place",
  },
];

/** Сводит сохранённые требования к кадрам в короткую отраслевую подсказку по видимым деталям. */
export function selectFrameCues(
  mechanisms: readonly HookMechanismRecord[],
  contextText: string,
  opts: { excludeIds?: ReadonlySet<string>; limit?: number; lang?: "ru" | "en" } = {},
): { cues: string[]; mechanisms: HookMechanismRecord[] } {
  const limit = opts.limit ?? 3;
  const groups = new Map<
    string,
    { cat: FrameCueCategory; count: number; matched: number; mechs: HookMechanismRecord[] }
  >();
  const contextWords = new Set(
    (
      contextText
        .toLowerCase()
        .replace(/ё/g, "е")
        .match(/\p{L}{5,}/gu) ?? []
    ).map((w) => w.slice(0, 5)),
  );

  for (const m of mechanisms) {
    if (m.status !== "approved") continue;
    const elements = m.frame_requirements?.visual_elements;
    if (!Array.isArray(elements)) continue;
    const cats = FRAME_CUE_CATEGORIES[m.niche_slug ?? ""] ?? GENERIC_FRAME_CUE_CATEGORIES;
    for (const raw of elements) {
      if (typeof raw !== "string") continue;
      const cue = sanitizeDashes(raw).replace(/\s+/g, " ").trim();
      if (!cue || FRAME_CUE_SKIP_RE.test(cue) || BANNED_PROVIDERS_RE.test(cue)) continue;
      for (const cat of cats) {
        if (!cat.match.test(cue)) continue;
        const g = groups.get(cat.ru) ?? { cat, count: 0, matched: 0, mechs: [] };
        g.count += 1;
        const cueWords = (
          cue
            .toLowerCase()
            .replace(/ё/g, "е")
            .match(/\p{L}{5,}/gu) ?? []
        ).map((w) => w.slice(0, 5));
        if (cat.context?.test(contextText) || cueWords.some((w) => contextWords.has(w)))
          g.matched += 1;
        if (!g.mechs.some((x) => x.id === m.id) && !opts.excludeIds?.has(m.id)) g.mechs.push(m);
        groups.set(cat.ru, g);
        break;
      }
    }
  }

  const ranked = Array.from(groups.values())
    .map((g) => ({ ...g, score: Math.log2(1 + g.count) + (g.matched > 0 ? 3 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  const picked: HookMechanismRecord[] = [];
  for (const g of ranked) {
    for (const m of g.mechs.slice(0, 2)) {
      if (!picked.some((x) => x.id === m.id)) picked.push(m);
    }
  }
  return {
    cues: ranked.map((g) => (opts.lang === "en" ? g.cat.en : g.cat.ru)),
    mechanisms: picked,
  };
}

export function formatFrameCuesForPrompt(
  cues: readonly string[],
  lang: "ru" | "en" = "ru",
): string {
  if (!cues.length) return "";
  if (lang === "en") {
    return (
      "Frame detail hint (does not change your usual style, wording, or the goal in the client's request): " +
      "anchor each hook to a specific object, detail, or action actually visible in the frame. " +
      "Look for: " +
      cues.join("; ") +
      ". " +
      "If none are visible, use another detail that is actually there. " +
      "Do not invent facts: use only what is visible in the frame or explicitly stated by the client; " +
      "add no unconfirmed numbers, prices, durations, events, defects, or promises."
    );
  }
  return (
    "Подсказка по кадру (не меняет твой обычный стиль, формулировки и цель из запроса клиента): " +
    "привяжи каждый заголовок к конкретному предмету, детали или действию, которые реально видны в кадре. " +
    "На что обратить внимание: " +
    cues.join("; ") +
    ". " +
    "Если ничто из этого не видно, выбери другую видимую деталь. " +
    "Не выдумывай факты: используй только то, что видно в кадре или прямо указано клиентом; " +
    "не добавляй неподтверждённые числа, цены, сроки, события, дефекты и обещания."
  );
}
