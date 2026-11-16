import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

/** В кабинете только короткое тире "-": длинное "—" и среднее "–" не используем. */
const LONG = /[—–]/;

function strings(dict: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (typeof v === "function") {
      for (const args of [[3, "x", "y"], ["x", "y", 3], [1], [0]]) {
        try {
          walk((v as (...a: unknown[]) => unknown)(...args));
        } catch {
          // функция ждёт другие аргументы: исходник проверит второй тест
        }
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(dict);
  return out;
}

/** Исходник без комментариев: в комментариях тире можно. */
function codeWithoutComments(file: string) {
  return readFileSync(join(__dirname, "..", file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

describe("cabinet copy uses only the short dash", () => {
  it("ru and en dictionaries have no long or en dash", () => {
    for (const d of [ru, en]) {
      expect(strings(d).filter((s) => LONG.test(s))).toEqual([]);
    }
  });

  it("dictionary sources, including templates, have no long or en dash", () => {
    for (const f of ["lib/cabinet-i18n/ru.ts", "lib/cabinet-i18n/en.ts"]) {
      const bad = codeWithoutComments(f)
        .split("\n")
        .filter((line) => LONG.test(line));
      expect(bad).toEqual([]);
    }
  });
});
