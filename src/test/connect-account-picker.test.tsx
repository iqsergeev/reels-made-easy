import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectAccountPicker } from "@/components/cabinet/ConnectAccountPicker";
import { LangProvider } from "@/lib/i18n";

function renderPicker(
  props: Partial<ComponentProps<typeof ConnectAccountPicker>> = {},
) {
  const onSelect = props.onSelect ?? vi.fn();
  const onCancel = props.onCancel ?? vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ConnectAccountPicker
        platform="facebook"
        pages={[
          { id: "111", name: "Кофейня", username: "cafe" },
          { id: "222", name: "Филиал", username: "" },
        ]}
        onSelect={onSelect}
        onCancel={onCancel}
        {...props}
      />
    </LangProvider>,
  );
  return { onSelect, onCancel };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("ConnectAccountPicker", () => {
  it("lists Facebook pages and sends the chosen id", () => {
    const { onSelect } = renderPicker();
    expect(screen.getByRole("heading", { name: "Выбери страницу Facebook" })).toBeInTheDocument();
    expect(screen.getByText("Кофейня · cafe")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Подключить" })[1]!);
    expect(onSelect).toHaveBeenCalledWith("222");
  });

  it("shows an Instagram handle and allows cancel", () => {
    const { onCancel } = renderPicker({
      platform: "instagram",
      pages: [{ id: "333", name: "Кофейня", username: "", instagramUsername: "coffee.spb" }],
    });
    expect(screen.getByRole("heading", { name: "Выбери аккаунт Instagram" })).toBeInTheDocument();
    expect(screen.getByText("Кофейня · @coffee.spb")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows an empty state and a loading state", () => {
    renderPicker({ pages: [], loading: false });
    expect(screen.getByText(/Не нашли подходящую страницу/)).toBeInTheDocument();
    cleanup();
    renderPicker({ pages: [], loading: true });
    expect(screen.getByText("Загружаем список…")).toBeInTheDocument();
  });
});
