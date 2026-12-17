/** An inert selector: no browser, I/O, calls to AI, account lookup or writes.
 * All HookContext evidence must come from a trusted caller, not request JSON.
 * Never pass clip paths, filenames, images, transcripts or raw source captions. */
export const HOOK_LANGUAGES = ["ru", "en"] as const;
export type HookLanguage = (typeof HOOK_LANGUAGES)[number];
export const HOOK_TOPICS = ["real-estate", "ceramics", "content", "general"] as const;
export type HookTopic = (typeof HOOK_TOPICS)[number];
export const HOOK_ANGLES = [
  "quick-check", "tradeoff", "small-detail", "first-step", "myth", "missed-step", "specific-question",
] as const;
export type HookAngle = (typeof HOOK_ANGLES)[number];
export const TREND_PROVIDERS = ["tiktok-discovery", "google-trends", "open-editorial"] as const;
export type HookTrendProvider = (typeof TREND_PROVIDERS)[number];
const DAY_MS = 86_400_000;
const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const MARKET = /^(?:[A-Z]{2}|GLOBAL)$/;

type LanguageCatalog = Record<HookTopic, Record<HookAngle, string>>;
/** Editorial phrasing owned by xReels. Source cards can select an angle, not inject prose. */
const CATALOG: Record<HookLanguage, LanguageCatalog> = {
  ru: {
    "real-estate": {
      "quick-check": "Что проверить до аванса за квартиру?",
      tradeoff: "Тихий двор или удобная дорога: что важнее?",
      "small-detail": "Какая деталь выдаёт шумную квартиру?",
      "first-step": "С чего начать первый просмотр квартиры?",
      myth: "Готовый ремонт не отвечает на вопрос о планировке.",
      "missed-step": "Что легко пропустить на просмотре квартиры?",
      "specific-question": "Что спросить о доме до второго просмотра?",
    },
    ceramics: {
      "quick-check": "Как понять, что глина ещё подходит для лепки?",
      tradeoff: "Начать с кружки или с маленькой миски?",
      "small-detail": "Как заметить неровный край до сушки?",
      "first-step": "С чего начать лепку на маленькой кухне?",
      myth: "Для первой чашки не обязательно покупать круг.",
      "missed-step": "Какой шаг чаще забывают перед сушкой глины?",
      "specific-question": "Когда лучше прикрепить ручку к кружке?",
    },
    content: {
      "quick-check": "Какие первые слова дают повод досмотреть?",
      tradeoff: "Переснять ролик или поменять первую фразу?",
      "small-detail": "Какая деталь в кадре меняет весь смысл?",
      "first-step": "С чего начать Reels, когда кадры уже есть?",
      myth: "Дополнительный монтаж не заменяет ясную мысль.",
      "missed-step": "Проверь этот стык между хуком и описанием.",
      "specific-question": "Какой вопрос твой ролик действительно закрывает?",
    },
    general: {
      "quick-check": "Что стоит проверить перед первым шагом?",
      tradeoff: "Упростить задачу или начать с другой стороны?",
      "small-detail": "Какая маленькая деталь меняет решение?",
      "first-step": "С чего начать, если вариантов слишком много?",
      myth: "Не обязательно начинать со сложного.",
      "missed-step": "Какой шаг легко пропустить в самом начале?",
      "specific-question": "Какой один вопрос помог бы выбрать?",
    },
  },
  en: {
    "real-estate": {
      "quick-check": "What should you check before putting down a deposit?",
      tradeoff: "A quieter street or an easier commute?",
      "small-detail": "What can hint that an apartment is noisy?",
      "first-step": "Where should you start at a first viewing?",
      myth: "New finishes don't tell you whether the layout works.",
      "missed-step": "What's easy to miss when viewing an apartment?",
      "specific-question": "What would you ask before a second viewing?",
    },
    ceramics: {
      "quick-check": "How can you tell if clay is still workable?",
      tradeoff: "Start with a mug or a small bowl?",
      "small-detail": "How do you spot an uneven rim before drying?",
      "first-step": "How do you start hand-building in a small kitchen?",
      myth: "You don't need a wheel for your first cup.",
      "missed-step": "What can you overlook before letting clay dry?",
      "specific-question": "When should you attach the handle to a mug?",
    },
    content: {
      "quick-check": "What first line gives people a reason to watch?",
      tradeoff: "Reshoot the clip or change the first line?",
      "small-detail": "Which detail in a shot can change what it means?",
      "first-step": "Where do you start if you already have footage?",
      myth: "More edits can't replace a clear idea.",
      "missed-step": "Does the caption follow through on the opening line?",
      "specific-question": "What's one question your video can actually answer?",
    },
    general: {
      "quick-check": "What would you check before taking the first step?",
      tradeoff: "Make the task smaller or change your approach?",
      "small-detail": "Which small detail might change your decision?",
      "first-step": "Where do you start when there are too many options?",
      myth: "You don't have to start with the hardest part.",
      "missed-step": "What's easy to overlook right at the start?",
      "specific-question": "What one question would help you choose?",
    },
  },
};

