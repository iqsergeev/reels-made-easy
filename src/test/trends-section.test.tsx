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

const SAMPLE_FEED = [
  {
    id: 28,
    account_id: 4,
    account_handle: "sportclip",
    platform: "instagram",
    url: "https://example.com/reel/28",
    caption: "Big game moment",
    thumbnail_url: "https://cdn.example.com/28.jpg",
    published_at: new Date().toISOString(),
    views: 120000,
    likes: 4000,
    niche: "real_estate",
    niche_label: "Недвижимость",
    niche_label_en: "Real estate",
    language: "ru",
    duration_sec: 22,
    duration_bucket: "medium",
    audience_tier: "mid",
    outlier_ratio: 4.2,
    velocity_per_hour: 900,
    engagement_rate: 3.1,
  },
];

const NICHES = [
  { id: "real_estate", label: "Недвижимость", label_en: "Real estate", count: 1 },
  { id: "humor_lifestyle", label: "Юмор и лайфстайл", label_en: "Humor and lifestyle", count: 2 },
];

function mockApi(feedCalls: string[]) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/trends/templates")) {
      return new Response(JSON.stringify({ ok: true, templates: SAMPLE_TEMPLATES }), { status: 200 });
    }
    if (url.includes("/api/trends/accounts")) {
      return new Response(JSON.stringify({ ok: true, accounts: [] }), { status: 200 });
    }
    if (url.includes("/api/trends/feed")) {
      feedCalls.push(url);
      const global = url.includes("scope=global");
      return new Response(
        JSON.stringify({ ok: true, items: global ? SAMPLE_FEED : [], niches: global ? NICHES : [] }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });
}

