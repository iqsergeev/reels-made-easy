import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/cabinet.functions", () => ({ publishOutputs: vi.fn() }));
vi.mock("@/components/cabinet/PaywallCard", () => ({ PaywallCard: () => null }));

import { BatchReady } from "@/components/cabinet/BatchReady";
import { PERIODS } from "@/lib/cabinet-content";
import { LangProvider } from "@/lib/i18n";

function renderReady(
  renderUpload = vi.fn((files: File[]) => <p>upload:{files.map((f) => f.name).join(",")}</p>),
  skipped = 0,
) {
  const onNewBatch = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <BatchReady
        plan="active"
        period={PERIODS[0]!}
        batchId="00000000-0000-0000-0000-000000000000"
        outputs={[]}
        totalOutputs={1}
        nicheLabel="Эксперт"
        onChanged={() => undefined}
        onNewBatch={onNewBatch}
        onOpenProfile={() => undefined}
        onOpenCalendar={() => undefined}
        renderUpload={renderUpload}
        skipped={skipped}
      />
    </LangProvider>,
  );
  return { renderUpload, onNewBatch };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("BatchReady", () => {
  it("keeps «Готовые ролики» only for screen readers, without the batch count", () => {
    renderReady();
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(/^Готовые ролики$/);
    expect(h1.className).toMatch(/sr-only/);
    expect(screen.queryByText(/Партия готова/)).toBeNull();
    expect(screen.queryByText(/готовы/)).toBeNull();
  });

  it("«Загрузить ещё подложки» uploads in place", () => {
    const { renderUpload, onNewBatch } = renderReady();
    expect(screen.queryByText("Собрать следующую партию")).toBeNull();
    const pick = screen.getByRole("button", { name: "Загрузить ещё подложки" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const click = vi.spyOn(input, "click");
    fireEvent.click(pick);
    expect(click).toHaveBeenCalled();
    expect(onNewBatch).not.toHaveBeenCalled();
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(renderUpload).toHaveBeenCalled();
    expect(screen.getByText("upload:clip.mp4")).toBeInTheDocument();
  });

  it("keeps the add-another-backing button shrinkable on a narrow screen", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <BatchReady
          plan="demo"
          period={PERIODS[0]!}
          batchId="00000000-0000-0000-0000-000000000000"
          outputs={[]}
          totalOutputs={1}
          nicheLabel="Эксперт"
          demoRemaining={1}
          onChanged={() => undefined}
          onNewBatch={() => undefined}
          onOpenProfile={() => undefined}
          onOpenCalendar={() => undefined}
        />
      </LangProvider>,
    );
    const button = screen.getByRole("button", { name: "Загрузить ещё подложки" });
    expect(button.className).toMatch(/whitespace-normal/);
    expect(button.className).toMatch(/min-w-0/);
    expect(button.className).toMatch(/max-w-full/);
    expect(button.className).toMatch(/w-full/);
    expect(button.className).toMatch(/h-auto/);
  });
});

describe("BatchReady: пропущенные битые видео", () => {
  it("shows no notice when nothing was skipped", () => {
    renderReady(undefined, 0);
    expect(screen.queryByText(/не удалось обработать/)).toBeNull();
  });
  it("tells the client one video was skipped because the file is damaged", () => {
    renderReady(undefined, 1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "1 видео не удалось обработать - файл повреждён. Загрузи его заново или выбери другое видео.",
    );
  });
  it("uses the plural for several skipped videos", () => {
    renderReady(undefined, 3);
    expect(screen.getByRole("alert")).toHaveTextContent("3 видео не удалось обработать - файлы повреждены.");
  });
});
