import { describe, expect, it } from "vitest";
import { useRef } from "react";
import { act, render, screen } from "@testing-library/react";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { useStickyCtaPresent } from "@/lib/use-sticky-cta";

describe("тексты после E2E-теста", () => {
  it("в строке сборки считает ролики (по одному на хук), а не подложки", () => {
    expect(ru.queue.batchFrom("01:05", 1)).toBe("Сборка от 01:05 · 1 ролик");
    expect(ru.queue.batchFrom("01:05", 3)).toBe("Сборка от 01:05 · 3 ролика");
    expect(ru.queue.batchFrom("01:05", 5)).toBe("Сборка от 01:05 · 5 роликов");
    expect(ru.queue.batchFrom("01:05", 21)).toBe("Сборка от 01:05 · 21 ролик");
    expect(en.queue.batchFrom("01:05", 3)).toBe("Build from 01:05 · 3 reels");
  });

  it("после сборки охватных ведёт в «Календарь», без убранного раздела «Готовые ролики»", () => {
    for (const n of [1, 2, 5]) {
      expect(ru.reach.queued(n)).not.toMatch(/Готов(ых|ые) ролик(ах|и)»/);
      expect(ru.reach.queued(n)).toContain("«Медиаплане»");
      expect(en.reach.queued(n)).not.toContain("Ready reels");
    }
  });
});

function Probe({ withCta }: { withCta: boolean }) {
  const ref = useRef<HTMLElement | null>(null);
  const present = useStickyCtaPresent(ref);
  return (
    <main ref={ref}>
      <p>{present ? "cta" : "no-cta"}</p>
      {withCta && <div data-sticky-cta="">Собрать</div>}
    </main>
  );
}

describe("липкая кнопка и плашка подписки", () => {
  it("знает, когда на экране своя липкая кнопка", async () => {
    const view = render(<Probe withCta={false} />);
    expect(screen.getByText("no-cta")).toBeInTheDocument();
    await act(async () => view.rerender(<Probe withCta />));
    expect(await screen.findByText("cta")).toBeInTheDocument();
    await act(async () => view.rerender(<Probe withCta={false} />));
    expect(await screen.findByText("no-cta")).toBeInTheDocument();
  });
});
