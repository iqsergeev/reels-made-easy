import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/cabinet.functions", () => ({ publishOutputs: vi.fn() }));
vi.mock("@/lib/oki-sales.functions", () => ({ getOkiSalesContext: vi.fn() }));
vi.mock("@/lib/oki-feedback.functions", () => ({ getOkiFeedbackEligibility: vi.fn(), markOkiFeedbackShown: vi.fn(), pauseOkiFeedback: vi.fn(), submitOkiFeedback: vi.fn(), addOkiFeedbackDetails: vi.fn() }));
vi.mock("@/lib/direction-card.functions", () => ({ getDirectionCard: vi.fn(), saveDirectionCard: vi.fn() }));
const referral = vi.hoisted(() => ({ summary: null as null | Record<string, unknown> }));
vi.mock("@/lib/referral.functions", () => ({
  getReferralSummary: vi.fn(async () => referral.summary),
  claimReferral: vi.fn(async () => ({ status: "claimed" })),
}));
vi.mock("@/components/cabinet/PaywallCard", () => ({
  PaywallCard: () => <section aria-label="paywall-card" />,
}));
vi.mock("@/components/cabinet/AccountSettings", () => ({
  AccountSettings: ({ passwordReset }: { passwordReset?: boolean }) => (
    <section aria-label="account-settings" data-reset={String(Boolean(passwordReset))} />
  ),
}));
vi.mock("@/lib/auth", () => ({
  saveLocale: vi.fn(),
  savedLocale: vi.fn(async () => null),
  currentEmail: vi.fn(async () => "a@b.c"),
  signOut: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  useNavigate: () => vi.fn(),
}));

import { ProfileSettings, type ProfileSettingsProps } from "@/components/cabinet/ProfileSettings";
import {
  SubscriptionScreen,
  type SubscriptionScreenProps,
} from "@/components/cabinet/SubscriptionScreen";
import { AccountMenu } from "@/components/cabinet/AccountMenu";
import { CabinetTabBar, SECTIONS } from "@/components/cabinet/CabinetNav";
import { BatchReady } from "@/components/cabinet/BatchReady";
import { DemoPaywall } from "@/components/cabinet/DemoEnded";
import { EMPTY_BRIEF, PERIODS } from "@/lib/cabinet-content";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import {
  PROFILE_SECTIONS,
  SUBSCRIPTION_ANCHOR,
  profileAnchor,
  settingsLinkSection,
} from "@/lib/profile-sections";
import { parseConnectReturn } from "@/lib/instagram-connect";

// 16 Nov 2026, 10:00 MSK.
const now = new Date("2026-11-16T07:00:00.000Z");

function wrap(node: React.ReactNode, lang: "ru" | "en" = "ru") {
  return render(
    <LangProvider initialLang={lang} initialSource="saved">
      {node}
    </LangProvider>,
  );
}

function profile(props: Partial<ProfileSettingsProps> = {}) {
  const onConnect = vi.fn();
  wrap(
    <ProfileSettings
      brief={{ ...EMPTY_BRIEF, niche: "blog" }}
      onBriefChange={() => undefined}
      onBriefSave={() => undefined}
      username=""
      autopostActive={false}
      onConnect={onConnect}
      onDisconnect={() => undefined}
      {...props}
    />,
  );
  return { onConnect };
}