describe("TrendsSection", () => {
  it("opens the global trend feed first with vertical reel cards and niche pills", async () => {
    const feedCalls: string[] = [];
    mockApi(feedCalls);
    const onOpenInOki = vi.fn();

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendsSection onOpenInOki={onOpenInOki} />
      </LangProvider>,
    );

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Лента трендов", "Отслеживаемые аккаунты", "Повтори тренд"]);
    expect(screen.getByTestId("trends-tab-feed").getAttribute("aria-selected")).toBe("true");

    await waitFor(() => {
      expect(screen.getAllByTestId("trend-feed-card").length).toBe(1);
    });
    expect(feedCalls[0]).toContain("scope=global");

    const card = screen.getByTestId("trend-feed-card");
    expect(card.querySelector(".aspect-\\[9\\/16\\]")).toBeTruthy();
    const img = card.querySelector("img");
    expect(img?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(card.textContent).toContain("Взлёт");
    expect(card.textContent).not.toContain("Outlier");
    expect(card.textContent).toContain("4.2x");

    const nicheBar = screen.getByTestId("trends-niche-filter-global");
    expect(nicheBar.textContent).toContain("Ниша");
    expect(nicheBar.textContent).toContain("Все ниши");
    expect(nicheBar.textContent).toContain("Сетевой бизнес (МЛМ)");
    expect(nicheBar.textContent).not.toContain("Быстрый выбор");
    expect(nicheBar.textContent).not.toMatch(/MLM/);
    expect(nicheBar.querySelectorAll("button").length).toBe(0);
    const nicheSelect = screen.getByTestId("trends-niche-select") as HTMLSelectElement;
    expect(nicheSelect.value).toBe("all");
    const optionTexts = Array.from(nicheSelect.options).map((o) => o.textContent ?? "");
    expect(optionTexts[1]).toContain("Недвижимость");
    expect(optionTexts[2]).toContain("Сетевой бизнес (МЛМ)");
    fireEvent.change(nicheSelect, { target: { value: "real_estate" } });
    await waitFor(() => {
      expect(feedCalls.some((u) => u.includes("niche=real_estate") && u.includes("scope=global"))).toBe(true);
    });

    fireEvent.click(screen.getByTestId("trend-feed-oki-btn"));
    expect(onOpenInOki).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("trends-more-filters-global"));
    expect(screen.getByTestId("trends-more-panel-global").textContent).toContain("Мин. взлёт");
    expect(screen.getByTestId("trends-filters-global").textContent).toContain("Русский");
    const filtersText = screen.getByTestId("trends-filters-global").textContent ?? "";
    for (const label of ["Площадка", "Ниша", "Язык", "Период", "Сортировка", "90 дней", "По взлёту", "По вовлечённости", "Новые"]) {
      expect(filtersText).toContain(label);
    }
    expect(filtersText).not.toMatch(/Outlier|Виральность|Платформа|\bER\b|\bAll\b/);
    expect(screen.getByTestId("trends-section").innerHTML).not.toContain("overflow-x-auto");
    expect(screen.getByTestId("trends-feed-hint").textContent).toContain("Выбери нишу, площадку и язык");

    // Активные фильтры: чип с крестиком и «Сбросить все».
    const active = screen.getByTestId("trends-active-filters");
    expect(active.textContent).toContain("Найдено роликов: 1");
    expect(screen.getByTestId("trends-active-chip-niche").textContent).toContain("Недвижимость");
    fireEvent.click(screen.getByTestId("trends-active-chip-niche"));
    await waitFor(() => {
      expect((screen.getByTestId("trends-niche-select") as HTMLSelectElement).value).toBe("all");
    });
    fireEvent.click(screen.getByRole("button", { name: "TikTok" }));
    fireEvent.change(screen.getByTestId("trends-sort-select"), { target: { value: "engagement" } });
    fireEvent.click(screen.getByRole("button", { name: "90 дней" }));
    await waitFor(() => {
      expect(feedCalls.some((u) => u.includes("sort=engagement") && u.includes("period=90d") && u.includes("platform=tiktok"))).toBe(true);
    });
    expect(screen.getByTestId("trends-active-chip-platform").textContent).toContain("TikTok");
    expect(screen.getByTestId("trends-active-chip-sort").textContent).toContain("По вовлечённости");
    fireEvent.click(screen.getByTestId("trends-reset-all"));
    await waitFor(() => {
      expect(screen.queryByTestId("trends-reset-all")).toBeNull();
    });

    fireEvent.click(screen.getByTestId("trend-feed-card-open"));
    const details = screen.getByTestId("trend-details");
    expect(details.textContent).toContain("Вовлечённость");
    expect(details.textContent).toContain("Разбор ролика");
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));

    const html = screen.getByTestId("trends-section").innerHTML;
    expect(html).not.toMatch(/#2[Ee]2[Ee]2[Ee]|violet|purple|emerald|yellow|[\u2013\u2014]/);
  });

  it("shows tracked accounts tab with its own tracked feed and clean empty state", async () => {
    const feedCalls: string[] = [];
    mockApi(feedCalls);

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendsSection onOpenInOki={() => undefined} />
      </LangProvider>,
    );

    fireEvent.click(screen.getByTestId("trends-tab-accounts"));

    await waitFor(() => {
      expect(screen.getByTestId("trends-feed-empty")).toBeTruthy();
    });
    expect(feedCalls.some((u) => u.includes("scope=tracked"))).toBe(true);
    expect(screen.getByTestId("trends-feed-empty").textContent).toContain("Пока нет отслеживаемых аккаунтов");
    const accounts = screen.getByTestId("trends-accounts-tab");
    expect(accounts.querySelector("select")).toBeNull();
    expect(accounts.querySelector('[data-testid^="trends-niche-filter"]')).toBeNull();
    expect(accounts.querySelector('[data-testid^="trends-filters"]')).toBeNull();
    expect(accounts.textContent).not.toContain("Ниша");
  });

  it("renders Repeat a trend templates on the third tab and sends prompt to OKI on click", async () => {
    const feedCalls: string[] = [];
    mockApi(feedCalls);
    const onOpenInOki = vi.fn();

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendsSection onOpenInOki={onOpenInOki} />
      </LangProvider>,
    );

    fireEvent.click(screen.getByTestId("trends-tab-repeat"));
    await waitFor(() => {
      expect(screen.getAllByTestId("trend-template-card").length).toBe(1);
    });
    fireEvent.click(screen.getByTestId("trend-repeat-btn"));
    expect(onOpenInOki).toHaveBeenCalledWith(SAMPLE_TEMPLATES[0]!.prompt_template);
  });

  it("offers a wider period when nothing matches and shows the frame breakdown", async () => {
    const feedCalls: string[] = [];
    const reel = { ...SAMPLE_FEED[0]!, url: "https://www.instagram.com/reel/ABCDE123/" };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/api/trends/templates")) return new Response(JSON.stringify({ ok: true, templates: [] }));
      if (url.includes("/api/trends/feed") && init?.method === "POST") {
        return new Response(JSON.stringify({
          ok: true,
          cached: false,
          credits: 1,
          breakdown: {
            hookVisual: "Крупный план квартиры",
            hookSpeech: "",
            hookWhy: "Сразу виден результат",
            pacing: "Быстрый монтаж",
            structure: "До и после",
            scenes: [{ startSec: 0, endSec: 3, frame: "Гостиная", onScreenText: "Смотри" }],
            durationSec: 12,
            cuts: 3,
            avgShotSec: 3,
            framesAnalyzed: 10,
            transcript: "",
            wordsPerMinute: null,
          },
        }));
      }
      if (url.includes("/api/trends/feed")) {
        feedCalls.push(url);
        const empty = url.includes("language=ru") && url.includes("period=7d");
        return new Response(JSON.stringify({ ok: true, items: empty ? [] : [reel], niches: NICHES }));
      }
      return new Response(JSON.stringify({ ok: true, accounts: [] }));
    });
    const onOpenInOki = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendsSection onOpenInOki={onOpenInOki} />
      </LangProvider>,
    );
    await screen.findByTestId("trend-feed-card");
    fireEvent.click(screen.getByRole("button", { name: "Русский" }));
    const empty = await screen.findByTestId("trends-feed-empty");
    expect(empty.textContent).toContain("За последние 7 дней");
    fireEvent.click(screen.getByTestId("trends-empty-wider"));
    await waitFor(() => expect(feedCalls.some((u) => u.includes("period=30d"))).toBe(true));
    fireEvent.click(await screen.findByTestId("trend-feed-card-open"));
    fireEvent.click(screen.getByTestId("trend-breakdown-start"));
    await screen.findByText("Крупный план квартиры");
    const panel = screen.getByTestId("trend-breakdown").textContent ?? "";
    expect(panel).toContain("Быстрый монтаж");
    expect(panel).toContain("Гостиная");
    expect(panel).toContain("Нет данных");
    fireEvent.click(screen.getByTestId("trend-details-oki-btn"));
    expect(onOpenInOki.mock.calls[0]![0]).toContain("Крупный план квартиры");
  });
});
