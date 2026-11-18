import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PublishTargetsDialog } from "@/components/cabinet/PublishTargetsDialog";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

const wrap = (node: React.ReactNode) => (
  <LangProvider initialLang="ru" initialSource="saved">
    {node}
  </LangProvider>
);

describe("«Опубликовать»: режим Reels", () => {
  it("starts from the profile default and sends the per-publish choice", () => {
    const onConfirm = vi.fn();
    render(
      wrap(
        <PublishTargetsDialog
          open
          onOpenChange={() => {}}
          connected={{ instagram: { username: "test.acc" }, tiktok: null }}
          mode="now"
          onConfirm={onConfirm}
          reelsDefault={{ mode: "trial", graduation: "SS_PERFORMANCE" }}
        />,
      ),
    );
    expect(screen.getByText("Как выложить в Instagram")).toBeTruthy();
    expect(screen.getByTestId("reels-mode-trial").getAttribute("aria-checked")).toBe("true");
    const auto = screen.getByRole("checkbox", {
      name: "Перенести в основную ленту автоматически, если зайдёт",
    });
    expect(auto.getAttribute("data-state")).toBe("checked");
    fireEvent.click(auto);
    expect(screen.getByText(/«Поделиться со всеми»/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать сейчас" }));
    expect(onConfirm).toHaveBeenCalledWith(["instagram"], undefined, {
      mode: "trial",
      graduation: "MANUAL",
    });

    fireEvent.click(screen.getByTestId("reels-mode-feed"));
    expect(screen.queryByRole("checkbox", { name: /автоматически/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать сейчас" }));
    expect(onConfirm).toHaveBeenLastCalledWith(["instagram"], undefined, {
      mode: "feed",
      graduation: "MANUAL",
    });
  });

  it("has no reels block without Instagram or without a default", () => {
    render(
      wrap(
        <PublishTargetsDialog
          open
          onOpenChange={() => {}}
          connected={{ instagram: null, tiktok: { username: "tt" } }}
          mode="now"
          onConfirm={() => {}}
          reelsDefault={{ mode: "trial", graduation: "SS_PERFORMANCE" }}
        />,
      ),
    );
    expect(screen.queryByTestId("publish-reels-mode")).toBeNull();
  });
});
