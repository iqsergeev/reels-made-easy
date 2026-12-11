import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PodlozhkaPreview } from "@/components/cabinet/PodlozhkaPreview";

describe("превью «Подложки» без видео", () => {
  it("показывает подсказку, пока нет ни видео, ни хука", () => {
    render(<PodlozhkaPreview text="" mode="simple" emptyLabel="Выбери видео - здесь будет превью" />);
    expect(screen.getByTestId("podlozhka-preview-empty").textContent).toContain("Выбери видео");
  });

  it("прячет подсказку, когда показан хук, чтобы она не перекрывала текст", () => {
    render(
      <PodlozhkaPreview
        text="Никто не говорит правду про то, что я делаю каждый день"
        mode="simple"
        emptyLabel="Выбери видео - здесь будет превью"
      />,
    );
    expect(screen.getByTestId("podlozhka-preview-hook")).toBeTruthy();
    expect(screen.getByTestId("podlozhka-preview-empty").textContent).not.toContain("Выбери видео");
  });
});
