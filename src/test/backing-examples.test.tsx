import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BACKING_EXAMPLES, BackingExamples } from "@/components/cabinet/BackingExamples";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("BackingExamples", () => {
  it("shows five muted looping inline examples with posters and captions", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <BackingExamples />
      </LangProvider>,
    );
    expect(screen.getByRole("heading", { name: "Примеры подложек" })).toBeInTheDocument();
    expect(screen.getByText(ru.upload.examplesHint)).toBeInTheDocument();
    const videos = document.querySelectorAll("video");
    expect(videos).toHaveLength(5);
    videos.forEach((v, i) => {
      expect(v.muted).toBe(true);
      expect(v.loop).toBe(true);
      expect(v.hasAttribute("playsinline")).toBe(true);
      expect(v.getAttribute("preload")).toBe("none");
      expect(v.getAttribute("src")).toBe(`/examples/podlozhka/ex${i + 1}.mp4`);
      expect(v.getAttribute("poster")).toBe(`/examples/podlozhka/ex${i + 1}.jpg`);
    });
    for (const caption of ru.upload.examples) expect(screen.getByText(caption)).toBeInTheDocument();
  });

  it("has captions for every example in both languages and no long dash", () => {
    expect(ru.upload.examples).toHaveLength(BACKING_EXAMPLES.length);
    expect(en.upload.examples).toHaveLength(BACKING_EXAMPLES.length);
    const copy = [ru, en].flatMap((d) => [
      d.upload.examplesTitle,
      d.upload.examplesHint,
      ...d.upload.examples,
    ]);
    expect(copy.filter((s) => s.includes("—"))).toEqual([]);
  });

  it("ships small web files for every example", () => {
    for (const name of BACKING_EXAMPLES) {
      const mp4 = resolve(__dirname, `../../public/examples/podlozhka/${name}.mp4`);
      const jpg = resolve(__dirname, `../../public/examples/podlozhka/${name}.jpg`);
      expect(existsSync(mp4), mp4).toBe(true);
      expect(existsSync(jpg), jpg).toBe(true);
      expect(statSync(mp4).size).toBeLessThan(400 * 1024);
    }
  });
});
