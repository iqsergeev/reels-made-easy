/**
 * Гайд OKI «С чего начать»: чистая логика шагов, прогресса, видимости кнопки «?» и автозапуска.
 * Все 6 шагов выполняются прямо внутри чата OKI без переходов на другие страницы кабинета.
 */
import { CREDIT_COSTS } from "./credits";

export const GUIDE_STEPS = [
  "memory",
  "socials",
  "analysis",
  "backings",
  "autopilot",
  "first_reel",
] as const;

export type GuideStep = (typeof GUIDE_STEPS)[number];

export type GuideStepStatus = "pending" | "done" | "skipped";

export type GuideStepsMap = Record<GuideStep, GuideStepStatus>;

export const GUIDE_STEP_LABELS: Record<GuideStep, { ru: string; en: string }> = {
  memory: { ru: "Память и ниша", en: "Memory & niche" },
  socials: { ru: "Соцсети", en: "Social accounts" },
  analysis: { ru: "Разбор аккаунта", en: "Account analysis" },
  backings: { ru: "Подложки", en: "Backings" },
  autopilot: { ru: "Расписание и автопилот", en: "Schedule & autopilot" },
  first_reel: { ru: "Первый ролик", en: "First reel" },
};

export const GUIDE_STEP_SHORT: Record<GuideStep, { ru: string; en: string }> = {
  memory: { ru: "Память", en: "Memory" },
  socials: { ru: "Соцсети", en: "Socials" },
  analysis: { ru: "Разбор", en: "Analysis" },
  backings: { ru: "Подложки", en: "Backings" },
  autopilot: { ru: "Автопилот", en: "Autopilot" },
  first_reel: { ru: "Первый ролик", en: "First reel" },
};

export const GUIDE_DAILY_TURNS = 80;
export const GUIDE_HISTORY_MAX = 60;
export const GUIDE_REPLY_CREDITS = CREDIT_COSTS.okiAnswer;

export type GuidePaidActionKind = "analysis" | "first_reel";

export type GuidePendingAction = {
  id: string;
  kind: GuidePaidActionKind;
  title: string;
  summary: string;
  price: number;
  balance: number | null;
  allowance: number | null;
  topic?: string | undefined;
  format?: "video" | "carousel" | undefined;
};

export type GuideMessageWidget =
  | { type: "memory_saved"; summary: string }
  | { type: "connect_socials" }
  | { type: "upload_backings"; count: number }
  | { type: "backings_ready"; count: number }
  | { type: "manual_publish" }
  | { type: "autopilot_setup"; slots: string[]; publish: boolean }
  | { type: "pending_action"; action: GuidePendingAction };

export type GuideMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: number;
  widget?: GuideMessageWidget | undefined;
  creditsCharged?: number | undefined;
  balanceAfter?: number | null | undefined;
};

/** Не показывать списание и остаток кредитов в сообщениях OKI, в том числе в старой истории. */
export function guideMessageText(msg: Pick<GuideMessage, "role" | "text">): string {
  if (msg.role !== "assistant" || !/^Запустил (разбор аккаунта|сборку первого )/.test(msg.text)) return msg.text;
  return msg.text.replace(/ \(списано [^()]* кр\., остаток [^()]* кр\.\)\./, ".");
}

export type GuideSessionStatus = "active" | "paused" | "done";

export type GuideSession = {
  status: GuideSessionStatus;
  currentStep: GuideStep;
  steps: GuideStepsMap;
  messages: GuideMessage[];
  pendingAction: GuidePendingAction | null;
  autoOpened: boolean;
  turnsToday: number;
  turnsDay: string;
  updatedAt: number;
  /** Пользователь сам открыл этот шаг - остаёмся на нём, даже если он завершён. */
  viewingStep?: GuideStep | null | undefined;
  publicAnalysis?: string | null | undefined;
  manualPublish?: boolean | undefined;
};