export type ReviewedTrendPattern = {
  id: string;
  provider: HookTrendProvider;
  lang: HookLanguage;
  topic: Exclude<HookTopic, "general">;
  market: string;
  angle: HookAngle;
  observedAt: number;
  validUntil: number;
  /** Internal attestation: reviewed commercial use of derived patterns, not a public page license. */
  rights: "commercial-patterns-approved" | "not-approved";
  reviewId: string;
};

export type SelectedHookAccount = { ownerId: string; accountId: string; active: boolean };
export type SelectedAccountPattern = {
  ownerId: string;
  accountId: string;
  lang: HookLanguage;
  topic: Exclude<HookTopic, "general">;
  analyzedAt: number;
  completed: boolean;
  angles: readonly HookAngle[];
};
export type HookContext = {
  /** UTC epoch milliseconds, injected by caller. Market is not inferred from the IP. */
  now: number;
  lang: HookLanguage;
  topic?: HookTopic;
  market?: string;
  ownerId: string;
  /** Optional opaque clip key. Changes the editorial order, never infers clip content. */
  clipSeed?: string;
  selectedAccount?: SelectedHookAccount;
  accountPattern?: SelectedAccountPattern;
  trends?: readonly ReviewedTrendPattern[];
  /** Ephemeral, normalized match keys for licensed or own protected material; no raw captions. */
  excludedKeys?: ReadonlySet<string>;
};
export type HookOrigin = "trend" | "account" | "evergreen";
export type HookSuggestion = Readonly<{
  angle: HookAngle;
  text: string;
  origin: HookOrigin;
  label: string;
  fallbackFor?: Exclude<HookOrigin, "evergreen">;
  trend?: Readonly<{ provider: HookTrendProvider; signalId: string; observedAt: number }>;
}>;

const labels = {
  ru: {
    "tiktok-discovery": "По сигналу TikTok",
    "google-trends": "По интересу в поиске Google",
    "open-editorial": "По открытым данным",
    account: "Из разбора выбранного аккаунта",
    evergreen: "Редакционный вариант",
  },
  en: {
    "tiktok-discovery": "From a TikTok trend signal",
    "google-trends": "From Google search interest",
    "open-editorial": "From open trend data",
    account: "From the selected account analysis",
    evergreen: "Editorial option",
  },
} as const;

const words = (value: string): string[] =>
  value.normalize("NFKC").toLowerCase().replace(/ё/g, "е").match(/[\p{L}\p{N}]+/gu) ?? [];
const normalized = (value: string): string => words(value).join(" ");
const RUN = 4;
function matchKeys(value: string): string[] {
  const parts = words(value);
  return [
    "exact:" + parts.join(" "),
    ...Array.from({ length: Math.max(0, parts.length - RUN + 1) }, (_, i) => "run:" + parts.slice(i, i + RUN).join(" ")),
  ];
}
/** Used only against short authorized samples in offline curation; indexes stay private. */
export function prepareHookCopyExclusions(authorizedText: readonly string[]): ReadonlySet<string> {
  return new Set(authorizedText.slice(0, 1_000).flatMap((value) => matchKeys(value.slice(0, 1_000))));
}
const validTime = (time: number) => Number.isSafeInteger(time) && time > 0;
const fresh = (now: number, then: number, age: number) =>
  validTime(now) && validTime(then) && then <= now && now - then <= age;

