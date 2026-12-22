import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveSubscriptionTierFromOfferId } from "@/lib/subscription-tier.server";
import { SubscriptionScreen } from "@/components/cabinet/SubscriptionScreen";
import { SubscriptionStatus } from "@/components/cabinet/SubscriptionStatus";
import { CabinetSettingsSheet } from "@/components/cabinet/CabinetSettingsSheet";
import { LangProvider } from "@/lib/i18n";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  currentEmail: async () => "iqsergeev@gmail.com",
  signOut: async () => undefined,
}));

vi.mock("@/components/cabinet/AccountSettings", () => ({
  AccountSettings: () => null,
}));

vi.mock("@/components/cabinet/TelegramConnect", () => ({
  TelegramSettingsCard: () => null,
}));

vi.mock("@/components/cabinet/OkiActSettings", () => ({
  OkiActSettings: () => null,
}));

afterEach(cleanup);

const FULL_OFFER = "3a81f78a-5075-4a1f-95cf-cd2a98124b6c";
const FULL_ONETIME = "11111111-1111-4111-8111-111111111111";
const BACKINGS_OFFER = "22222222-2222-4222-8222-222222222222";
const BACKINGS_ONETIME = "33333333-3333-4333-8333-333333333333";

describe("resolveSubscriptionTierFromOfferId", () => {
  const env = {
    LAVA_FULL_OFFER_ID: FULL_OFFER,
    LAVA_OFFER_FULL_ONETIME: FULL_ONETIME,
    LAVA_BACKINGS_OFFER_ID: BACKINGS_OFFER,
    LAVA_OFFER_BACKINGS_ONETIME: BACKINGS_ONETIME,
  };

  it("распознаёт «Полный доступ» по LAVA_FULL_OFFER_ID и разовому офферу (без учёта регистра)", () => {
    expect(resolveSubscriptionTierFromOfferId(FULL_OFFER, env)).toBe("full");
    expect(resolveSubscriptionTierFromOfferId(FULL_OFFER.toUpperCase(), env)).toBe("full");
    expect(resolveSubscriptionTierFromOfferId(FULL_ONETIME, env)).toBe("full");
  });

  it("распознаёт «Базовый» по LAVA_BACKINGS_OFFER_ID и разовому офферу", () => {
    expect(resolveSubscriptionTierFromOfferId(BACKINGS_OFFER, env)).toBe("backings");
    expect(resolveSubscriptionTierFromOfferId(BACKINGS_ONETIME, env)).toBe("backings");
  });

  it("возвращает null при неизвестном оффере или коллизии конфига", () => {
    expect(resolveSubscriptionTierFromOfferId("99999999-9999-4999-8999-999999999999", env)).toBeNull();
    expect(resolveSubscriptionTierFromOfferId("not-a-uuid", env)).toBeNull();
    expect(resolveSubscriptionTierFromOfferId(null, env)).toBeNull();
    expect(
      resolveSubscriptionTierFromOfferId(FULL_OFFER, {
        LAVA_FULL_OFFER_ID: FULL_OFFER,
        LAVA_BACKINGS_OFFER_ID: FULL_OFFER,
      }),
    ).toBeNull();
  });
});

describe("SubscriptionScreen active tier badge", () => {
  it("показывает монохромный бейдж «Полный доступ», дату окончания, состав доступа и метку «Твоя подписка»", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SubscriptionScreen
          plan="active"
          subscriptionTier="full"
          subscriptionExpiresAt="2027-12-22T10:00:00Z"
          now={new Date("2026-12-22T10:00:00Z")}
          onRenew={vi.fn()}
          email="iqsergeev@gmail.com"
          total={10}
        />
      </LangProvider>,
    );

    const badge = screen.getByTestId("active-subscription-tier-badge");
    expect(badge).toHaveTextContent("Полный доступ");
    expect(badge.className).toContain("bg-[#2E2E2E]");
    expect(badge.className).toContain("text-white");

    const summary = screen.getByTestId("active-subscription-summary");
    expect(summary).toHaveTextContent(/Автопилот/);
    expect(summary).toHaveTextContent(/2\s?500 кредитов/);

    expect(screen.getByTestId("subscription-screen")).toHaveTextContent(/22 декабря 2027/);
    expect(screen.getByTestId("launch-plan-current-full")).toHaveTextContent("Твоя подписка");
    expect(screen.queryByTestId("launch-plan-current-backings")).toBeNull();

    // Копирайт: без слова «тариф» и длинного тире
    const text = screen.getByTestId("subscription-screen").textContent ?? "";
    expect(text).not.toMatch(/тариф/i);
    expect(text).not.toContain("—");
  });

  it("показывает бейдж «Базовый» и его состав при активной базовой подписке", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SubscriptionScreen
          plan="active"
          subscriptionTier="backings"
          subscriptionExpiresAt="2027-01-22T10:00:00Z"
          now={new Date("2026-12-22T10:00:00Z")}
          onRenew={vi.fn()}
          email="user@example.test"
          total={5}
        />
      </LangProvider>,
    );

    expect(screen.getByTestId("active-subscription-tier-badge")).toHaveTextContent("Базовый");
    expect(screen.getByTestId("active-subscription-summary")).toHaveTextContent(/Яппинг/);
    expect(screen.getByTestId("launch-plan-current-backings")).toHaveTextContent("Твоя подписка");
  });
});

describe("SubscriptionStatus & CabinetSettingsSheet tier display", () => {
  it("показывает название подписки в боковом меню", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SubscriptionStatus
          active
          tier="full"
          autopilotOn
          expiresAt="2027-12-22T10:00:00Z"
          onSubscribe={vi.fn()}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("subscription-status-end").textContent).toBe("Полный доступ · до 22.12");
  });

  it("показывает монохромный бейдж «Полный доступ» в «Моём аккаунте»", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSettingsSheet
          open
          onClose={vi.fn()}
          onSubscription={vi.fn()}
          plan="active"
          subscriptionTier="full"
        />
      </LangProvider>,
    );
    const badge = screen.getByTestId("settings-plan-badge");
    expect(badge).toHaveTextContent("Полный доступ");
    expect(badge.className).toContain("bg-[#2E2E2E]");
    expect(screen.getByTestId("settings-plan")).toHaveTextContent("Подписка активна");
  });
});
