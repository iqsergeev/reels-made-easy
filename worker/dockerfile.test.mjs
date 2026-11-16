import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL_FILE } from "./face-detect.mjs";

// Однажды воркер упал на старте: модуль импортировался, но не попал в COPY Dockerfile.
const dir = dirname(fileURLToPath(import.meta.url));
const dockerfile = readFileSync(join(dir, "Dockerfile"), "utf8");
const copied = new Set(
  dockerfile.split("\n").filter((line) => line.startsWith("COPY ")).flatMap((line) => line.slice(5).trim().split(/\s+/).slice(0, -1)),
);

describe("worker Dockerfile", () => {
  it("copies every local module imported by the copied code, and the face model", () => {
    const queue = ["index.mjs"];
    const seen = new Set();
    while (queue.length) {
      const file = queue.shift();
      if (seen.has(file)) continue;
      seen.add(file);
      expect(copied.has(file), `${file} is imported but missing from Dockerfile COPY`).toBe(true);
      const source = readFileSync(join(dir, file), "utf8");
      for (const match of source.matchAll(/from\s+"\.\/([^"]+)"/g)) queue.push(match[1]);
    }
    expect(seen.has("face-detect.mjs")).toBe(true);
    // Модель грузится по пути MODEL_FILE во время работы, а не через import.
    expect(dockerfile).toContain(`COPY ${MODEL_FILE} ./models/`);
    expect(existsSync(join(dir, MODEL_FILE))).toBe(true);
  });

  it("does not copy test files", () => {
    for (const file of copied) expect(file.endsWith(".test.mjs")).toBe(false);
    expect(readdirSync(dir).filter((f) => f.endsWith(".mjs") && !f.endsWith(".test.mjs") && !copied.has(f))).toEqual([]);
  });
});
