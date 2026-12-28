import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  const React = await import("react");
  return {
    ...actual,
    Link: ({
      to,
      children,
      ...rest
    }: { to: string; children?: React.ReactNode } & Record<string, unknown>) =>
      React.createElement("a", { href: to, ...(rest as object) }, children),
  };
});
import { cleanup, render, screen, within } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { CreditsPricingPage } from "@/components/pricing/CreditsPricingPage";
import { subscriptionTierCards } from "@/components/pricing/SubscriptionTiersSection";
import { buildPublicCreditsPricingCatalog } from "@/lib/credits-pricing-catalog";
import { DEMO_VIDEOS, FREE_EXPRESS_QUESTIONS, FREE_YAPPING_SCENARIOS } from "@/lib/demo-limit";
import { OVERLAY_AUTOGEN_PER_DAY } from "@/lib/plan-limit";
import { PLAN_MONTHLY_CREDITS } from "@/lib/credits";
import { FULL_MONTHLY_CREDITS } from "@/lib/production-launch";
import { CHANGELOG } from "@/lib/changelog";

const data = buildPublicCreditsPricingCatalog({ activeProviders: ["kie"], fxRate: 90 });

function wrap(lang: "ru" | "en") {
  return render(
    <LangProvider initialLang={lang} initialSource="saved">
      <CreditsPricingPage data={data} />
    </LangProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const FORBIDDEN =
  /тариф|—|–|->|→|heygen|elevenlabs|eleven labs|muse|kie|zernio|lava|ffmpeg|ruaccent|\bhook|preset|prompt|\bmode\b|draft|publish|outlier|\bER\b|MLM/i;

describe("/credits-pricing: подписки 0 / 1 690 / 4 990", () => {
  it("показывает три уровня подписки над прайсом моделей (ru)", () => {
    wrap("ru");
    const section = screen.getByTestId("subscription-tiers");
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Подписки xReels: Бесплатно, 1 690 ₽ и 4 990 ₽",
    );
    const free = within(section).getByTestId("subscription-tier-free");
    const basic = within(section).getByTestId("subscription-tier-basic");
    const full = within(section).getByTestId("subscription-tier-full");
    expect(free).toHaveTextContent("Бесплатная версия");
    expect(free).toHaveTextContent("0 ₽");
    expect(basic).toHaveTextContent("«Базовый»");
    expect(basic).toHaveTextContent("1 690 ₽/мес");
    expect(full).toHaveTextContent("«Полный доступ»");
    expect(full).toHaveTextContent("4 990 ₽/мес");

    // Блок стоит выше фильтров категорий прайса моделей.
    const tabs = screen.getByRole("tablist");
    expect(section.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("числа на карточках совпадают с лимитами в коде", () => {
    wrap("ru");
    const free = screen.getByTestId("subscription-tier-free");
    expect(free).toHaveTextContent(`До ${DEMO_VIDEOS} роликов с подложкой`);
    expect(free).toHaveTextContent(`До ${FREE_YAPPING_SCENARIOS} сценариев Яппинга`);
    expect(free).toHaveTextContent(`до ${FREE_EXPRESS_QUESTIONS} вопросов`);
    expect(free).toHaveTextContent(`${PLAN_MONTHLY_CREDITS.free} кредитов в месяц`);

    const basic = screen.getByTestId("subscription-tier-basic");
    expect(basic).toHaveTextContent(`до ${OVERLAY_AUTOGEN_PER_DAY.basic} в день`);
    expect(basic).toHaveTextContent("Полный автопилот");
    expect(basic).toHaveTextContent("Консилиум");
    expect(basic).toHaveTextContent(`${PLAN_MONTHLY_CREDITS.free} кредитов в месяц`);

    const full = screen.getByTestId("subscription-tier-full");
    expect(full).toHaveTextContent(`до ${OVERLAY_AUTOGEN_PER_DAY.full} в день`);
    expect(full.textContent?.replace(/\s/g, " ")).toContain(
      `${FULL_MONTHLY_CREDITS.toLocaleString("ru-RU")} кредитов каждый месяц`.replace(/\s/g, " "),
    );
    expect(full).toHaveTextContent("Всё из «Базового», а ещё");
  });

  it("кнопки ведут на регистрацию", () => {
    wrap("ru");
    for (const id of ["free", "basic", "full"]) {
      expect(screen.getByTestId(`subscription-tier-${id}-cta`)).toHaveAttribute(
        "href",
        "/register",
      );
    }
  });

  it("рендерится на английском", () => {
    wrap("en");
    const section = screen.getByTestId("subscription-tiers");
    expect(section).toHaveTextContent("xReels subscriptions: Free, 1 690 ₽ and 4 990 ₽");
    expect(within(section).getByTestId("subscription-tier-free")).toHaveTextContent("Free version");
    expect(within(section).getByTestId("subscription-tier-basic")).toHaveTextContent("Basic");
    expect(within(section).getByTestId("subscription-tier-full")).toHaveTextContent("Full access");
  });

  it("в текстах нет запрещённых слов, длинного тире и стрелок", () => {
    const cards = subscriptionTierCards();
    const pick = (c: (typeof cards)[number], l: "ru" | "en") => [
      c.name[l],
      c.price[l],
      c.period[l],
      c.tagline[l],
      c.includesTitle[l],
      c.cta[l],
      ...c.includes[l],
      ...(c.locked?.[l] ?? []),
    ];
    const texts = cards.flatMap((c) => [...pick(c, "ru"), ...pick(c, "en")]);
    const ruTexts = cards.flatMap((c) => pick(c, "ru"));
    const DASH = /тариф|—|–|->|→|heygen|elevenlabs|eleven labs|muse|zernio|lava|ffmpeg|ruaccent/i;
    expect(texts.filter((t) => DASH.test(t))).toEqual([]);
    expect(ruTexts.filter((t) => FORBIDDEN.test(t))).toEqual([]);
    expect(
      ruTexts.filter((t) => /[A-Za-z]{3,}/.test(t.replace(/OKI|Instagram|TikTok|xReels/g, ""))),
    ).toEqual([]);
    expect(texts.filter((t) => /\bвы\b|\bвас\b|\bвам\b/i.test(t))).toEqual([]);
  });

  it("в истории обновлений есть версия 1.694", () => {
    const entry = CHANGELOG.find((e) => e.version === "1.694");
    expect(entry).toBeDefined();
    expect(CHANGELOG.some((e) => e.version === "1.694")).toBe(true);
    const all = [...entry!.bullets.ru, ...entry!.bullets.en].join(" ");
    expect(all).not.toMatch(/тариф/i);
  });
});
