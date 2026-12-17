import type { TextStyle } from "./text-style";

/** Server-owned, immutable review codec marker in the existing style JSON.
 * The video renderer only receives resolved visual fields, never this marker. */
export const NATIVE_REVIEW_MARKER = "native-v1";
export const NATIVE_REVIEW_COLUMN = "text_style->>workshop_review";

export function hasNativeWorkshopReview(raw: unknown): boolean {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw) &&
    (raw as Record<string, unknown>)["workshop_review"] === NATIVE_REVIEW_MARKER;
}

export function withNativeWorkshopReview(style: TextStyle | undefined): Partial<TextStyle> & { workshop_review: string } {
  return { ...style, workshop_review: NATIVE_REVIEW_MARKER };
}
