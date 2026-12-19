import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Кабинет: плашки не держат тёмный #2E2E2E при светлой теме - фон берётся из --pill. */
const HARDCODED_PILL = /#2[Ee]2[Ee]2[Ee]/;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(tsx|ts|css)$/.test(name)) out.push(path);
  }
  return out;
}

describe("cabinet pill contrast", () => {
  it("does not hardcode #2E2E2E in cabinet components", () => {
    const files = walk(join(__dirname, "..", "components", "cabinet"));
    const hits = files.filter((f) => HARDCODED_PILL.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });

  it("planned and scheduled pills use --pill with theme text", () => {
    const plan = readFileSync(join(__dirname, "..", "components", "cabinet", "ToMediaplan.tsx"), "utf8");
    expect(plan).toContain("bg-[var(--pill)]");
    expect(plan).toContain("text-foreground");
    expect(plan).toContain("text-current");
    expect(plan).toContain('date === ch.day ? "bg-foreground text-background" : "bg-[var(--pill)] text-foreground hover:bg-muted"');

    const tabs = readFileSync(join(__dirname, "..", "components", "cabinet", "MyContentTabs.tsx"), "utf8");
    expect(tabs).toContain("bg-[var(--pill)] text-foreground");
    expect(tabs).toContain("bg-foreground px-4");
    expect(tabs).not.toMatch(/#2f80ff|#256ee0/i);

    const card = readFileSync(join(__dirname, "..", "components", "cabinet", "CalendarReelCard.tsx"), "utf8");
    expect(card).toContain('bg-[var(--pill)] px-2.5 py-1 text-[11px] font-medium leading-none text-foreground');
    expect(card).toContain('bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium leading-tight text-foreground');
    expect(card).toContain("bg-black/65 px-2 py-0.5 text-[10px] font-medium leading-none text-white");
  });
});
