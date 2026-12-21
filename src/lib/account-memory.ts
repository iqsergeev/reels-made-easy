/**
 * Чистая логика привязки «Моей памяти» и базы знаний OKI к выбранному аккаунту.
 *
 * Правила:
 * 1. Общая база экспертности (accountId = null) хранится отдельно и никогда не пропадает.
 * 2. Первый подключённый аккаунт автоматически подхватывает общую базу экспертности как основу.
 * 3. Второй и следующие аккаунты получают свою изолированную память и кнопку «Подтянуть базовую экспертность».
 * 4. Переключение активного аккаунта сразу переключает читаемую и записываемую память.
 */
import { MEMORY_LAYER_MAX, joinMemoryLayers, type MemoryLayers } from "./memory-portrait";

export type AccountMemoryEntry = {
  facts: string;
  voice: string;
  stories: string;
  portrait: string | null;
  savedAt: string | null;
  inheritedFromBase?: boolean;
};

export type AccountMemoriesMap = Record<string, AccountMemoryEntry>;

export const MAX_ACCOUNT_MEMORIES = 50;

export const EMPTY_MEMORY_LAYERS: MemoryLayers = { facts: "", voice: "", stories: "" };

export function normalizeAccountId(id: string | null | undefined): string | null {
  if (typeof id !== "string") return null;
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 120) return null;
  return trimmed;
}

export function clipLayer(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, MEMORY_LAYER_MAX);
}

export function hasMemoryLayers(layers: Partial<MemoryLayers> | null | undefined): boolean {
  if (!layers) return false;
  return Boolean(layers.facts?.trim() || layers.voice?.trim() || layers.stories?.trim());
}

/** Безопасно разобрать JSONB-карту account_memories из базы. */
export function parseAccountMemories(raw: unknown): AccountMemoriesMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: AccountMemoriesMap = {};
  for (const [rawKey, val] of Object.entries(raw as Record<string, unknown>)) {
    const key = normalizeAccountId(rawKey);
    if (!key || !val || typeof val !== "object" || Array.isArray(val)) continue;
    const rec = val as Record<string, unknown>;
    const facts = clipLayer(rec["facts"]);
    const voice = clipLayer(rec["voice"]);
    const stories = clipLayer(rec["stories"]);
    const portraitRaw = typeof rec["portrait"] === "string" && rec["portrait"].trim() ? rec["portrait"].trim() : null;
    const portrait = portraitRaw ?? (hasMemoryLayers({ facts, voice, stories }) ? joinMemoryLayers({ facts, voice, stories }) : null);
    const savedAt = typeof rec["savedAt"] === "string" && rec["savedAt"].trim() ? rec["savedAt"] : null;
    out[key] = {
      facts,
      voice,
      stories,
      portrait,
      savedAt,
      ...(rec["inheritedFromBase"] === true ? { inheritedFromBase: true } : {}),
    };
  }
  return out;
}

export function isFirstConnectedAccount(
  accountId: string,
  firstAccountId: string | null,
  map: AccountMemoriesMap,
): boolean {
  const norm = normalizeAccountId(accountId);
  if (!norm) return false;
  const firstNorm = normalizeAccountId(firstAccountId);
  if (firstNorm) return norm === firstNorm;
  return Object.keys(map).length === 0;
}

/** Содержит ли слой current уже все непустые строки из base. */
function layerContainsBase(current: string, base: string): boolean {
  const baseLines = base
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!baseLines.length) return true;
  const curNorm = current.toLowerCase();
  return baseLines.every((line) => curNorm.includes(line.toLowerCase()));
}

/** Можно ли подтянуть базовую экспертность в этот аккаунт (есть непустая база и она ещё не вся там). */
export function canPullBaseExpertise(current: MemoryLayers, base: MemoryLayers): boolean {
  if (!hasMemoryLayers(base)) return false;
  return (
    !layerContainsBase(current.facts, base.facts) ||
    !layerContainsBase(current.voice, base.voice) ||
    !layerContainsBase(current.stories, base.stories)
  );
}

function mergeLayerText(current: string, base: string): string {
  const cur = clipLayer(current);
  const b = clipLayer(base);
  if (!b) return cur;
  if (!cur) return b;
  const curLower = cur.toLowerCase();
  const missingLines = b
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !curLower.includes(l.toLowerCase()));
  if (!missingLines.length) return cur;
  return `${cur}\n${missingLines.join("\n")}`.slice(0, MEMORY_LAYER_MAX);
}

