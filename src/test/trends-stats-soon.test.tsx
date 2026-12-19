import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StatsStub } from "@/components/cabinet/StatsStub";
import {
  TrendsPreview,
  TREND_EXAMPLE_REELS,
  filterTrendReels,
} from "@/components/cabinet/TrendsPreview";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
const menu = cab.slice(
  cab.indexOf("const sidebarItems: SidebarItem[]"),
  cab.indexOf("const navItems: SidebarItem[] = sidebarItems;"),
);

function menuIds(src: string) {
  return [...src.matchAll(/^\s+id: "([a-z]+)",$/gm)].map((m) => m[1]);
}

function itemBlock(src: string, id: string) {
  const start = src.indexOf(`id: "${id}",`);
  const end = src.indexOf("\n    },", start);
  return src.slice(start, end);
}

describe("меню: «В тренде» и «Медиаплан» поменялись местами, «скоро» у «В тренде» и «Статистики»", () => {
  it("порядок в группе «Мой контент»: Мой контент, Медиаплан, В тренде, Статистика", () => {
    const ids = menuIds(menu);
    expect(ids.slice(0, 5)).toEqual(["studio", "ready", "calendar", "trends", "stats"]);
  });

  it("у «В тренде» пометка «Скоро», у «Медиаплана» и живой «Статистики» её нет", () => {
    expect(itemBlock(menu, "trends")).toContain("mark: t.myContent.soon");
    expect(itemBlock(menu, "stats")).not.toContain("mark:");
    expect(itemBlock(menu, "calendar")).not.toContain("mark:");
  });

  it("в cabinet.tsx раздел «Статистика» открывает живой StatsScreen по подписке/админу и StatsPaywall без подписки", () => {
    expect(cab).toContain("<StatsScreen");
    expect(cab).toContain("<StatsPaywall onSubscribe={openSubscriptionOverlay}>");
    expect(cab).not.toContain("<StatsStub><StatsPreview /></StatsStub>");
  });

  it("меню одно для боковой панели и телефонной шторки, «Автопилот» скрыт", () => {
    expect(cab).toContain("const navItems: SidebarItem[] = sidebarItems;");
    expect(cab).toContain("const SHOW_AUTOPILOT_IN_MENU = false;");
  });
});

describe("«Статистика» и «В тренде»: плашка сверху, под ней затемнённое прокручиваемое превью", () => {
  it("плашка стоит перед превью, превью неинтерактивное и приглушённое", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <StatsStub>
          <h1>Статистика</h1>
        </StatsStub>
      </LangProvider>,
    );
    const wrap = screen.getByTestId("stats-stub");
    const note = screen.getByTestId("stats-stub-note");
    const preview = screen.getByTestId("stats-stub-preview");
    expect(note.textContent).toBe("Раздел в разработке. Скоро откроем");
    expect(note.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(preview.contains(screen.getByText("Статистика", { selector: "h1" }))).toBe(true);
    expect(preview.className).toContain("pointer-events-none");
    expect(preview.className).toMatch(/opacity-/);
    expect(preview.className).toMatch(/blur-/);
    expect(preview.hasAttribute("inert")).toBe(true);
    // Плашка больше не лежит поверх содержимого и не перекрывает его.
    expect(wrap.innerHTML).not.toContain("absolute inset-0");
  });

  it("«В тренде» открывается той же плашкой, что и «Статистика»", () => {
    expect(cab).toContain('<StatsStub testId="trends-stub">');
    expect(cab).toContain("<TrendsPreview />");
    expect(cab).not.toContain("<TrendsSoon");
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <StatsStub testId="trends-stub">
          <TrendsPreview />
        </StatsStub>
      </LangProvider>,
    );
    expect(screen.getByTestId("trends-stub-note").textContent).toBe(
      "Раздел в разработке. Скоро откроем",
    );
    expect(screen.getByTestId("trends-section")).toBeTruthy();
  });
});

describe("«В тренде»: карточки, метка «вирал», фильтры, пример-данные", () => {
  it("показывает карточки рилсов с меткой «вирал», фильтры и подпись про пример-данные", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <TrendsPreview />
      </LangProvider>,
    );
    expect(screen.getByRole("heading", { name: "В тренде" })).toBeTruthy();
    expect(screen.getByTestId("trends-example-note").textContent).toContain("не реальные данные");
    for (const label of ["Ниша", "Платформа", "Период", "Просмотры"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getAllByTestId("trends-card").length).toBeGreaterThan(3);
    const badges = screen.getAllByTestId("trends-viral-badge");
    expect(badges.length).toBeGreaterThan(0);
    expect(badges[0]!.textContent).toBe("вирал");
    expect(screen.getByTestId("trends-section").innerHTML).not.toMatch(
      /violet|purple|fuchsia|yellow|[\u2013\u2014]/,
    );
  });

  it("фильтры сужают список: ниша, платформа, период, просмотры", () => {
    const all = filterTrendReels(TREND_EXAMPLE_REELS, {
      niche: "all",
      platform: "all",
      period: 90,
      viewsMin: 0,
    });
    expect(all.length).toBe(TREND_EXAMPLE_REELS.length);
    const humor = filterTrendReels(TREND_EXAMPLE_REELS, {
      niche: "humor",
      platform: "all",
      period: 90,
      viewsMin: 0,
    });
    expect(humor.every((r) => r.niche === "humor")).toBe(true);
    const tiktok = filterTrendReels(TREND_EXAMPLE_REELS, {
      niche: "all",
      platform: "tiktok",
      period: 90,
      viewsMin: 0,
    });
    expect(tiktok.every((r) => r.platform === "tiktok")).toBe(true);
    const week = filterTrendReels(TREND_EXAMPLE_REELS, {
      niche: "all",
      platform: "all",
      period: 7,
      viewsMin: 0,
    });
    expect(week.every((r) => r.daysAgo <= 7)).toBe(true);
    const big = filterTrendReels(TREND_EXAMPLE_REELS, {
      niche: "all",
      platform: "all",
      period: 90,
      viewsMin: 1_000_000,
    });
    expect(big.every((r) => r.views >= 1_000_000)).toBe(true);
    expect(big.length).toBeLessThan(all.length);
  });
});