export type GuideSetupFacts = {
  admin: boolean;
  paid: boolean;
  balance: number | null;
  allowance: number | null;
  hasMemory: boolean;
  memorySummary: string;
  accounts: { platform: string; username: string }[];
  hasAnalysis: boolean;
  analysisCanStart: boolean;
  backingsCount: number;
  hasAutopilot: boolean;
  postingSlots: string[];
  autopilotPublish: boolean;
  hasFirstReel: boolean;
  accountsUnknown?: boolean | undefined;
  manualPublish?: boolean | undefined;
  analysisSummary?: string | undefined;
};

export function isGuideStep(value: unknown): value is GuideStep {
  return typeof value === "string" && (GUIDE_STEPS as readonly string[]).includes(value);
}

export function emptyStepsMap(): GuideStepsMap {
  return {
    memory: "pending",
    socials: "pending",
    analysis: "pending",
    backings: "pending",
    autopilot: "pending",
    first_reel: "pending",
  };
}

export function parseStepsMap(raw: unknown): GuideStepsMap {
  const base = emptyStepsMap();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  for (const step of GUIDE_STEPS) {
    const v = obj[step];
    if (v === "done" || v === "skipped" || v === "pending") {
      base[step] = v;
    }
  }
  return base;
}

/**
 * Сверяем сохранённые шаги с реальными данными кабинета:
 * - если шаг уже выполнен в кабинете, он автоматически получает статус "done";
 * - пропущенный шаг ("skipped") остаётся "skipped", пока пользователь его реально не выполнит.
 */
export function reconcileGuideSteps(saved: GuideStepsMap | null | undefined, facts: GuideSetupFacts): GuideStepsMap {
  const base = saved ? { ...emptyStepsMap(), ...saved } : emptyStepsMap();
  const realDone: Record<GuideStep, boolean> = {
    memory: facts.hasMemory,
    socials: facts.accounts.length > 0,
    analysis: facts.hasAnalysis,
    backings: facts.backingsCount > 0,
    autopilot: facts.hasAutopilot,
    first_reel: facts.hasFirstReel,
  };
  for (const step of GUIDE_STEPS) {
    if (realDone[step]) {
      base[step] = "done";
    } else if (base[step] !== "skipped") {
      base[step] = "pending";
    }
  }
  return base;
}

/** Выполнены ли ВСЕ 6 шагов. Пропущенный шаг ("skipped") не считается выполненным. */
export function areAllGuideStepsDone(steps: GuideStepsMap): boolean {
  return GUIDE_STEPS.every((s) => steps[s] === "done");
}

/**
 * Показывать ли кнопку «?» рядом с «Новый чат».
 * Кнопка пропадает только когда все 6 шагов выполнены ("done").
 * Если есть хотя бы один pending или skipped шаг - кнопка остаётся.
 */
export function shouldShowGuideButton(steps: GuideStepsMap): boolean {
  return !areAllGuideStepsDone(steps);
}

/** Сколько шагов реально выполнено (skipped не считаются). */
export function guideProgress(steps: GuideStepsMap): {
  done: number;
  skipped: number;
  total: number;
  percent: number;
} {
  let done = 0;
  let skipped = 0;
  for (const s of GUIDE_STEPS) {
    if (steps[s] === "done") done += 1;
    else if (steps[s] === "skipped") skipped += 1;
  }
  const total = GUIDE_STEPS.length;
  return { done, skipped, total, percent: Math.round((done / total) * 100) };
}

/** Следующий незавершённый шаг: сначала первый pending, потом первый skipped. */
export function nextGuideStep(steps: GuideStepsMap): GuideStep | null {
  for (const s of GUIDE_STEPS) {
    if (steps[s] === "pending") return s;
  }
  for (const s of GUIDE_STEPS) {
    if (steps[s] === "skipped") return s;
  }
  return null;
}