function subscription(props: Partial<SubscriptionScreenProps> = {}) {
  const onRenew = vi.fn();
  wrap(
    <SubscriptionScreen
      plan="demo"
      onRenew={onRenew}
      email="a@b.c"
      total={42}
      now={now}
      {...props}
    />,
  );
  return { onRenew };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("cabinet navigation", () => {
  it("has four tabs: Chat, Studio, Library and Statistics (no «Режимы»)", () => {
    expect(SECTIONS.map((s) => s.id)).toEqual(["chat", "start", "calendar", "stats"]);
    const onGo = vi.fn();
    wrap(<CabinetTabBar screen="stats" onGo={onGo} queue={null} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons[0]).toHaveTextContent("Чат");
    expect(buttons[0]).toHaveTextContent("бета");
    expect(buttons[0]!.querySelector("[data-nav-mark=chat]")).toHaveTextContent("бета");
    expect(buttons.slice(1).map((b) => b.textContent)).toEqual(["Цех", "Библиотека", "Статистика"]);
    expect(buttons[3]).toHaveAttribute("aria-current", "page");
    fireEvent.click(buttons[2]!);
    expect(onGo).toHaveBeenCalledWith("calendar");
  });
});

describe("ProfileSettings", () => {
  it("holds niche and Instagram; no referral block (it is a separate section now); no plan section", async () => {
    referral.summary = null;
    profile({ part: "socials" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Социальные сети");
    const insta = document.getElementById(profileAnchor("instagram"));
    const tiktok = document.getElementById(profileAnchor("tiktok"));
    expect(insta && tiktok).toBeTruthy();
    expect(document.getElementById(profileAnchor("niche"))).toBeNull();
    expect(screen.getByText("Instagram")).toBeInTheDocument();
    expect(screen.getByText("TikTok")).toBeInTheDocument();
    expect(screen.getAllByText("Не подключён").length).toBeGreaterThanOrEqual(2);
    cleanup();
    profile();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Режимы");
    expect(document.getElementById(profileAnchor("niche"))).toBeTruthy();
    expect(document.getElementById(profileAnchor("instagram"))).toBeNull();
    expect(screen.getByText("Направление")).toBeInTheDocument();
    // «Пригласи друга» - отдельный раздел кабинета (?section=referral), в «Профиле» блока нет.
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("Реферальная ссылка")).toBeNull();
    expect(screen.queryByTestId("referral-link")).toBeNull();
    expect(screen.queryByText(/Скоро здесь появится/)).toBeNull();
    expect(document.getElementById(profileAnchor("referral"))).toBeNull();
    expect(PROFILE_SECTIONS).toEqual(["autopilot", "niche", "instagram", "tiktok", "facebook", "referral"]);
    // Тариф и оплата живут в «Социальных сетях», на вкладке «Режимы» их нет.
    expect(screen.queryByText("Тариф")).toBeNull();
    expect(screen.queryByLabelText("paywall-card")).toBeNull();
    // Язык, почта, пароль и документы переехали в «Настройки аккаунта».
    expect(screen.queryByLabelText("account-settings")).toBeNull();
    expect(screen.queryByText("Язык / Language")).toBeNull();
    expect(screen.queryByText("Документы")).toBeNull();
  });


  it("puts the subscription and payment block below the social networks card", () => {
    const onRenew = vi.fn();
    profile({
      part: "socials",
      subscription: {
        plan: "demo",
        onRenew,
        email: "a@b.c",
        total: 42,
        now,
      },
    });
    const socials = screen.getByTestId("socials-screen");
    const billing = screen.getByTestId("subscription-screen");
    expect(socials.compareDocumentPosition(billing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.getElementById(SUBSCRIPTION_ANCHOR)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Социальные сети");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Подписка");
    expect(screen.getByLabelText("paywall-card")).toBeInTheDocument();
    expect(socials).toHaveTextContent("Instagram");
    expect(billing).not.toHaveTextContent("Instagram");
  });

  it("«Оплата и подписка»: только подписка и карточка «Продлить тариф» вместо строки про 600 ₽, без блока соцсетей", () => {
    profile({
      part: "socials",
      billingOnly: true,
      addonsEnforced: true,
      subscription: { plan: "active", subscriptionExpiresAt: "2027-01-04T00:00:00Z", onRenew: vi.fn(), email: "a@b.c", total: 42, now },
    });
    expect(screen.getByTestId("billing-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("socials-screen")).toBeNull();
    expect(screen.getByTestId("subscription-screen")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Подписка");
    expect(screen.queryByText("Социальные сети")).toBeNull();
    expect(screen.getByTestId("billing-screen")).not.toHaveTextContent("Instagram");
    expect(screen.queryByTestId("billing-addon-hint")).toBeNull();
    expect(screen.getByTestId("billing-screen")).not.toHaveTextContent("600 ₽");
    expect(screen.getByTestId("renew-plan-button")).toHaveTextContent("Продлить тариф");
  });

  it("does not put autopilot settings in «Мой аккаунт»: they live in the header menu", () => {
    const onToggle = vi.fn();
    profile({
      autopilot: {
        enabled: true,
        available: true,
        tomorrowReady: 2,
        tomorrowNeeded: 3,
        shortage: false,
        onToggle,
      },
    });
    expect(document.getElementById(profileAnchor("autopilot"))).toBeNull();
    expect(screen.queryByTestId("profile-autopilot")).toBeNull();
    expect(document.getElementById(profileAnchor("niche"))).toBeTruthy();
  });

  it("shows a connected TikTok username without connect or disconnect buttons", () => {
    profile({ tiktokUsername: "avatarsergeev", part: "socials" });
    expect(screen.getByText("@avatarsergeev")).toBeInTheDocument();
    expect(screen.getByText(ru.socials.hint)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /TikTok/ })).toBeNull();
  });

  it("connects Instagram from the profile tab for paid users", () => {
    const { onConnect } = profile({ autopostActive: true, part: "socials" });
    fireEvent.click(screen.getByRole("button", { name: "Подключить Instagram" }));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it("does not show an «Аккаунт» card: that section is in the header menu", () => {
    profile();
    expect(screen.queryByText(ru.settings.lead)).toBeNull();
    expect(screen.queryByRole("button", { name: ru.settings.title })).toBeNull();
  });

  it("renders in English", () => {
    cleanup();
    wrap(
      <ProfileSettings
        brief={EMPTY_BRIEF}
        onBriefChange={() => undefined}
        onBriefSave={() => undefined}
        username=""
        autopostActive={false}
        onConnect={() => undefined}
        onDisconnect={() => undefined}
      />,
      "en",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Modes");
  });
});

describe("«Подписка»", () => {
  it("for demo users: only the title and the payment card, no «Тариф» or demo status", () => {
    subscription({ plan: "demo" });
    expect(screen.getByTestId("subscription-screen")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Подписка");
    expect(screen.getByLabelText("paywall-card")).toBeInTheDocument();
    const plan = document.getElementById(SUBSCRIPTION_ANCHOR)!;
    expect(plan).not.toHaveTextContent("Тариф");
    expect(plan).not.toHaveTextContent("Демо");
    expect(plan).not.toHaveTextContent("водяным знаком");
    expect(screen.queryByText(/тариф, срок и оплата/i)).toBeNull();
  });

  it("shows the plan end for paid users and «Продлить» in the last five days", () => {
    const { onRenew } = subscription({
      plan: "active",
            subscriptionExpiresAt: "2026-11-19T07:00:00.000Z",
    });
    const plan = document.getElementById(SUBSCRIPTION_ANCHOR)!;
    expect(plan).toHaveTextContent("Полный доступ");
    expect(plan).toHaveTextContent("Тариф действует до 19 ноября 2026 г.");
    expect(screen.queryByLabelText("paywall-card")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Продлить" }));
    expect(onRenew).toHaveBeenCalledTimes(1);
  });

  it("shows the payment card when a paid user is renewing", () => {
    subscription({
      plan: "active",
            renewing: true,
      subscriptionExpiresAt: "2026-11-19T07:00:00.000Z",
    });
    expect(screen.getByLabelText("paywall-card")).toBeInTheDocument();
  });

  it("renders in English", () => {
    cleanup();
    wrap(
      <SubscriptionScreen plan="demo" onRenew={() => undefined} email={null} total={42} />,
      "en",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Subscription");
  });


  it("uses a section heading when embedded under social networks", () => {
    subscription({ plan: "demo", embedded: true });
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Подписка");
    expect(screen.getByLabelText("paywall-card")).toBeInTheDocument();
    expect(document.getElementById(SUBSCRIPTION_ANCHOR)).toBeTruthy();
  });

  it("is in the account menu next to «Аккаунт» and «Выйти»", async () => {
    const onSubscription = vi.fn();
    const onSettings = vi.fn();
    wrap(<AccountMenu onSettings={onSettings} onSubscription={onSubscription} />);
    const trigger = screen.getByRole("button", { name: "Аккаунт" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Подписка", "Аккаунт", "Выйти"]);
    fireEvent.click(items[0]!);
    expect(onSubscription).toHaveBeenCalledTimes(1);
  });

  it("opens «Аккаунт» from the header menu", async () => {
    const onSettings = vi.fn();
    wrap(<AccountMenu onSettings={onSettings} onSubscription={() => undefined} />);
    const trigger = screen.getByRole("button", { name: ru.account.trigger });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    const item = await screen.findByRole("menuitem", { name: ru.account.settings });
    fireEvent.click(item);
    expect(onSettings).toHaveBeenCalledTimes(1);
  });
});

describe("Studio gates to profile settings", () => {
  it("demo-ended screen sends to the plan section instead of showing plan cards", () => {
    const onOpenPlan = vi.fn();
    wrap(<DemoPaywall onOpenPlan={onOpenPlan} />);
    expect(screen.queryByLabelText("paywall-card")).toBeNull();
    expect(screen.getByText("Подписку можно оформить в разделе «Подписка» в меню.")).toBeInTheDocument();
    expect(screen.queryByText(/в чате/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Оформить подписку/ }));
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
  });

  function ready(props: Partial<React.ComponentProps<typeof BatchReady>>) {
    const onOpenProfile = vi.fn();
    wrap(
      <BatchReady
        plan="active"
        period={PERIODS[0]!}
        batchId="00000000-0000-0000-0000-000000000000"
        outputs={[]}
        totalOutputs={1}
        nicheLabel="Эксперт"
        onChanged={() => undefined}
        onNewBatch={() => undefined}
        onOpenProfile={onOpenProfile}
        onOpenCalendar={() => undefined}
        {...props}
      />,
    );
    return onOpenProfile;
  }

  it("ready reels without Instagram: a line and a button to the Instagram section", () => {
    const onOpenProfile = ready({ autopostActive: true, instagramConnected: false });
    expect(screen.getByText(ru.ready.needInstagram)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Подключить Instagram/ }));
    expect(onOpenProfile).toHaveBeenCalledWith("instagram");
  });

  it("used-up demo: no plan cards in Studio, a button to the plan section", () => {
    const onOpenProfile = ready({ plan: "demo", demoRemaining: 0 });
    expect(screen.queryByLabelText("paywall-card")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Оформить подписку/ }));
    expect(onOpenProfile).toHaveBeenCalledWith("plan");
  });
});

describe("profile sections helpers", () => {
  it("maps ?settings= links to account settings sections", () => {
    expect(settingsLinkSection("password")).toBe("password");
    expect(settingsLinkSection("email")).toBe("email");
    expect(settingsLinkSection("other")).toBeNull();
    expect(settingsLinkSection(null)).toBeNull();
  });

  it("accepts the new profile OAuth return and keeps the old ones", () => {
    expect(parseConnectReturn("?ig=profile&connected=instagram&accountId=a1&username=x")).toEqual({
      from: "profile",
      ok: true,
      platform: "instagram",
      accountId: "a1",
      username: "x",
    });
    expect(parseConnectReturn("?ig=studio&error=x")?.from).toBe("studio");
    expect(parseConnectReturn("?ig=evil")).toBeNull();
  });

  it("new copy uses no long dash", () => {
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (typeof v === "function") strings.push(String((v as (n: number) => string)(3)));
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    for (const d of [ru, en]) {
      walk(d.profile);
      walk(d.settings.title);
      walk(d.settings.lead);
      walk(d.settings.back);
      walk([
        d.studio.regular,
        d.studio.regularOne,
        d.studio.regularLead,
        d.calendar.typeRegular,
        d.ready.needInstagram,
      ]);
    }
    expect(strings.filter((s) => s.includes("—"))).toEqual([]);
  });
});
