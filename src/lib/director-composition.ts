/**
 * «Режиссёрский слой» раскадровки OKI: 6 приёмов композиции кадра.
 * Выбор по нише, цели ролика и номеру кадра. Явная команда пользователя
 * и фиксированный референс важнее автоматического выбора.
 * Работает только при включённом флаге director_composition_settings.enabled
 * (по умолчанию выключен). Без флага промпты раскадровки не меняются.
 */

export type DirectorPresetId =
  | "leading_lines"
  | "frame_in_frame"
  | "pattern_break"
  | "low_angle"
  | "high_angle"
  | "symmetry";

export type DirectorNiche = "real_estate" | "auto_service" | "beauty" | "food_service" | "mlm_network" | "general";

export type DirectorGoal = "attention" | "trust" | "showcase" | "explain" | "general";

export type DirectorPreset = {
  id: DirectorPresetId;
  labelRu: string;
  /** Короткая фраза для промпта кадра (английский, как и промпты раскадровки). */
  cue: string;
  /** Одно совместимое движение камеры для видео по кадрам. */
  motion: string;
};

export const DIRECTOR_PRESETS: Record<DirectorPresetId, DirectorPreset> = {
  leading_lines: {
    id: "leading_lines",
    labelRu: "Ведущие линии",
    cue: "leading lines in the scene (corridor, road, edges, shelves or light streaks) converge toward the main subject and guide the eye to it",
    motion: "slow gentle push-in along the leading lines toward the subject",
  },
  frame_in_frame: {
    id: "frame_in_frame",
    labelRu: "Кадр в кадре",
    cue: "frame within a frame: the main subject is seen through a doorway, window, mirror or arch that naturally frames it",
    motion: "slow push-in through the foreground frame toward the subject",
  },
  pattern_break: {
    id: "pattern_break",
    labelRu: "Нарушение повтора",
    cue: "a repeating visual pattern (rows of similar objects or people) where the main subject stands out by breaking the repetition",
    motion: "slow lateral slide revealing the repeating pattern and the subject that breaks it",
  },
  low_angle: {
    id: "low_angle",
    labelRu: "Нижний ракурс",
    cue: "low camera angle looking slightly up at the subject, giving a confident, strong presence",
    motion: "slow tilt up from a low angle",
  },
  high_angle: {
    id: "high_angle",
    labelRu: "Верхний ракурс",
    cue: "high camera angle looking down, showing the whole layout and context around the subject",
    motion: "slow crane-down from a high angle",
  },
  symmetry: {
    id: "symmetry",
    labelRu: "Симметрия",
    cue: "balanced symmetrical composition with the main subject centered, calm and trustworthy",
    motion: "static camera with a very slow centered push-in",
  },
};

export const DIRECTOR_PRESET_IDS = Object.keys(DIRECTOR_PRESETS) as DirectorPresetId[];

/** Наборы приёмов по нишам, в порядке предпочтения. */
const NICHE_POOLS: Record<DirectorNiche, DirectorPresetId[]> = {
  real_estate: ["leading_lines", "frame_in_frame", "high_angle", "symmetry", "low_angle", "pattern_break"],
  auto_service: ["leading_lines", "pattern_break", "low_angle", "frame_in_frame", "high_angle", "symmetry"],
  beauty: ["frame_in_frame", "symmetry", "pattern_break", "leading_lines", "low_angle", "high_angle"],
  food_service: ["pattern_break", "high_angle", "leading_lines", "frame_in_frame", "symmetry", "low_angle"],
  mlm_network: ["symmetry", "low_angle", "frame_in_frame", "leading_lines", "pattern_break", "high_angle"],
  general: ["leading_lines", "frame_in_frame", "pattern_break", "symmetry", "low_angle", "high_angle"],
};

/** Приёмы, которые лучше подходят цели ролика: ставим их в начало пула. */
const GOAL_PREFERRED: Record<DirectorGoal, DirectorPresetId[]> = {
  attention: ["pattern_break", "low_angle", "frame_in_frame"],
  trust: ["symmetry", "frame_in_frame"],
  showcase: ["leading_lines", "high_angle"],
  explain: ["high_angle", "leading_lines"],
  general: [],
};

