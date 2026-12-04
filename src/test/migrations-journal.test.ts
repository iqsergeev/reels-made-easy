import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Каждый файл миграции должен быть в журнале drizzle, иначе Lovable его не учтёт
// и следующая миграция разъедется с базой.
describe("drizzle migrations journal", () => {
  const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
    entries: { idx: number; when: number; tag: string }[];
  };
  it("lists every .sql file in order with growing timestamps", () => {
    const files = readdirSync("drizzle/migrations")
      .filter((f) => f.endsWith(".sql"))
      .map((f) => f.replace(/\.sql$/, ""))
      .sort();
    expect(journal.entries.map((e) => e.tag)).toEqual(files);
    journal.entries.forEach((e, i) => {
      expect(e.idx).toBe(i);
      // 0034 исторически записан с меньшим when, чем 0033 - уже применено, не трогаем.
      // Drizzle применяет только миграции новее последней записи в базе, поэтому
      // каждая новая должна быть позже всех прежних.
      if (e.idx > 34) {
        expect(e.when).toBeGreaterThan(Math.max(...journal.entries.slice(0, i).map((x) => x.when)));
      }
    });
  });
});
