import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContentGenerationPanel } from "@/components/cabinet/ContentGenerationPanel";
import { ProductionEditor } from "@/components/cabinet/ProductionStart";
import { LangProvider } from "@/lib/i18n";

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: async () => ({ ok: true, items: [] }),
  createGeneration: async () => ({ ok: false }),
  setGeneratedHidden: async () => ({ ok: true }),
}));

afterEach(cleanup);

const wrap = (ui: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{ui}</LangProvider>);

describe("панель генерации по видам (1.439)", () => {
  it("редактор «Картинки»: стартовая модель - картинка, видео и аватары не показываются и не находятся поиском", () => {
    wrap(<ContentGenerationPanel groups={["image"]} onCreated={() => undefined} onOpenChat={() => undefined} galleryImages={[]} />);
    expect(screen.getByTestId("content-model").textContent).toContain("Nano Banana Pro");
    fireEvent.click(screen.getByTestId("content-model"));
    expect(screen.queryByRole("tab", { name: "Видео" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Аватар" })).toBeNull();
    const search = screen.getByPlaceholderText("Поиск моделей") as HTMLInputElement;
    fireEvent.change(search, { target: { value: "Seedance" } });
    expect(screen.queryByText("Seedance 2.0 Pro")).toBeNull();
  });

  it("редактор «Видео с нейросетями»: стартует с видео-модели, вкладок нет, поиск только по видео", () => {
    wrap(<ContentGenerationPanel groups={["video"]} onCreated={() => undefined} onOpenChat={() => undefined} galleryImages={[]} />);
    expect(screen.getByTestId("content-model").textContent).toContain("Seedance");
    fireEvent.click(screen.getByTestId("content-model"));
    expect(screen.queryByRole("tab", { name: "Картинка" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Аватар" })).toBeNull();
    const search = screen.getByPlaceholderText("Поиск моделей") as HTMLInputElement;
    fireEvent.change(search, { target: { value: "Nano Banana" } });
    expect(screen.queryByText("Nano Banana Pro")).toBeNull();
  });

  it("без ограничений аватаров в панели нет совсем: вкладки только «Картинка» и «Видео», поиск не находит аватары", () => {
    wrap(<ContentGenerationPanel onCreated={() => undefined} onOpenChat={() => undefined} galleryImages={[]} />);
    fireEvent.click(screen.getByTestId("content-model"));
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(expect.arrayContaining(["Картинка", "Видео"]));
    expect(tabs).not.toContain("Аватар");
    fireEvent.change(screen.getByPlaceholderText("Поиск моделей"), { target: { value: "Avatar" } });
    expect(screen.queryByText("Kling Avatar")).toBeNull();
    expect(screen.queryByText("HeyGen Avatar")).toBeNull();
  });

  it("редактор видео готов: все Seedance (включая Fast) и Google Omni Flash, без картинок и аватаров", () => {
    wrap(<ProductionEditor kind="neural" onBack={() => undefined} onCreated={() => undefined} onOpenChat={() => undefined} />);
    fireEvent.click(screen.getByTestId("content-model"));
    for (const n of ["Seedance 2.0 Mini", "Seedance 2.0 Fast", "Seedance 2.0 Pro", "Seedance 2.5", "Google Omni Flash"]) {
      expect(screen.getAllByText(n).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText("Nano Banana Pro")).toBeNull();
    expect(screen.queryByText("Kling Avatar")).toBeNull();
  });

  it("шапка редактора: «← Картинки», кнопка назад", () => {
    const back = vi.fn();
    wrap(<ProductionEditor kind="images" onBack={back} onCreated={() => undefined} onOpenChat={() => undefined} />);
    expect(screen.getByTestId("production-flow-header").textContent).toContain("Картинки");
    fireEvent.click(screen.getByTestId("production-flow-back"));
    expect(back).toHaveBeenCalled();
    // 1.442: «Картинки» - лента с карточкой генерации вместо нижней панели.
    expect(screen.getByTestId("image-studio")).toBeTruthy();
    expect(screen.queryByTestId("content-panel")).toBeNull();
  });
});
