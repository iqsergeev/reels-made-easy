import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CarouselPhotoGallery } from "@/components/cabinet/CarouselPhotoGallery";
import { CAROUSEL_PRESETS, normalizeCarouselPresetId } from "@/lib/carousel";

describe("CarouselPhotoGallery", () => {
  it("renders all 6 minimalist photo styles and fires selection callbacks", () => {
    const onSelect = vi.fn();
    const onStart = vi.fn();

    render(
      <CarouselPhotoGallery
        selectedPreset="editorial"
        onSelectPreset={onSelect}
        onStartWithPreset={onStart}
      />,
    );

    expect(screen.getByTestId("carousel-photo-gallery")).toBeTruthy();
    for (const preset of CAROUSEL_PRESETS) {
      expect(screen.getByTestId("carousel-photo-card-" + preset.id)).toBeTruthy();
    }

    fireEvent.click(screen.getByTestId("carousel-photo-pick-dark-glass"));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: "dark-glass" }));

    fireEvent.click(screen.getByTestId("carousel-photo-start-btn"));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: "editorial" }));
  });

  it("maps legacy preset IDs cleanly to the 6 photo styles", () => {
    expect(normalizeCarouselPresetId("noir")).toBe("dark-glass");
    expect(normalizeCarouselPresetId("minimal-light")).toBe("clean-frame");
    expect(normalizeCarouselPresetId("photo-story")).toBe("magazine");
    expect(normalizeCarouselPresetId("swiss")).toBe("split-story");
    expect(normalizeCarouselPresetId("editorial")).toBe("editorial");
    expect(normalizeCarouselPresetId("unknown")).toBeUndefined();
  });
});