const NICHE_PATTERNS: [DirectorNiche, RegExp][] = [
  ["real_estate", /недвижим|квартир|риелтор|риэлтор|новострой|жил(ой|ые|ого) комплекс|жк\b|застройщик|ипотек|коттедж|апартамент|real estate|realtor|apartment/i],
  ["auto_service", /автосервис|автомастер|шиномонтаж|сто\b|ремонт авто|автомоб|машин[аыу]\b|двигател|car service|auto repair|mechanic/i],
  ["beauty", /красот|маникюр|педикюр|салон|бров|ресниц|косметолог|парикмах|визаж|барбер|стрижк|макияж|beauty|nails|makeup|hairdresser/i],
  ["food_service", /кафе|ресторан|кофейн|пекарн|кондитер|общепит|блюд|кухн|бургер|пицц|суши|доставк[аи] еды|повар|restaurant|cafe|bakery|food/i],
  ["mlm_network", /сетев(ой|ого|ом) (бизнес|маркетинг)|млм|mlm|network marketing|партн[её]рск(ая|ой) программ|дистрибьютор/i],
];

const GOAL_PATTERNS: [DirectorGoal, RegExp][] = [
  ["attention", /заявк|лид|охват|просмотр|внимани|зацеп|вирус|подписчик|leads?|reach|views/i],
  ["trust", /довер|эксперт|репутац|личн(ый|ого) бренд|знакомств|trust|expert/i],
  ["showcase", /показ|презент|обзор|витрин|каталог|продукт|товар|showcase|product/i],
  ["explain", /объясн|обуч|инструкц|как (сделать|выбрать)|совет|разбор|explain|tutorial|tips/i],
];

export function detectDirectorNiche(...texts: (string | null | undefined)[]): DirectorNiche {
  const text = texts.filter(Boolean).join(" \n ");
  for (const [niche, re] of NICHE_PATTERNS) if (re.test(text)) return niche;
  return "general";
}

export function detectDirectorGoal(...texts: (string | null | undefined)[]): DirectorGoal {
  const text = texts.filter(Boolean).join(" \n ");
  for (const [goal, re] of GOAL_PATTERNS) if (re.test(text)) return goal;
  return "general";
}

