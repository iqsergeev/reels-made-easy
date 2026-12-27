import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/referral.functions", () => ({
  getReferralSummary: vi.fn(async () => null),
  getReferralHistory: vi.fn(async () => []),
}));

import { InviteFriendButton, ReferralScreenView } from "@/components/cabinet/ReferralScreen";
import { LangProvider } from "@/lib/i18n";
import type { ReferralSummary } from "@/lib/referral";

function wrap(node: React.ReactNode, lang: "ru" | "en" = "ru") {
  return render(
    <LangProvider initialLang={lang} initialSource="saved">
      {node}
    </LangProvider>,
  );
}

const fresh: ReferralSummary = {
  code: "abcd1234", invited: 0, paid: 0, hold: 0, available: 0, review: 0, currency: "RUB", clicks: 0, earned: 0, percent: 15, rewardRecurring: false,
};

afterEach(cleanup);

describe("«Пригласи друга»", () => {
  it("new user: link, copy, 15% explanation, zero stats and an empty history", () => {
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.fun" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Пригласи друга");
    const input = screen.getByTestId("referral-link") as HTMLInputElement;
    expect(input.value).toBe("https://xreels.fun/?ref=abcd1234");
    expect(input).toHaveAttribute("readonly");
    expect(input.className).toMatch(/text-\[16px\]/);
    expect(screen.getByRole("button", { name: "Скопировать" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Поделиться" })).toBeInTheDocument();
    expect(screen.getAllByText(/15%/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/20%/)).toBeNull();
    const stats = screen.getByTestId("referral-stats");
    for (const label of ["Переходы", "Регистрации", "Оплатили", "На удержании", "Доступно", "Всего начислено"]) {
      expect(within(stats).getByText(label)).toBeInTheDocument();
    }
    expect(within(stats).getAllByText("0 ₽")).toHaveLength(3);
    expect(within(stats).queryByText("На проверке")).toBeNull();
    expect(screen.getByTestId("referral-history-empty")).toHaveTextContent(/Пока начислений нет/);
    expect(screen.getByTestId("referral-balance-note")).toHaveTextContent(
      "Доступные начисления выплачиваются вручную. Чтобы получить их, напиши администратору.",
    );
    const admin = screen.getByRole("link", { name: "Написать администратору" });
    expect(admin).toHaveAttribute("href", "https://t.me/xReels_support_bot");
    expect(screen.queryByText(/появятся позже/)).toBeNull();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/—|партия/i);
  });

  it("shows earnings with a masked friend email, and share on phones", () => {
    wrap(
      <ReferralScreenView
        summary={{ ...fresh, clicks: 5, invited: 2, paid: 1, hold: 318, earned: 318 }}
        history={[{ at: "2026-11-20T10:00:00Z", amount: 318, payment: 1590, friend: "iq***@gmail.com", status: "hold", holdUntil: "2026-12-04T10:00:00Z", recurring: false }]}
        origin="https://xreels.fun"
        canShare
      />,
    );
    expect(screen.getByRole("button", { name: "Поделиться" })).toBeInTheDocument();
    const list = screen.getByTestId("referral-history");
    expect(within(list).getByText("iq***@gmail.com")).toBeInTheDocument();
    expect(within(list).getByText("+318 ₽")).toBeInTheDocument();
    expect(within(list).getByText(/Первая оплата 1 590 ₽/)).toBeInTheDocument();
    expect(within(list).getByTestId("referral-status")).toHaveTextContent("На удержании до 4 декабря 2026");
    expect(screen.getByText("Переходы").nextSibling).toHaveTextContent("5");
  });

  it("copies the link", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.fun" />);
    fireEvent.click(screen.getByRole("button", { name: "Скопировать" }));
    expect(writeText).toHaveBeenCalledWith("https://xreels.fun/?ref=abcd1234");
    expect(await screen.findByRole("button", { name: "Скопировано" })).toBeInTheDocument();
  });

  it("shares the offer in text and the link only in url", async () => {
    const shareFn = vi.fn(async (_d: ShareData) => undefined);
    Object.assign(navigator, { share: shareFn, canShare: () => true });
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.fun" canShare />);
    fireEvent.click(screen.getByRole("button", { name: "Поделиться" }));
    await vi.waitFor(() => expect(shareFn).toHaveBeenCalledOnce());
    const data = shareFn.mock.calls[0]![0];
    expect(data.url).toBe("https://xreels.fun/?ref=abcd1234");
    expect(data.title).toBeUndefined();
    expect(data.text).toMatch(/^Я делаю Reels в xReels/);
    expect(data.text).toMatch(/направление/);
    expect(data.text).not.toMatch(/https?:|xreels\.fun|—|партия|ниш|42|14×3|скидк|бонус/i);
    Object.assign(navigator, { share: undefined, canShare: undefined });
  });

  it("without share copies the offer with the link, «Скопировать» copies only the link", async () => {
    const writeText = vi.fn(async (_s: string) => undefined);
    Object.assign(navigator, { clipboard: { writeText }, share: undefined });
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.fun" />);
    fireEvent.click(screen.getByRole("button", { name: "Поделиться" }));
    expect(await screen.findByTestId("referral-share-copied")).toHaveTextContent(/скопировано/);
    const msg = writeText.mock.calls[0]![0];
    expect(msg).toMatch(/^Я делаю Reels[\s\S]*Попробуй по моей ссылке:\nhttps:\/\/xreels\.fun\/\?ref=abcd1234$/);
    expect(msg.match(/xreels\.fun/g)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Скопировать" }));
    expect(writeText).toHaveBeenLastCalledWith("https://xreels.fun/?ref=abcd1234");
  });

  it("closing the share sheet does not copy anything", async () => {
    const writeText = vi.fn(async (_s: string) => undefined);
    const shareFn = vi.fn(async () => {
      throw Object.assign(new Error("cancel"), { name: "AbortError" });
    });
    Object.assign(navigator, { clipboard: { writeText }, share: shareFn, canShare: () => true });
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.fun" canShare />);
    fireEvent.click(screen.getByRole("button", { name: "Поделиться" }));
    await vi.waitFor(() => expect(shareFn).toHaveBeenCalledOnce());
    expect(writeText).not.toHaveBeenCalled();
    Object.assign(navigator, { share: undefined, canShare: undefined });
  });

  it("has an English version and an invite button for the menu", () => {
    const onClick = vi.fn();
    wrap(
      <>
        <InviteFriendButton onClick={onClick} active />
        <ReferralScreenView summary={fresh} history={[]} origin="https://xreels.fun" />
      </>,
      "en",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Invite a friend");
    const btn = screen.getByTestId("invite-friend");
    expect(btn).toHaveTextContent("Invite a friend");
    expect(btn).toHaveAttribute("aria-current", "page");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("«Пригласи друга»: условия с продлениями и подпись продления", () => {
  const ambassador: ReferralSummary = { ...fresh, percent: 30, rewardRecurring: true };
  const rows = [
    { at: "2026-12-20T10:00:00Z", amount: 300, payment: 1000, friend: "aa***@mail.ru", status: "hold" as const, holdUntil: "2027-01-03T10:00:00Z", recurring: false },
    { at: "2026-12-21T10:00:00Z", amount: 300, payment: 1000, friend: "bb***@mail.ru", status: "hold" as const, holdUntil: "2027-01-04T10:00:00Z", recurring: true },
  ];

  it("обычный пользователь: 15% с первой оплаты и каждого продления, без текста про неоплату продлений", () => {
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.one" />);
    expect(screen.getByText("Делись своей ссылкой. Когда друг оплачивает подписку и при каждом её продлении, тебе начисляется 15% от суммы.")).toBeInTheDocument();
    expect(screen.getByText("Он оплачивает подписку - тебе 15% с первой оплаты и с каждого продления.")).toBeInTheDocument();
    expect(screen.queryByText(/Продления не начисляются/)).toBeNull();
    expect(screen.queryByText(/с продлений его нет/)).toBeNull();
    expect(screen.queryByText(/повторные платежи не оплачиваются/i)).toBeNull();
    expect(screen.queryByText(/20%/)).toBeNull();
  });

  it("rewardRecurring=true: текст условий с продлениями (ru)", () => {
    wrap(<ReferralScreenView summary={ambassador} history={[]} origin="https://xreels.one" />);
    expect(screen.getByText("Делись своей ссылкой. Когда друг оплачивает подписку и при каждом её продлении, тебе начисляется 30% от суммы.")).toBeInTheDocument();
    expect(screen.getByText("Он оплачивает подписку - тебе 30% с первой оплаты и с каждого продления.")).toBeInTheDocument();
    expect(screen.queryByText(/Продления не начисляются/)).toBeNull();
    expect(screen.queryByText(/с продлений его нет/)).toBeNull();
  });

  it("rewardRecurring=true: текст условий с продлениями (en)", () => {
    wrap(<ReferralScreenView summary={ambassador} history={[]} origin="https://xreels.one" />, "en");
    expect(screen.getByText("Share your link. When a friend pays for a subscription and on every renewal, you get 30% of the amount.")).toBeInTheDocument();
    expect(screen.getByText("They pay for a subscription - you get 30% of the first payment and of every renewal.")).toBeInTheDocument();
  });

  it("в истории продление подписано «Продление подписки», первая оплата - как раньше", () => {
    wrap(<ReferralScreenView summary={ambassador} history={rows} origin="https://xreels.one" />);
    const items = within(screen.getByTestId("referral-history")).getAllByRole("listitem");
    expect(items[1]).toHaveTextContent("Продление подписки");
    expect(items[1]).not.toHaveTextContent("Первая оплата");
    expect(items[0]).toHaveTextContent("Первая оплата");
  });

  it("history renewal label in English", () => {
    wrap(<ReferralScreenView summary={ambassador} history={rows} origin="https://xreels.one" />, "en");
    expect(screen.getByText(/Subscription renewal/)).toBeInTheDocument();
    expect(screen.getByText(/First payment/)).toBeInTheDocument();
  });
});
