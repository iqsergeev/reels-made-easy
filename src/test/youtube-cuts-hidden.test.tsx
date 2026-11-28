import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StudioTypeTabs } from "@/components/cabinet/StudioTypeTabs";
import { BotsPanel } from "@/components/cabinet/OnboardingShell";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { CONTENT, visibleTourSlides, WORKSHOP_TOUR_CUTS_SUFFIX } from "@/lib/landing-content";
import { bootLoaderShellScript, visibleBootLoaderLines, BOOT_LOADER_LINES } from "@/lib/boot-loader";
import { homeOgDescription } from "@/lib/page-meta";
import { appGuideRu } from "@/lib/cabinet-help";
import { YOUTUBE_CUTS_ENABLED, visiblePaywallIncludes } from "@/lib/features";
import { DEFAULT_STUDIO_KIND, resolveStudioKind, visibleStudioKinds } from "@/lib/studio-kind";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("YouTube cuts stay hidden in the UI", () => {
  it("keeps the flag off and sends a cuts deep link to the default tab", () => {
    expect(YOUTUBE_CUTS_ENABLED).toBe(false);
    expect(visibleStudioKinds(false)).toEqual(["regular"]);
    expect(visibleStudioKinds(true)).toEqual(["regular", "reach", "expert"]);
    expect(resolveStudioKind("cuts", false)).toBe(DEFAULT_STUDIO_KIND);
    expect(resolveStudioKind("cuts", true)).toBe(DEFAULT_STUDIO_KIND);
  });

  it("does not render the cuts tab or a YouTube lead in the workshop", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <StudioTypeTabs value="regular" onChange={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("Нарезка видео")).toBeNull();
    expect(screen.queryByText(ru.studio.cutsLead)).toBeNull();
    expect(document.body.textContent).not.toMatch(/YouTube|нарезк/i);
    expect(screen.getByText(ru.studio.regularLead)).toBeInTheDocument();
  });

  it("does not offer cuts in the onboarding chat bots panel", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <BotsPanel open onClose={vi.fn()} nav={{ onNavigate: vi.fn() }} />
      </LangProvider>,
    );
    const panel = screen.getByRole("dialog", { name: ru.onboardingShell.menu });
    expect(screen.queryByText(ru.onboardingShell.cuts)).toBeNull();
    expect(screen.queryByText(ru.onboardingShell.cutsHint)).toBeNull();
    expect(panel.textContent).not.toMatch(/YouTube|нарезк/i);
  });

  it("drops cuts from the plan, the landing tour, meta, boot loader and help", () => {
    expect(visiblePaywallIncludes(ru.paywall.includes(3)).join(" ")).not.toMatch(/нарезк|YouTube/i);
    expect(visiblePaywallIncludes(en.paywall.includes(3)).join(" ")).not.toMatch(/YouTube cuts/i);
    expect(ru.paywall.includesNoteNoCuts).not.toMatch(/нарезк|YouTube/i);
    expect(en.paywall.includesNoteNoCuts).not.toMatch(/YouTube cuts/i);

    const ruSlides = visibleTourSlides(CONTENT.ru);
    const enSlides = visibleTourSlides(CONTENT.en);
    expect(ruSlides.map((s) => s.text).join("\n")).not.toMatch(/YouTube|нарез/i);
    expect(enSlides.map((s) => s.text).join("\n")).not.toMatch(/YouTube/i);
    expect(CONTENT.ru.tourSlides.some((s) => s.text.endsWith(WORKSHOP_TOUR_CUTS_SUFFIX.ru))).toBe(true);
    expect(visibleTourSlides(CONTENT.ru, true).some((s) => s.text.endsWith(WORKSHOP_TOUR_CUTS_SUFFIX.ru))).toBe(
      true,
    );

    expect(homeOgDescription("ru")).not.toMatch(/YouTube|нарезк/i);
    expect(homeOgDescription("en")).not.toMatch(/YouTube/i);

    expect(visibleBootLoaderLines("ru").join("\n")).not.toMatch(/YouTube/i);
    expect(visibleBootLoaderLines("en").join("\n")).not.toMatch(/YouTube/i);
    expect(BOOT_LOADER_LINES.ru.some((line) => /YouTube/i.test(line))).toBe(true);
    expect(bootLoaderShellScript("ru")).not.toMatch(/YouTube/i);
    expect(bootLoaderShellScript("en")).not.toMatch(/YouTube/i);

    expect(appGuideRu()).not.toMatch(/Нарезка|YouTube/i);
  });
});
