import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BuildProgressStrip } from "@/components/cabinet/BuildProgressStrip";
import { LangProvider } from "@/lib/i18n";
import type { CabinetBatch } from "@/lib/cabinet.functions";

afterEach(() => cleanup());

const b = (id: string): CabinetBatch => ({
  id,
  status: "processing",
  createdAt: "2026-12-05T10:00:00+03:00",
  sourceCount: 1,
  kind: "regular",
});

const view = (batches: CabinetBatch[], statuses: Record<string, string>, onRetry?: () => void) => (
  <LangProvider initialLang="ru" initialSource="saved">
    <BuildProgressStrip batches={batches} statuses={statuses} onOpenLibrary={vi.fn()} onRetry={onRetry} />
  </LangProvider>
);

describe("полоса сборки: сбой (1.172)", () => {
  it("упавшая сборка - не «Готово», а ошибка с «Повторить»", () => {
    const onRetry = vi.fn();
    const { rerender } = render(view([b("1")], { "1": "processing" }, onRetry));
    rerender(view([], { "1": "failed" }, onRetry));
    expect(screen.queryByTestId("build-strip-done")).toBeNull();
    const failed = screen.getByTestId("build-strip-failed");
    expect(failed.textContent).toContain("Сборка не получилась");
    expect(failed.textContent).not.toMatch(/[—–]|Готово/);
    fireEvent.click(screen.getByTestId("build-strip-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("build-strip-failed")).toBeNull();
  });

  it("успех и сбой считаются отдельно", () => {
    const { rerender } = render(view([b("1"), b("2")], {}, vi.fn()));
    rerender(view([], { "1": "ready", "2": "failed" }, vi.fn()));
    expect(screen.getByTestId("build-strip-done").textContent).toContain("Сборка готова");
    expect(screen.getByTestId("build-strip-failed").textContent).toContain("Сборка не получилась");
  });
});