const USER_PRESET_PATTERNS: [DirectorPresetId, RegExp][] = [
  ["leading_lines", /ведущ(ие|их|ими) лини|направляющ(ие|их) лини|leading lines/i],
  ["frame_in_frame", /кадр в кадре|фрейминг|frame (within|in) (a )?frame|framing through/i],
  ["pattern_break", /паттерн|повтор(яющийся|яющегося) (рисун|узор)|pattern break|repeating pattern/i],
  ["low_angle", /нижн(ий|его|им) ракурс|снизу вверх|low[- ]angle/i],
  ["high_angle", /верхн(ий|его|им) ракурс|сверху вниз|вид сверху|high[- ]angle|bird'?s[- ]eye|top[- ]down/i],
  ["symmetry", /симметр|symmetry|symmetrical/i],
];

/** Явная команда пользователя про композицию в тексте сценария. */
export function detectUserCompositionCommand(script: string): DirectorPresetId | null {
  for (const [id, re] of USER_PRESET_PATTERNS) if (re.test(script)) return id;
  return null;
}

const FIXED_REFERENCE_RE =
  /как на (референс|фото|картинк|изображени|кадре референса)|повтори(ть)? композиц|сохрани(ть)? композиц|та же композиц|один в один|1 ?в ?1|точно как в референс|same composition|exact(ly)? (the )?composition|reproduce the reference/i;

/** Сценарий требует повторить композицию референса - режиссёрский слой не вмешивается. */
export function hasFixedReferenceComposition(script: string): boolean {
  return FIXED_REFERENCE_RE.test(script);
}

export type DirectorFrameChoice = {
  idx: number;
  preset: DirectorPresetId;
  source: "user" | "auto";
};

export type DirectorPlan = {
  applied: boolean;
  reason: "off" | "fixed_reference" | "user_command" | "auto";
  niche: DirectorNiche;
  goal: DirectorGoal;
  frames: DirectorFrameChoice[];
};

function orderedPool(niche: DirectorNiche, goal: DirectorGoal): DirectorPresetId[] {
  const pool = NICHE_POOLS[niche];
  const preferred = GOAL_PREFERRED[goal].filter((p) => pool.includes(p));
  return [...preferred, ...pool.filter((p) => !preferred.includes(p))];
}

/**
 * План композиции на все кадры раскадровки.
 * - флаг выключен: ничего не применяем;
 * - сценарий просит повторить референс: ничего не применяем;
 * - явная команда пользователя: его приём на всех кадрах;
 * - иначе: пул ниши, сдвинутый к цели; первый кадр - самый сильный для внимания,
 *   соседние кадры не повторяют приём, последний кадр - спокойный (симметрия или ведущие линии), если он есть в пуле.
 */
export function planDirectorComposition(input: {
  enabled: boolean;
  script: string;
  nicheText?: string | null;
  goalText?: string | null;
  framesCount: number;
}): DirectorPlan {
  const niche = detectDirectorNiche(input.nicheText, input.script);
  const goal = detectDirectorGoal(input.goalText, input.script);
  const count = Math.max(1, Math.floor(input.framesCount));
  if (!input.enabled) return { applied: false, reason: "off", niche, goal, frames: [] };
  if (hasFixedReferenceComposition(input.script)) {
    return { applied: false, reason: "fixed_reference", niche, goal, frames: [] };
  }
  const user = detectUserCompositionCommand(input.script);
  if (user) {
    return {
      applied: true,
      reason: "user_command",
      niche,
      goal,
      frames: Array.from({ length: count }, (_, i) => ({ idx: i + 1, preset: user, source: "user" as const })),
    };
  }
  const pool = orderedPool(niche, goal);
  const frames: DirectorFrameChoice[] = [];
  for (let i = 0; i < count; i++) {
    let preset = pool[i % pool.length]!;
    if (i === count - 1 && count > 1) {
      const calm = (["symmetry", "leading_lines"] as DirectorPresetId[]).find((p) => pool.includes(p));
      if (calm && calm !== frames[i - 1]?.preset) preset = calm;
      else if (preset === frames[i - 1]?.preset) preset = pool[(i + 1) % pool.length]!;
    }
    frames.push({ idx: i + 1, preset, source: "auto" });
  }
  return { applied: true, reason: "auto", niche, goal, frames };
}

/** Блок инструкций для запроса разбивки сценария на кадры. Пустая строка - слой не применяется. */
export function directorBreakdownInstruction(plan: DirectorPlan): string {
  if (!plan.applied || plan.frames.length === 0) return "";
  const lines = plan.frames.map((f) => {
    const p = DIRECTOR_PRESETS[f.preset];
    return `Кадр ${f.idx}: ${p.cue}.`;
  });
  return [
    "",
    "Режиссёрская композиция: для каждого кадра впиши в его английский prompt ровно один указанный ниже приём композиции, короткой фразой.",
    "Не складывай несколько приёмов в один кадр. Не добавляй предметы, факты и надписи, которых нет в сценарии. Сохраняй героя, одежду и направление света одинаковыми между кадрами.",
    "Если сценарий прямо задаёт ракурс или композицию кадра, следуй сценарию, а не подсказке.",
    "Оставляй главный объект и место под текст в центральной части кадра 9:16, не у самых краёв.",
    ...lines,
  ].join("\n");
}

/** Строка движения камеры для видео по кадрам. Пустая строка - слой не применяется. */
export function directorVideoMotionLine(plan: DirectorPlan): string {
  if (!plan.applied || plan.frames.length === 0) return "";
  const used = Array.from(new Set(plan.frames.map((f) => f.preset)));
  const motions = used.slice(0, 3).map((id) => DIRECTOR_PRESETS[id].motion);
  return `Camera: ${motions.join("; ")}. Keep each frame's composition and the main subject intact.`;
}
