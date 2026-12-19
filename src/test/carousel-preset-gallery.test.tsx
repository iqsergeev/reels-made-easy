import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CAROUSEL_PRESETS } from "@/lib/carousel";
import { CarouselPresetGallery } from "@/components/cabinet/CarouselPresetGallery";

afterEach(() => {
  cleanup();
});

describe("CarouselPresetGallery", () => {
  it("renders all 8 presets, opens preview modal, and triggers select/start callbacks", () => {
    const onSelect = vi.fn();
    const onStart = vi.fn();

    render(
      <CarouselPresetGallery
        selectedPreset="editorial"
        onSelectPreset={onSelect}
        onStartWithPreset={onStart}
      />,
    );

    for (const p of CAROUSEL_PRESETS) {
      expect(screen.getByTestId("carousel-preset-card-" + p.id)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByTestId("carousel-preset-select-swiss"));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "swiss" }));

    fireEvent.click(screen.getByTestId("carousel-preset-open-noir"));
    expect(screen.getByTestId("carousel-preset-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("carousel-preset-modal-use"));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: "noir" }));
  });
});
