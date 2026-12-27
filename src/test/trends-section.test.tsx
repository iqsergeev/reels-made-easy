import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TrendsSection } from "@/components/cabinet/TrendsSection";
import { LangProvider } from "@/lib/i18n";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "test.jwt.token" } } }),
    },
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_TEMPLATES = [
  {
    id: 1,
    slug: "myth-buster-2s",
    title: "Разрушение мифа за 2 секунды",
    title_en: "2-second myth buster",
    platform: "instagram",
    category: "Охват",
    category_en: "Reach",
    duration_label: "20-30 сек",
    hook_pattern: "Хватит делать [привычное действие] - вот почему это убивает твой результат",
    hook_pattern_en: "Stop doing [common habit] - here is why it kills your results",
    structure: {
      ru: [{ time: "0-2 сек", label: "Хук", detail: "Ломаешь популярный миф" }],
      en: [{ time: "0-2s", label: "Hook", detail: "Break a common myth" }],
    },
    prompt_template: "Повтори формат «Разрушение мифа за 2 секунды» для моей ниши.",
    prompt_template_en: "Adapt the 2-second myth buster format for my niche.",
  },
];

describe("TrendsSection", () => {
  it("renders Repeat a trend templates and sends prompt to OKI on click", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, templates: SAMPLE_TEMPLATES }), { status: 200 }),
    );
    const onOpenInOki = vi.fn();

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendsSection onOpenInOki={onOpenInOki} />
      </LangProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByTestId("trend-template-card").length).toBe(1);
    });
    expect(screen.getByText("Разрушение мифа за 2 секунды")).toBeTruthy();

    fireEvent.click(screen.getByTestId("trend-repeat-btn"));
    expect(onOpenInOki).toHaveBeenCalledWith(SAMPLE_TEMPLATES[0]!.prompt_template);

    const html = screen.getByTestId("trends-section").innerHTML;
    expect(html).not.toMatch(/#2[Ee]2[Ee]2[Ee]|violet|purple|emerald|yellow|[–—]/);
  });

  it("switches to Tracked accounts tab and shows clean empty state", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/trends/templates")) {
        return new Response(JSON.stringify({ ok: true, templates: SAMPLE_TEMPLATES }), { status: 200 });
      }
      if (url.includes("/api/trends/accounts")) {
        return new Response(JSON.stringify({ ok: true, accounts: [] }), { status: 200 });
      }
      if (url.includes("/api/trends/feed")) {
        return new Response(JSON.stringify({ ok: true, items: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendsSection onOpenInOki={() => undefined} />
      </LangProvider>,
    );

    fireEvent.click(screen.getByTestId("trends-tab-accounts"));

    await waitFor(() => {
      expect(screen.getByTestId("trends-feed-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("trends-feed-empty").textContent).toContain("Пока нет отслеживаемых аккаунтов");
  });
});