/**
 * Аккуратно подтягивает базовую экспертность в память выбранного аккаунта:
 * пустые слои заполняет целиком, а в уже заполненные дописывает только недостающие строки.
 */
export function mergeBaseExpertise(current: MemoryLayers, base: MemoryLayers): MemoryLayers {
  return {
    facts: mergeLayerText(current.facts, base.facts),
    voice: mergeLayerText(current.voice, base.voice),
    stories: mergeLayerText(current.stories, base.stories),
  };
}

export type ResolvedAccountMemory = {
  scope: "base" | "account";
  accountId: string | null;
  layers: MemoryLayers;
  portrait: string | null;
  savedAt: string | null;
  inheritedFromBase: boolean;
  /** Первый аккаунт впервые подхватил базу - стоит сохранить копию под его id. */
  shouldPersistInheritance: boolean;
  /** Для этого аккаунта доступна кнопка «Подтянуть базовую экспертность». */
  canPullBase: boolean;
};

export function resolveAccountMemory(params: {
  base: MemoryLayers;
  basePortrait: string | null;
  baseSavedAt: string | null;
  accountMemories: AccountMemoriesMap;
  accountId: string | null | undefined;
  firstAccountId: string | null | undefined;
  lang?: "ru" | "en";
}): ResolvedAccountMemory {
  const lang = params.lang ?? "ru";
  const accountId = normalizeAccountId(params.accountId);
  const baseLayers: MemoryLayers = {
    facts: clipLayer(params.base.facts),
    voice: clipLayer(params.base.voice),
    stories: clipLayer(params.base.stories),
  };
  const basePortrait = params.basePortrait?.trim() || (hasMemoryLayers(baseLayers) ? joinMemoryLayers(baseLayers, lang) : null);

  if (!accountId) {
    return {
      scope: "base",
      accountId: null,
      layers: baseLayers,
      portrait: basePortrait,
      savedAt: params.baseSavedAt,
      inheritedFromBase: false,
      shouldPersistInheritance: false,
      canPullBase: false,
    };
  }

  const existing = params.accountMemories[accountId];
  if (existing) {
    const layers: MemoryLayers = {
      facts: existing.facts,
      voice: existing.voice,
      stories: existing.stories,
    };
    return {
      scope: "account",
      accountId,
      layers,
      portrait: existing.portrait ?? (hasMemoryLayers(layers) ? joinMemoryLayers(layers, lang) : null),
      savedAt: existing.savedAt,
      inheritedFromBase: Boolean(existing.inheritedFromBase),
      shouldPersistInheritance: false,
      canPullBase: canPullBaseExpertise(layers, baseLayers),
    };
  }

  const isFirst = isFirstConnectedAccount(accountId, normalizeAccountId(params.firstAccountId), params.accountMemories);
  if (isFirst && hasMemoryLayers(baseLayers)) {
    return {
      scope: "account",
      accountId,
      layers: { ...baseLayers },
      portrait: basePortrait,
      savedAt: params.baseSavedAt,
      inheritedFromBase: true,
      shouldPersistInheritance: true,
      canPullBase: false,
    };
  }

  return {
    scope: "account",
    accountId,
    layers: { ...EMPTY_MEMORY_LAYERS },
    portrait: null,
    savedAt: null,
    inheritedFromBase: false,
    shouldPersistInheritance: false,
    canPullBase: hasMemoryLayers(baseLayers),
  };
}

export function writeAccountMemoryEntry(
  map: AccountMemoriesMap,
  accountId: string,
  layers: MemoryLayers,
  options?: { inheritedFromBase?: boolean; savedAt?: string; lang?: "ru" | "en" },
): AccountMemoriesMap {
  const norm = normalizeAccountId(accountId);
  if (!norm) return map;
  const clean: MemoryLayers = {
    facts: clipLayer(layers.facts),
    voice: clipLayer(layers.voice),
    stories: clipLayer(layers.stories),
  };
  const portrait = hasMemoryLayers(clean) ? joinMemoryLayers(clean, options?.lang ?? "ru") : null;
  const savedAt = options?.savedAt ?? new Date().toISOString();
  const next: AccountMemoriesMap = {
    ...map,
    [norm]: {
      ...clean,
      portrait,
      savedAt,
      ...(options?.inheritedFromBase ? { inheritedFromBase: true } : {}),
    },
  };
  const keys = Object.keys(next);
  if (keys.length > MAX_ACCOUNT_MEMORIES) {
    delete next[keys[0]!];
  }
  return next;
}
