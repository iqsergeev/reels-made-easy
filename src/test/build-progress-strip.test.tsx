import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BuildProgressStrip } from "@/components/cabinet/BuildProgressStrip";
import { LangProvider } from "@/lib/i18n";
import type { CabinetBatch } from "@/lib/cabinet.functions";

afterEach(() => cleanup());

const b = (id: string, status = "processing"): CabinetBatch => ({
  id,
  status,
  createdAt: "2026-11-30T10:00:00+03:00",
  sourceCount: 1,
  kind: "regular",
});

function view(batches: CabinetBatch[], onOpenLibrary = vi.fn()) {
  return (
    <LangProvider initialLang="ru" initialSource="saved">
      <BuildProgressStrip batches={batches} onOpenLibrary={onOpenLibrary} />
    </LangProvider>
  );
}

describe("BuildProgressStrip", () => {
  it("nothing to show without builds", () => {
    render(view([]));
    expect(screen.queryByTestId("build-strip")).toBeNull();
  });

  it("one row per build, the rest as «и ещё N»", () => {
    render(view([b("1"), b("2", "queued"), b("3"), b("4"), b("5")]));
    expect(screen.getAllByTestId("build-strip-row")).toHaveLength(3);
    expect(screen.getByTestId("build-strip").textContent).toMatch(/сборки: 2/);
  });

  it("a finished build shows the library link", () => {
    const onOpenLibrary = vi.fn();
    const { rerender } = render(view([b("1")], onOpenLibrary));
    rerender(view([], onOpenLibrary));
    fireEvent.click(screen.getByTestId("build-strip-library"));
    expect(onOpenLibrary).toHaveBeenCalled();
  });
});
