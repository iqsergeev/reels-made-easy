import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReachBuildProgress } from "@/components/cabinet/ReachBuildProgress";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(cleanup);

function renderBar(props: { inWork: number; processing?: number; waveTotal?: number | null }) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ReachBuildProgress {...props} />
    </LangProvider>,
  );
}

describe("ReachBuildProgress", () => {
  it("renders nothing when no reach reels are in work", () => {
    const { container } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ReachBuildProgress inWork={0} waveTotal={3} />
      </LangProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows «Обрабатывается» and the count at the top", () => {
    renderBar({ inWork: 2 });
    expect(screen.getByRole("status")).toHaveTextContent(ru.reach.processingBar);
    expect(screen.getByRole("status")).toHaveTextContent(ru.reach.building(2));
    expect(screen.queryByText(ru.reach.buildProgress(0, 2))).toBeNull();
  });

  it("shows a determinate count when some reels of the wave are done", () => {
    renderBar({ inWork: 1, waveTotal: 3, processing: 0 });
    expect(screen.getByText(ru.reach.buildProgress(2, 3))).toBeInTheDocument();
  });
});
