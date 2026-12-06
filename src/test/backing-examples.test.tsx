import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { BACKING_EXAMPLES, BackingExamples } from "@/components/cabinet/BackingExamples";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("BackingExamples", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(new Blob(), { status: 200 }))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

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
      // В jsdom нет IntersectionObserver: карточки считаются «рядом» и грузятся сразу.
      expect(v.getAttribute("preload")).toBe("auto");
      expect(v.getAttribute("src")).toBe(`/examples/podlozhka/ex${i + 1}.mp4`);
      expect(v.getAttribute("poster")).toBeNull();
    });
    const posters = document.querySelectorAll("figure img");
    expect(posters).toHaveLength(5);
    posters.forEach((img, i) => {
      expect(img.getAttribute("src")).toBe(`/examples/podlozhka/ex${i + 1}.jpg`);
    });
    for (const caption of ru.upload.examples) expect(screen.getByText(caption)).toBeInTheDocument();
  });

  it("keeps a fixed 9:16 box and all five videos mounted", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <BackingExamples />
      </LangProvider>,
    );
    const boxes = document.querySelectorAll("figure > div");
    expect(boxes).toHaveLength(5);
    boxes.forEach((box) => {
      expect(box.className).toContain("aspect-[9/16]");
      expect(box.querySelector("img")).not.toBeNull();
      expect(box.querySelector("video")).not.toBeNull();
    });
  });

  it("does not download any example video until its card is near the screen", () => {
    const observers: { cb: IntersectionObserverCallback; el: Element }[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private cb: IntersectionObserverCallback) {}
        observe(el: Element) {
          observers.push({ cb: this.cb, el });
        }
        disconnect() {}
        unobserve() {}
        takeRecords() {
          return [];
        }
      },
    );
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <BackingExamples />
      </LangProvider>,
    );
    expect(document.head.querySelectorAll('link[rel="preload"]')).toHaveLength(0);
    const videos = document.querySelectorAll("video");
    expect(videos).toHaveLength(5);
    videos.forEach((v) => {
      expect(v.hasAttribute("src")).toBe(false);
      expect(v.getAttribute("preload")).toBe("none");
    });
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    // Первая карточка подъехала к экрану: качается только она.
    const first = observers.find((o) => o.el === videos[0])!;
    act(() => {
      first.cb([{ isIntersecting: true, target: videos[0]! } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    expect(videos[0]!.getAttribute("src")).toBe("/examples/podlozhka/ex1.mp4");
    expect(videos[0]!.getAttribute("preload")).toBe("auto");
    expect(videos[1]!.hasAttribute("src")).toBe(false);
  });

  it("fades the video in once and does not reset currentTime afterwards", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <BackingExamples />
      </LangProvider>,
    );
    const video = document.querySelector("video")!;
    expect(video.classList.contains("opacity-0")).toBe(true);
    act(() => {
      video.dispatchEvent(new Event("loadeddata"));
    });
    expect(video.classList.contains("opacity-100")).toBe(true);
    expect(video.classList.contains("opacity-0")).toBe(false);
    video.currentTime = 1.25;
    act(() => {
      video.dispatchEvent(new Event("canplay"));
    });
    expect(video.classList.contains("opacity-100")).toBe(true);
    expect(video.currentTime).toBe(1.25);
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