/**
 * Следующий незавершённый шаг строго после текущего (без отката назад на шаг 1 при пропуске/переходе).
 * Если впереди pending-шагов нет, ищем оставшиеся pending с начала, затем skipped (кроме самого afterStep, если есть другие).
 */
export function nextGuideStepAfter(steps: GuideStepsMap, afterStep: GuideStep): GuideStep | null {
  const idx = GUIDE_STEPS.indexOf(afterStep);
  for (let i = idx + 1; i < GUIDE_STEPS.length; i += 1) {
    const s = GUIDE_STEPS[i]!;
    if (steps[s] === "pending") return s;
  }
  for (let i = 0; i < idx; i += 1) {
    const s = GUIDE_STEPS[i]!;
    if (steps[s] === "pending") return s;
  }
  for (let i = idx + 1; i < GUIDE_STEPS.length; i += 1) {
    const s = GUIDE_STEPS[i]!;
    if (steps[s] === "skipped") return s;
  }
  for (let i = 0; i < idx; i += 1) {
    const s = GUIDE_STEPS[i]!;
    if (steps[s] === "skipped") return s;
  }
  return steps[afterStep] === "done" ? null : afterStep;
}

/**
 * Автозапуск гайда для нового пользователя при первом входе:
 * - гайд ещё не открывался автоматически (autoOpened = false);
 * - кабинет пустой (ни один из 6 шагов ещё не выполнен);
 * - гайд не завершён явно.
 */
export function shouldAutoOpenGuide(
  session: Pick<GuideSession, "autoOpened" | "status"> | null | undefined,
  steps: GuideStepsMap,
): boolean {
  if (areAllGuideStepsDone(steps)) return false;
  if (session?.autoOpened) return false;
  if (session?.status === "done") return false;
  const { done } = guideProgress(steps);
  return done === 0;
}

export function emptyGuideSession(now = Date.now(), day = ""): GuideSession {
  return {
    status: "active",
    currentStep: "memory",
    steps: emptyStepsMap(),
    messages: [],
    pendingAction: null,
    autoOpened: false,
    turnsToday: 0,
    turnsDay: day,
    updatedAt: now,
  };
}

export function guideActionPrice(kind: GuidePaidActionKind, format?: "video" | "carousel"): number {
  if (kind === "analysis") return CREDIT_COSTS.analysis;
  return format === "carousel" ? CREDIT_COSTS.carousel : CREDIT_COSTS.video;
}

export function buildGuidePendingAction(p: {
  id: string;
  kind: GuidePaidActionKind;
  balance: number | null;
  allowance: number | null;
  topic?: string | undefined;
  format?: "video" | "carousel" | undefined;
  accountHandle?: string | undefined;
}): GuidePendingAction {
  const price = guideActionPrice(p.kind, p.format);
  if (p.kind === "analysis") {
    const who = p.accountHandle ? ` @${p.accountHandle.replace(/^@/, "")}` : "";
    return {
      id: p.id,
      kind: "analysis",
      title: `Разбор аккаунта${who}`,
      summary: "Проанализирую ролики и формат профиля, обновлю «Мою память» и предложу идеи прямо в этом чате.",
      price,
      balance: p.balance,
      allowance: p.allowance,
    };
  }
  const isCarousel = p.format === "carousel";
  const topicText = p.topic?.trim() ? ` по теме «${p.topic.trim()}»` : "";
  return {
    id: p.id,
    kind: "first_reel",
    title: isCarousel ? "Первая карусель" : "Первый ролик",
    summary: `Соберу ${isCarousel ? "карусель" : "ролик"}${topicText} под твою нишу и покажу результат прямо здесь.`,
    price,
    balance: p.balance,
    allowance: p.allowance,
    topic: p.topic?.trim() || undefined,
    format: p.format ?? "video",
  };
}

export function cleanGuideText(text: string): string {
  return text.replace(/\u2014/g, "-").replace(/\s{3,}/g, "  ").trim();
}
