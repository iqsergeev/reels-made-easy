import { z } from "zod";
import { SCENARIO_CAPTION_MAX } from "./scenario-reels";
import { SCENARIO_TEXT_MAX } from "./scenario-samples";
import { WORKSHOP_ADD_MAX } from "./workshop-drafts";

const VERSION = 1;
const DAY_MS = 86_400_000;
const ownerKey = (ownerId: string) =>
  /^[\da-z_-]{1,128}$/i.test(ownerId) ? "xreels:backing-review:v1:" + ownerId : null;
const schema = z.object({
  version: z.literal(VERSION),
  savedAt: z.number().int().positive(),
  mode: z.enum(["simple", "scenario"]),
  lang: z.enum(["ru", "en"]),
  prepared: z.boolean(),
  entries: z.array(z.object({
    id: z.string().uuid(),
    expectedUpdatedAt: z.string().datetime({ offset: true }).nullable(),
    hook: z.string().max(SCENARIO_TEXT_MAX * 3 + 4),
    caption: z.string().max(SCENARIO_CAPTION_MAX),
    dirty: z.boolean(),
  }).strict()).min(1).max(WORKSHOP_ADD_MAX),
}).strict().refine(({ entries }) => new Set(entries.map(({ id }) => id)).size === entries.length);

export type NativeReviewJournal = z.infer<typeof schema>;
export type NativeReviewEntry = NativeReviewJournal["entries"][number];

export function readNativeReviewJournal(
  ownerId: string, now = Date.now(),
  storage = typeof window === "undefined" ? undefined : tryStorage(),
): NativeReviewJournal | null {
  const key = ownerKey(ownerId);
  if (!key || !storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw || raw.length > 60_000) return null;
    const decoded = schema.safeParse(JSON.parse(raw));
    if (!decoded.success || decoded.data.savedAt > now || now - decoded.data.savedAt > DAY_MS) return null;
    return decoded.data;
  } catch { return null; }
}

export function writeNativeReviewJournal(
  ownerId: string, journal: NativeReviewJournal | null,
  storage = typeof window === "undefined" ? undefined : tryStorage(),
): boolean {
  const key = ownerKey(ownerId);
  if (!key || !storage) return false;
  try {
    if (!journal) storage.removeItem(key);
    else {
      const checked = schema.safeParse(journal);
      if (!checked.success) return false;
      storage.setItem(key, JSON.stringify(checked.data));
    }
    return true;
  } catch { return false; }
}

function tryStorage(): Storage | undefined {
  try { return window.sessionStorage; } catch { return undefined; }
}

/** A reversible way out when another tab owns the newer revision. Park the
 * exact copy without changing the server, deleting it or blocking new work. */
const MAX_PARKED = 5;
export function readParkedNativeReviews(
  ownerId: string, now = Date.now(),
  storage = typeof window === "undefined" ? undefined : tryStorage(),
): NativeReviewJournal[] {
  const key = ownerKey(ownerId);
  if (!key || !storage) return [];
  try {
    const raw = storage.getItem(key + ":parked");
    if (!raw || raw.length > MAX_PARKED * 60_000) return [];
    const parsed = z.array(schema).max(MAX_PARKED).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.filter((review) => review.savedAt <= now && now - review.savedAt <= DAY_MS) : [];
  } catch { return []; }
}

export function parkNativeReview(
  ownerId: string, journal: NativeReviewJournal,
  storage = typeof window === "undefined" ? undefined : tryStorage(),
): NativeReviewJournal[] | null {
  const key = ownerKey(ownerId);
  const now = Date.now();
  if (!key || !storage) return null;
  try {
    const existing = readParkedNativeReviews(ownerId, now, storage);
    const parsed = schema.safeParse({ ...journal, savedAt: now });
    if (!parsed.success || existing.length >= MAX_PARKED) return null;
    const next = [parsed.data, ...existing];
    // If storage is full or blocked, keep the current active journal.
    storage.setItem(key + ":parked", JSON.stringify(next));
    storage.removeItem(key);
    return next;
  } catch { return null; }
}
