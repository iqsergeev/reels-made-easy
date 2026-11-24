import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { AutopilotStatusIndicator } from "@/components/cabinet/AutopilotStatusIndicator";
import { SocialNetworksCard } from "@/components/cabinet/SocialNetworksCard";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { SUBSCRIPTION_PAY_METHOD_IDS, isSubscriptionPayMethod } from "@/lib/lava-methods";
import { validate } from "@/lib/auth";
import { authCopy } from "@/lib/auth-copy";
import { CONTENT } from "@/lib/landing-content";

afterEach(cleanup);

const wrap = (node: React.ReactNode) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );

describe("оплата подписки", () => {
  it("СБП не предлагаем для подписки: lava.top принимает подписку только картой", () => {
    expect(SUBSCRIPTION_PAY_METHOD_IDS).toEqual(["card_ru", "card_foreign"]);
    expect(isSubscriptionPayMethod("sbp")).toBe(false);
  });
});

describe("Соцсети у демо", () => {
  it("показывает, что подключение откроется после подписки, и ведёт к тарифу", () => {
    const onOpenPlan = vi.fn();
    wrap(
      <SocialNetworksCard
        accounts={{
          instagram: { username: "", onConnect: vi.fn(), connectEnabled: false },
          tiktok: { username: "" },
        }}
        onOpenPlan={onOpenPlan}
      />,
    );
    expect(screen.getByText(ru.socials.connectLocked)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.profile.toPlan) }));
    expect(onOpenPlan).toHaveBeenCalled();
  });

  it("у подписчика строки нет", () => {
    wrap(<SocialNetworksCard accounts={{ instagram: { username: "", onConnect: vi.fn() } }} />);
    expect(screen.queryByText(ru.socials.connectLocked)).toBeNull();
  });
});

describe("автопилот ждёт подписку", () => {
  const base = {
    enabled: true,
    available: true,
    tomorrowReady: 0,
    tomorrowNeeded: 3,
    shortage: true,
  };
  it("в профиле: вместо «загрузи подложку» и запаса на завтра - что ждём подписку", () => {
    const onOpenPlan = vi.fn();
    wrap(
      <AutopilotPanel
        state={{ ...base, waitingForPlan: true }}
        onToggle={vi.fn()}
        onOpenPlan={onOpenPlan}
      />,
    );
    expect(screen.getByText(ru.backings.autopilotNeedPay)).toBeInTheDocument();
    expect(screen.queryByText(ru.backings.autopilotShortage)).toBeNull();
    expect(screen.queryByText(ru.backings.autopilotTomorrow(0, 3))).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: ru.profile.toPlan }));
    expect(onOpenPlan).toHaveBeenCalled();
  });

  it("подложки только из воронки: честная подсказка", () => {
    wrap(<AutopilotPanel state={{ ...base, funnelOnly: true }} onToggle={vi.fn()} />);
    expect(screen.getByText(ru.backings.autopilotShortageFunnel)).toBeInTheDocument();
  });

  it("индикатор в библиотеке пишет «ждёт подписку»", () => {
    wrap(<AutopilotStatusIndicator state={{ ...base, waitingForPlan: true }} onOpen={vi.fn()} />);
    expect(screen.getByText(ru.backings.autopilotWaitingLabel)).toBeInTheDocument();
    expect(screen.queryByText(ru.backings.autopilotOnLabel)).toBeNull();
  });
});

describe("форма входа", () => {
  it("пустая почта - «Введи почту», а не опечатка", () => {
    expect(validate("", "12345678", "ru").email).toBe(authCopy("ru").emailEmpty);
    expect(validate("a@b", "12345678", "ru").email).toBe(authCopy("ru").emailTypo);
  });
});

describe("лендинг", () => {
  it("без длинного тире и слова «партия»", () => {
    const text = JSON.stringify(CONTENT);
    expect(text).not.toContain("—");
    expect(text.toLowerCase()).not.toContain("парти");
  });
});
