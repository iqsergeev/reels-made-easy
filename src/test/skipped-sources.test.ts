import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSkippedSources } from "@/lib/skipped-sources";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

describe("parseSkippedSources", () => {
  it("keeps positive integers", () => {
    expect(parseSkippedSources(1)).toBe(1);
    expect(parseSkippedSources("2")).toBe(2);
  });
  it("treats missing, negative or junk values as 0", () => {
    for (const v of [null, undefined, 0, -1, 1.5, "", "abc", {}]) expect(parseSkippedSources(v)).toBe(0);
  });
  it("caps at 500", () => {
    expect(parseSkippedSources(9999)).toBe(500);
  });
});

describe("skippedBroken copy", () => {
  it("uses only the short dash and no «партия»", () => {
    for (const n of [1, 2, 5, 21]) {
      for (const text of [ru.ready.skippedBroken(n), en.ready.skippedBroken(n)]) {
        expect(text).not.toMatch(/[—–]/);
        expect(text).not.toMatch(/парти/i);
        expect(text).toContain(" - ");
      }
    }
  });
  it("matches singular and plural in Russian", () => {
    expect(ru.ready.skippedBroken(1)).toMatch(/^1 видео не удалось обработать - файл повреждён\./);
    expect(ru.ready.skippedBroken(2)).toMatch(/^2 видео не удалось обработать - файлы повреждены\./);
    expect(ru.ready.skippedBroken(5)).toMatch(/^5 видео .* файлы повреждены/);
  });
});

describe("migration 0022", () => {
  it("adds a non-negative skipped_sources column idempotently and is in the journal", () => {
    const sql = readFileSync("drizzle/migrations/0022_batch_skipped_sources.sql", "utf8");
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS skipped_sources integer NOT NULL DEFAULT 0/);
    expect(sql).toMatch(/CHECK \(skipped_sources >= 0/);
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string; when: number }[];
    };
    const i = journal.entries.findIndex((e) => e.tag === "0022_batch_skipped_sources");
    expect(journal.entries[i]).toMatchObject({ idx: 22 });
    expect(journal.entries[i]!.when).toBeGreaterThan(journal.entries[i - 1]!.when);
  });
});
