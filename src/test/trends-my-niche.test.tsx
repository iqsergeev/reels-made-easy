import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TrendsSection } from "@/components/cabinet/TrendsSection";
import { LangProvider } from "@/lib/i18n";
import { clientNicheToTrendNiche, widerTrendPeriod } from "@/lib/trends-client-niche";

const profile = vi.hoisted(() => ({ row: null as Record<string, unknown> | null }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi
        .fn()
        .mockResolvedValue({ data: { session: { access_token: "test.jwt.token" } } }),
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: profile.row }),
        }),
      }),
    }),
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  profile.row = null;
});

function item(id: number, niche: string, daysAgo: number) {
  return {
    id,
    account_id: id,
    account_handle: "author" + id,
    platform: "instagram",
    url: "https://example.com/reel/" + id,
    caption: "Ролик " + id,
    thumbnail_url: null,
    published_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    views: 50000,
    likes: 2000,
    niche,
    niche_label: niche,
    niche_label_en: niche,
    language: "ru",
    duration_sec: 20,
    duration_bucket: "medium",
    audience_tier: "mid",
    outlier_ratio: 3,
    velocity_per_hour: 100,
    engagement_rate: 3,
  };
}

function mockFeed(calls: string[], byPeriod: Record<string, ReturnType<typeof item>[]>) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/trends/templates"))
      return new Response(JSON.stringify({ ok: true, templates: [] }));
    if (url.includes("/api/trends/accounts"))
      return new Response(JSON.stringify({ ok: true, accounts: [] }));
    if (url.includes("/api/trends/feed")) {
      calls.push(url);
      const period = new URL(url, "http://x").searchParams.get("period") ?? "7d";
      const niche = new URL(url, "http://x").searchParams.get("niche");
      const items = (byPeriod[period] ?? []).filter((it) => !niche || it.niche === niche);
      return new Response(JSON.stringify({ ok: true, items, niches: [] }));
    }
    return new Response(JSON.stringify({ ok: true }));
  });
}

const renderTrends = () =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <TrendsSection onOpenInOki={() => undefined} />
    </LangProvider>,
  );

describe("ниша клиента в ленте «В тренде»", () => {
  it("сопоставляет нишу и описание клиента с нишей ленты", () => {
    expect(clientNicheToTrendNiche({ niche: "realty" })).toBe("real_estate");
    expect(clientNicheToTrendNiche({ niche: "mlm" })).toBe("mlm_network");
    expect(clientNicheToTrendNiche({ niche: "blog" })).toBe("personal_lifestyle");
    expect(clientNicheToTrendNiche({ niche: "blog", nicheSubtype: "psychologist" })).toBe(
      "psychology_relationships",
    );
    expect(
      clientNicheToTrendNiche({ niche: "blog", product: "Онлайн-школа английского, курсы" }),
    ).toBe("experts_education");
    expect(clientNicheToTrendNiche({ about: "Я косметолог, делаю уход за кожей" })).toBe(
      "beauty_health",
    );
    expect(clientNicheToTrendNiche({ product: "Помогаю с нейросетями" })).toBe("ai_tech");
    expect(clientNicheToTrendNiche({ niche: "fitness" })).toBe("fitness_nutrition");
    expect(clientNicheToTrendNiche({})).toBeNull();
    expect(clientNicheToTrendNiche({ about: "Купить" })).toBeNull();
    expect(widerTrendPeriod("7d")).toBe("30d");
    expect(widerTrendPeriod("30d")).toBe("90d");
    expect(widerTrendPeriod("90d")).toBeNull();
  });

  it("открывает ленту на нише клиента и даёт переключиться на все ниши", async () => {
    profile.row = { niche: "blog", niche_subtype: null, brief_product: null, about: null };
    const calls: string[] = [];
    mockFeed(calls, {
      "7d": Array.from({ length: 7 }, (_, i) => item(i + 1, "personal_lifestyle", 2)),
    });
    renderTrends();
    await waitFor(() => expect(screen.getAllByTestId("trend-feed-card").length).toBe(7));
    expect(calls.some((u) => u.includes("niche=personal_lifestyle"))).toBe(true);
    expect(calls.some((u) => !u.includes("niche="))).toBe(false);
    expect((screen.getByTestId("trends-niche-select") as HTMLSelectElement).value).toBe(
      "personal_lifestyle",
    );
    expect(screen.getByTestId("trends-my-niche-btn").textContent).toContain("Моя ниша");
    expect(screen.queryByTestId("trends-auto-period-note")).toBeNull();

    fireEvent.click(screen.getByTestId("trends-all-niches-btn"));
    await waitFor(() =>
      expect((screen.getByTestId("trends-niche-select") as HTMLSelectElement).value).toBe("all"),
    );
  });

  it("расширяет период, если в нише клиента мало роликов за 7 дней", async () => {
    profile.row = { niche: "realty" };
    const calls: string[] = [];
    mockFeed(calls, {
      "7d": [item(1, "real_estate", 1)],
      "30d": [item(1, "real_estate", 1), item(2, "real_estate", 12)],
      "90d": Array.from({ length: 6 }, (_, i) => item(i + 1, "real_estate", 20 + i)),
    });
    renderTrends();
    await waitFor(() => expect(screen.getByTestId("trends-auto-period-note")).toBeTruthy());
    await waitFor(() => expect(screen.getAllByTestId("trend-feed-card").length).toBe(6));
    expect(calls.some((u) => u.includes("period=30d") && u.includes("niche=real_estate"))).toBe(
      true,
    );
    expect(calls.some((u) => u.includes("period=90d") && u.includes("niche=real_estate"))).toBe(
      true,
    );
    expect(screen.getByTestId("trends-auto-period-note").textContent).toContain(
      "показываем за 90 дней",
    );
  });

  it("без ниши показывает все ниши и мягкую подсказку про настройки", async () => {
    profile.row = { niche: null, about: "Купить" };
    const calls: string[] = [];
    mockFeed(calls, { "7d": [item(1, "real_estate", 1), item(2, "humor_entertainment", 1)] });
    renderTrends();
    await waitFor(() => expect(screen.getAllByTestId("trend-feed-card").length).toBe(2));
    const prompt = screen.getByTestId("trends-set-niche-prompt");
    expect(prompt.textContent).toContain("Укажи свою нишу в настройках");
    expect(screen.getByTestId("trends-set-niche-link").getAttribute("href")).toBe(
      "/cabinet?section=niche",
    );
    expect(screen.queryByTestId("trends-my-niche-switch")).toBeNull();
    expect((screen.getByTestId("trends-niche-select") as HTMLSelectElement).value).toBe("all");
    const text = screen.getByTestId("trends-section").textContent ?? "";
    expect(text).not.toMatch(/[\u2013\u2014]|тариф|Цех|Производство|Контент-завод/);
  });
});
