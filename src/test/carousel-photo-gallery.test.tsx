import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CarouselPhotoGallery } from "@/components/cabinet/CarouselPhotoGallery";
import { CAROUSEL_PRESETS, normalizeCarouselPresetId } from "@/lib/carousel";

describe("CarouselPhotoGallery", () => {
  it("renders all 8 carousel templates and fires selection callbacks", () => {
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

    fireEvent.click(screen.getByTestId("carousel-photo-pick-dark-cinema"));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: "dark-cinema" }));

    fireEvent.click(screen.getByTestId("carousel-photo-start-btn"));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: "editorial" }));
  });

  it("maps legacy preset IDs cleanly to the 8 carousel templates", () => {
    expect(normalizeCarouselPresetId("noir")).toBe("dark-cinema");
    expect(normalizeCarouselPresetId("dark-glass")).toBe("dark-cinema");
    expect(normalizeCarouselPresetId("minimal-light")).toBe("iphone-notes");
    expect(normalizeCarouselPresetId("clean-frame")).toBe("iphone-notes");
    expect(normalizeCarouselPresetId("photo-story")).toBe("editorial");
    expect(normalizeCarouselPresetId("magazine")).toBe("editorial");
    expect(normalizeCarouselPresetId("swiss")).toBe("swiss-poster");
    expect(normalizeCarouselPresetId("split-story")).toBe("bento");
    expect(normalizeCarouselPresetId("polaroid")).toBe("scrapbook");
    expect(normalizeCarouselPresetId("editorial")).toBe("editorial");
    expect(normalizeCarouselPresetId("unknown")).toBeUndefined();
  });
});