type CandidatePools = { trends: HookSuggestion[]; account: HookSuggestion[]; editorial: HookSuggestion[] };
function candidatePools(context: HookContext): CandidatePools {
  const topic = context.topic && HOOK_TOPICS.includes(context.topic) ? context.topic : "general";
  const recognizedLanguage = HOOK_LANGUAGES.includes(context.lang);
  const lang = recognizedLanguage ? context.lang : "ru";
  const pool: CandidatePools = { trends: [], account: [], editorial: [] };
  const phraseByAngle = CATALOG[lang][topic];
  const output = (angle: HookAngle, origin: HookOrigin, signal?: ReviewedTrendPattern): HookSuggestion | null => {
    if (!HOOK_ANGLES.includes(angle)) return null;
    const text = phraseByAngle[angle];
    if (!text || text.length > 95 || matchKeys(text).some((key) => context.excludedKeys?.has(key))) return null;
    return {
      angle, origin, text,
      label: labels[lang][signal?.provider ?? (origin === "trend" ? "evergreen" : origin)],
      ...(signal ? { trend: { provider: signal.provider, signalId: signal.id, observedAt: signal.observedAt } } : {}),
    };
  };
  const editorial = (angle: HookAngle) => {
    const suggestion = output(angle, "evergreen");
    if (suggestion) pool.editorial.push(suggestion);
  };
  // Rotate evergreen variety per opaque clip identity; same clip/revision
  // remains deterministic. Do not use media path, filename or a username.
  const shift = context.clipSeed && SAFE_ID.test(context.clipSeed)
    ? [...context.clipSeed].reduce((seed, char) => (seed * 31 + char.charCodeAt(0)) % HOOK_ANGLES.length, 0)
    : 0;
  [...HOOK_ANGLES.slice(shift), ...HOOK_ANGLES.slice(0, shift)].forEach(editorial);
  if (!recognizedLanguage || topic === "general") return pool; // Do not invent a source match.
  if (context.market && MARKET.test(context.market))
    for (const signal of (context.trends ?? []).slice(0, 128)
      .filter((s) => s.rights === "commercial-patterns-approved" && SAFE_ID.test(s.id) && SAFE_ID.test(s.reviewId)
        && TREND_PROVIDERS.includes(s.provider) && s.lang === lang && s.topic === topic && s.market === context.market
        && fresh(context.now, s.observedAt, 7 * DAY_MS) && validTime(s.validUntil)
        && s.validUntil > context.now && s.validUntil > s.observedAt)
      .sort((a, b) => b.observedAt - a.observedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      const candidate = output(signal.angle, "trend", signal);
      if (candidate && !pool.trends.some((t) => t.angle === candidate.angle)) pool.trends.push(candidate);
    }
  const { selectedAccount: selected, accountPattern: report } = context;
  if (selected?.active === true && selected.ownerId === context.ownerId && selected.accountId && report?.completed === true
    && report.ownerId === context.ownerId && report.accountId === selected.accountId
    && report.lang === lang && report.topic === topic && fresh(context.now, report.analyzedAt, 30 * DAY_MS)) {
    for (const angle of new Set(report.angles.slice(0, HOOK_ANGLES.length))) {
      const candidate = output(angle, "account");
      if (candidate) pool.account.push(candidate);
    }
  }
  return pool;
}

const distinctFrom = (candidate: HookSuggestion, existing: readonly HookSuggestion[]) =>
  existing.every((other) => other.angle !== candidate.angle && normalized(other.text) !== normalized(candidate.text));

export type HookSelection = { ok: true; hooks: readonly [HookSuggestion, HookSuggestion, HookSuggestion] } |
  { ok: false; hooks: readonly []; reason: "not-enough-safe-angles" };

/** Try all eligible trend/account pairs before falling back, so the same angle
 * in both sources doesn't greedily hide an otherwise valid three-slot result. */
export function selectBackingHooks(context: HookContext): HookSelection {
  const { trends, account, editorial } = candidatePools(context);
  let best: HookSelection = { ok: false, hooks: [], reason: "not-enough-safe-angles" };
  let bestScore = -1;
  for (const t of [...trends, null]) for (const a of [...account, null]) {
    if (t && a && !distinctFrom(a, [t])) continue;
    const selected = [t, a].filter((choice): choice is HookSuggestion => Boolean(choice));
    const free = editorial.filter((choice) => distinctFrom(choice, selected));
    const assign = (requested: "trend" | "account", choice: HookSuggestion | null) =>
      choice ?? (free[0] ? { ...free.shift()!, fallbackFor: requested } : null);
    const first = assign("trend", t);
    const second = assign("account", a);
    const third = free.shift();
    if (!first || !second || !third || !distinctFrom(second, [first]) || !distinctFrom(third, [first, second])) continue;
    const score = (t ? 2 : 0) + (a ? 1 : 0);
    if (score > bestScore) {
      best = { ok: true, hooks: [first, second, third] };
      bestScore = score;
    }
  }
  return best;
}

export type HookSlot = Readonly<{ id: string; suggestion: HookSuggestion; editedText?: string }>;
export type ClipHookState = Readonly<{
  id: string;
  scope: string;
  revision: number;
  hooks: readonly HookSlot[];
  /** Local suggestion history only. Never mixes text or state between clips. */
  retired?: readonly HookSuggestion[];
}>;
type ReplaceHookRequest = { clipId: string; slotId: string; expectedScope: string; expectedRevision: number };

/** Explicit client action only. Preserve all other slots and clips by reference,
 * including their edits. Refuse to replace an edited slot until the UI clears it. */
export function replaceBackingHook(
  clips: readonly ClipHookState[],
  request: ReplaceHookRequest,
  currentScope: string,
  context: HookContext,
): { replaced: boolean; clips: readonly ClipHookState[] } {
  const index = clips.findIndex((clip) => clip.id === request.clipId);
  const clip = clips[index];
  const unchanged = { replaced: false, clips };
  if (!clip || currentScope !== request.expectedScope || clip.scope !== currentScope ||
      clip.revision !== request.expectedRevision || clips.some((other, i) => i !== index && other.id === clip.id))
    return unchanged;
  const matches = clip.hooks.filter((slot) => slot.id === request.slotId);
  const slot = matches[0];
  if (!slot || matches.length !== 1 || slot.editedText !== undefined) return unchanged;
  const { trends, account, editorial } = candidatePools(context);
  const requested = slot.suggestion.fallbackFor ?? slot.suggestion.origin;
  const options = requested === "trend" ? [...trends, ...editorial]
    : requested === "account" ? [...account, ...editorial] : editorial;
  const otherText = clip.hooks.map((other) => other.editedText ?? other.suggestion.text);
  const seen = [...clip.hooks.map((other) => other.suggestion), ...(clip.retired ?? [])];
  const next = options.find((option) =>
    distinctFrom(option, seen) &&
    !otherText.some((text) => normalized(text) === normalized(option.text)));
  if (!next) return unchanged;
  const suggestion: HookSuggestion = next.origin === "evergreen" && requested !== "evergreen"
    ? { ...next, fallbackFor: requested } : next;
  return {
    replaced: true,
    clips: clips.map((other, i) => i === index
      ? { ...clip, revision: clip.revision + 1,
        retired: [...(clip.retired ?? []), slot.suggestion].slice(-HOOK_ANGLES.length),
        hooks: clip.hooks.map((h) => h.id === request.slotId ? { id: h.id, suggestion } : h) }
      : other),
  };
}

/** Map only reviewed account themes into the original editorial bank. Unknown
 * topical text is never inserted verbatim or attributed to the clip. */
export function backingHookTopicFromReport(raw: string): HookTopic {
  const value = raw.normalize("NFKC").toLowerCase().slice(0, 420);
  if (/керамик|гончар|лепк|глин|ceramic|pottery|clay/u.test(value)) return "ceramics";
  if (/недвижим|ри[еэ]лт|квартир|апартамент|real estate|apartment|property/u.test(value)) return "real-estate";
  if (/контент|рилс|монтаж|reels|content creat|video edit/u.test(value)) return "content";
  return "general";
}

/** Calls only use this after an exact, recently verified account response.
 * Retain mechanical diversity even if an AI/provider supplied none or repeated IDs. */
export function backingHooksFromReviewedPatterns(
  lang: HookLanguage, topic: HookTopic, angles: readonly HookAngle[], index: number,
  hasAccountEvidence: boolean,
): readonly HookSuggestion[] {
  const approved = [...new Set(angles.filter((angle) => HOOK_ANGLES.includes(angle)))];
  const bank = [...approved, ...HOOK_ANGLES.filter((angle) => !approved.includes(angle))];
  const offset = (index * 3) % bank.length;
  return [...bank.slice(offset), ...bank.slice(0, offset)].slice(0, 3).map((angle) => {
    const account = hasAccountEvidence && approved.includes(angle);
    return {
      angle, text: CATALOG[lang][topic][angle], origin: account ? "account" : "evergreen",
      label: account
        ? lang === "en" ? "An angle from your account analysis" : "Приём из разбора аккаунта"
        : hasAccountEvidence && topic !== "general"
          ? lang === "en" ? "Editorial option on your account's topic" : "Редакционный хук по теме аккаунта"
          : labels[lang].evergreen,
    };
  });
}
