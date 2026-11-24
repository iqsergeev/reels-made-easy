/**
 * Воронка нового пользователя: шесть экранов по порядку при первом входе в кабинет.
 * 1 подложки → 2 ниша → 3 «Сгенерировать хуки» → 4 хуки → 5 сборка → 6 готовые ролики.
 * Потом обычный кабинет. Instagram в воронке не спрашиваем: он подключается в «Профиле».
 *
 * Новым считается тот, у кого нет ни ниши, ни сборок (как и раньше для онбординга).
 * Шаг хранится в localStorage по id пользователя, чтобы перезагрузка или возврат
 * с Instagram продолжали воронку, а не выкидывали в кабинет. У тех, кто уже прошёл
 * онбординг, записи нет - их воронка не трогает.
 */

export const FUNNEL_STEPS = ["backings", "niche", "generate", "hooks", "build", "final"] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];
export const FUNNEL_TOTAL = FUNNEL_STEPS.length;

/** Сколько подложек нужно на первом шаге: от одной до трёх. */
export const FUNNEL_MIN_BACKINGS = 1;
export const FUNNEL_MAX_BACKINGS = 3;

export type FunnelState = {
  step: FunnelStep;
  /** Подложки, загруженные в воронке (пути в бакете), по порядку. */
  paths: string[];
  /** Какие сборки были до запуска: новая готовая или упавшая - уже наша. */
  readyBefore?: string | null;
  latestBefore?: string | null;
};

export const FUNNEL_START: FunnelState = { step: "backings", paths: [] };

export function funnelStepNumber(step: FunnelStep): number {
  return FUNNEL_STEPS.indexOf(step) + 1;
}

export function canLeaveBackings(count: number): boolean {
  return count >= FUNNEL_MIN_BACKINGS && count <= FUNNEL_MAX_BACKINGS;
}

/** Сколько ещё видео можно добавить на первом шаге. */
export function backingRoom(uploaded: number, uploading: number): number {
  return Math.max(0, FUNNEL_MAX_BACKINGS - uploaded - uploading);
}

export function funnelStorageKey(userId: string): string {
  return `hr-funnel:${userId}`;
}

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function isStep(v: unknown): v is FunnelStep {
  return typeof v === "string" && (FUNNEL_STEPS as readonly string[]).includes(v);
}

/** Шаги прежних версий воронки: «instagram» убран - дальше генерация хуков. */
export function migrateStep(v: unknown): FunnelStep | null {
  if (v === "instagram") return "generate";
  return isStep(v) ? v : null;
}

export function readFunnel(
  storage: KV | null | undefined,
  userId: string | null,
): FunnelState | null {
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(funnelStorageKey(userId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Omit<FunnelState, "step">> & { step?: unknown };
    const step = migrateStep(v.step);
    if (!step) return null;
    const paths = Array.isArray(v.paths)
      ? v.paths.filter((p): p is string => typeof p === "string").slice(0, FUNNEL_MAX_BACKINGS)
      : [];
    return {
      step,
      paths,
      readyBefore: typeof v.readyBefore === "string" ? v.readyBefore : null,
      latestBefore: typeof v.latestBefore === "string" ? v.latestBefore : null,
    };
  } catch {
    return null;
  }
}

export function writeFunnel(
  storage: KV | null | undefined,
  userId: string | null,
  state: FunnelState,
): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(funnelStorageKey(userId), JSON.stringify(state));
  } catch {
    // приватный режим Safari: воронка просто не переживёт перезагрузку
  }
}

export function clearFunnel(storage: KV | null | undefined, userId: string | null): void {
  if (!storage || !userId) return;
  try {
    storage.removeItem(funnelStorageKey(userId));
  } catch {
    // нечего чистить
  }
}

/** Показывать ли воронку при входе: начатая воронка или совсем новый пользователь. */
export function shouldEnterFunnel(args: {
  saved: FunnelState | null;
  niche: string | null;
  hasBatch: boolean;
}): boolean {
  if (args.saved) return true;
  return !args.niche && !args.hasBatch;
}

/**
 * Старт воронки зависит от подписки: чат сначала, подложки - у подписчика.
 * Бесплатный пользователь, который уже загрузил подложки в старой воронке,
 * продолжает её до сборки демо-роликов - не ломаем начатый путь.
 */
export function adjustFunnelForTier(
  state: FunnelState,
  paid: boolean,
  hasNiche: boolean,
): FunnelState {
  const startedOld =
    state.paths.length > 0 ||
    state.step === "generate" ||
    state.step === "hooks" ||
    state.step === "build" ||
    state.step === "final";
  if (!paid && startedOld) return state;
  // Пустые подложки в начале воронки: сначала чат. После чата направление уже есть - не возвращаем назад.
  if (!hasNiche && state.step === "backings" && state.paths.length === 0)
    return { ...state, step: "niche" };
  return state;
}

/**
 * С какого шага продолжить после перезагрузки. Хуки живут только в памяти экрана,
 * поэтому шаг 5 начинается заново с 4. Сборка в работе - шаг 6, готова - шаг 7.
 */
export function resumeFunnel(
  saved: FunnelState | null,
  ctx: {
    activeBatches: number;
    readyId: string | null;
    latestId: string | null;
    latestStatus: string | null;
  },
): FunnelState {
  const state = saved ?? FUNNEL_START;
  if (state.step === "build" || state.step === "final") {
    const outcome = buildOutcome(state, ctx);
    if (outcome === "ready") return { ...state, step: "final" };
    return { ...state, step: "build" };
  }
  if (ctx.activeBatches > 0 && saved) return { ...state, step: "build" };
  if (state.step === "hooks") return { ...state, step: "generate" };
  return state;
}

/** Чем кончилась сборка, запущенная в воронке. */
export function buildOutcome(
  state: Pick<FunnelState, "readyBefore" | "latestBefore">,
  ctx: {
    activeBatches: number;
    readyId: string | null;
    latestId: string | null;
    latestStatus: string | null;
  },
): "working" | "ready" | "failed" {
  if (ctx.activeBatches > 0) return "working";
  if (ctx.readyId && ctx.readyId !== (state.readyBefore ?? null)) return "ready";
  if (
    ctx.latestId &&
    ctx.latestId !== (state.latestBefore ?? null) &&
    ctx.latestStatus === "failed"
  )
    return "failed";
  return "working";
}
