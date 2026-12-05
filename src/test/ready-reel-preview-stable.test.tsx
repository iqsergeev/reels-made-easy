import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { ReadyReelPreview } from "@/components/cabinet/ReadyReelPreview";

afterEach(cleanup);

const video = (c: HTMLElement) => c.querySelector("video") as HTMLVideoElement;
const posterImg = (c: HTMLElement) => c.querySelector("img[data-reel-poster]") as HTMLImageElement | null;

describe("reel preview does not redraw when the list is refreshed", () => {
  it("keeps the same video and poster nodes when only the signed link changes", () => {
    const view = render(
      <ReadyReelPreview src="https://s/reel.mp4?token=a" poster="https://s/reel.jpg?token=a" controls={false} />,
    );
    const v0 = video(view.container);
    const p0 = posterImg(view.container);
    expect(p0?.getAttribute("src")).toBe("https://s/reel.jpg?token=a");
    view.rerender(
      <ReadyReelPreview src="https://s/reel.mp4?token=b" poster="https://s/reel.jpg?token=b" controls={false} />,
    );
    expect(video(view.container)).toBe(v0);
    expect(posterImg(view.container)).toBe(p0);
    expect(posterImg(view.container)?.getAttribute("src")).toBe("https://s/reel.jpg?token=a");
    expect(video(view.container).getAttribute("src")).toBe("https://s/reel.mp4?token=a");
  });

  it("does not drop the ready state when the poster link is re-signed", () => {
    const view = render(
      <ReadyReelPreview src="https://s/reel.mp4?token=a" poster="https://s/reel.jpg?token=a" controls={false} />,
    );
    fireEvent.loadedData(video(view.container));
    expect(video(view.container).getAttribute("data-loaded")).toBe("1");
    view.rerender(
      <ReadyReelPreview src="https://s/reel.mp4?token=b" poster="https://s/reel.jpg?token=b" controls={false} />,
    );
    expect(video(view.container).getAttribute("data-loaded")).toBe("1");
  });

  it("switches to the new file when the path changes", () => {
    const view = render(<ReadyReelPreview src="https://s/one.mp4?token=a" poster="https://s/one.jpg?token=a" controls={false} />);
    view.rerender(<ReadyReelPreview src="https://s/two.mp4?token=a" poster="https://s/two.jpg?token=a" controls={false} />);
    expect(video(view.container).getAttribute("src")).toBe("https://s/two.mp4?token=a");
    expect(posterImg(view.container)?.getAttribute("src")).toBe("https://s/two.jpg?token=a");
  });

  it("picks up a fresh poster link after the old one failed to load", () => {
    const view = render(<ReadyReelPreview src="https://s/reel.mp4?token=a" poster="https://s/reel.jpg?token=a" controls={false} />);
    fireEvent.error(posterImg(view.container)!);
    view.rerender(<ReadyReelPreview src="https://s/reel.mp4?token=b" poster="https://s/reel.jpg?token=b" controls={false} />);
    expect(posterImg(view.container)?.getAttribute("src")).toBe("https://s/reel.jpg?token=b");
  });

  it("cards key the preview by file path, not by the signed link", () => {
    for (const f of ["CalendarReelCard", "ReachStudio", "WorkshopReelsList"]) {
      const src = readFileSync(`src/components/cabinet/${f}.tsx`, "utf8");
      expect(src, f).not.toMatch(/key=\{item\.url\}/);
      expect(src, f).toContain("key={mediaPathKey(item.url)}");
    }
  });
});
