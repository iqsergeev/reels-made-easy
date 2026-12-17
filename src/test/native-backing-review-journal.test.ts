import { describe, expect, it } from "vitest";
import { parkNativeReview, readParkedNativeReviews, readNativeReviewJournal, writeNativeReviewJournal, type NativeReviewJournal } from "@/lib/native-backing-review-journal";

const savedAt = Date.parse("2026-12-17T10:00:00Z");
const value: NativeReviewJournal = {
  version: 1, savedAt, mode: "scenario", lang: "ru", prepared: false,
  entries: [{
    id: "11111111-1111-4111-8111-111111111111", expectedUpdatedAt: "2026-12-17T10:00:00.000Z",
    hook: "Первый — блок.\n\nВторой.\n\nТретий.", caption: "«Первый абзац».\n\nВторой — абзац.", dirty: true,
  }],
};
describe("tab-local backing review journal", () => {
  it("recovers exact text, never across owner keys and never after expiry", () => {
    const data = new Map<string, string>();
    const storage = { getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, raw: string) => data.set(key, raw),
      removeItem: (key: string) => data.delete(key) } as unknown as Storage;
    expect(writeNativeReviewJournal("owner-a", value, storage)).toBe(true);
    expect(readNativeReviewJournal("owner-a", savedAt + 1000, storage)).toEqual(value);
    expect(readNativeReviewJournal("owner-b", savedAt + 1000, storage)).toBeNull();
    expect(readNativeReviewJournal("owner-a", savedAt + 86_400_001, storage)).toBeNull();
    expect(writeNativeReviewJournal("owner-a", null, storage)).toBe(true);
    expect(readNativeReviewJournal("owner-a", savedAt + 1000, storage)).toBeNull();
  });


  it("sets an exact conflicted copy aside without storing it under a different owner or evicting copies", () => {
    const data = new Map<string, string>();
    const storage = { getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, raw: string) => data.set(key, raw),
      removeItem: (key: string) => data.delete(key) } as unknown as Storage;
    expect(writeNativeReviewJournal("owner-a", value, storage)).toBe(true);
    const parked = parkNativeReview("owner-a", value, storage);
    expect(parked?.[0]?.entries[0]).toEqual(value.entries[0]);
    expect(readNativeReviewJournal("owner-a", undefined, storage)).toBeNull();
    expect(readParkedNativeReviews("owner-b", undefined, storage)).toEqual([]);
    expect(readParkedNativeReviews("owner-a", undefined, storage)[0]?.entries[0]?.caption).toBe(value.entries[0]?.caption);
  });

  it("handles unavailable or malformed storage without claiming persisted edits", () => {
    const malformed = { getItem: () => '{"version":1}', setItem: () => { throw new Error("storage blocked"); } } as unknown as Storage;
    expect(readNativeReviewJournal("owner-a", savedAt + 1000, malformed)).toBeNull();
    expect(writeNativeReviewJournal("owner-a", value, malformed)).toBe(false);
    expect(writeNativeReviewJournal("../owner-a", value, malformed)).toBe(false);
  });
});
