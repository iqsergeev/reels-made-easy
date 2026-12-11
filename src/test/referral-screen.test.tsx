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
  code: "abcd1234", invited: 0, paid: 0, hold: 0, available: 0, review: 0, currency: "RUB", clicks: 0, earned: 0, percent: 20,
};

afterEach(cleanup);

describe("«Пригласи друга»", () => {
  it("new user: link, copy, 20% explanation, zero stats and an empty history", () => {
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.one" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Пригласи друга");
    const input = screen.getByTestId("referral-link") as HTMLInputElement;
    expect(input.value).toBe("https://xreels.one/?ref=abcd1234");
    expect(input).toHaveAttribute("readonly");
    expect(input.className).toMatch(/text-\[16px\]/);
    expect(screen.getByRole("button", { name: "Скопировать" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Поделиться" })).toBeInTheDocument();
    expect(screen.getAllByText(/20%/).length).toBeGreaterThan(0);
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
    expect(admin).toHaveAttribute("href", "https://t.me/trygrowing_support");
    expect(screen.queryByText(/появятся позже/)).toBeNull();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/—|партия/i);
  });

  it("shows earnings with a masked friend email, and share on phones", () => {
    wrap(
      <ReferralScreenView
        summary={{ ...fresh, clicks: 5, invited: 2, paid: 1, hold: 318, earned: 318 }}
        history={[{ at: "2026-11-20T10:00:00Z", amount: 318, payment: 1590, friend: "iq***@gmail.com", status: "hold", holdUntil: "2026-12-04T10:00:00Z" }]}
        origin="https://xreels.one"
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
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.one" />);
    fireEvent.click(screen.getByRole("button", { name: "Скопировать" }));
    expect(writeText).toHaveBeenCalledWith("https://xreels.one/?ref=abcd1234");
    expect(await screen.findByRole("button", { name: "Скопировано" })).toBeInTheDocument();
  });

  it("shares the offer in text and the link only in url", async () => {
    const shareFn = vi.fn(async (_d: ShareData) => undefined);
    Object.assign(navigator, { share: shareFn, canShare: () => true });
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.one" canShare />);
    fireEvent.click(screen.getByRole("button", { name: "Поделиться" }));
    await vi.waitFor(() => expect(shareFn).toHaveBeenCalledOnce());
    const data = shareFn.mock.calls[0]![0];
    expect(data.url).toBe("https://xreels.one/?ref=abcd1234");
    expect(data.title).toBeUndefined();
    expect(data.text).toMatch(/^Я делаю Reels в xReels/);
    expect(data.text).toMatch(/направление/);
    expect(data.text).not.toMatch(/https?:|xreels\.one|—|партия|ниш|42|14×3|скидк|бонус/i);
    Object.assign(navigator, { share: undefined, canShare: undefined });
  });

  it("without share copies the offer with the link, «Скопировать» copies only the link", async () => {
    const writeText = vi.fn(async (_s: string) => undefined);
    Object.assign(navigator, { clipboard: { writeText }, share: undefined });
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.one" />);
    fireEvent.click(screen.getByRole("button", { name: "Поделиться" }));
    expect(await screen.findByTestId("referral-share-copied")).toHaveTextContent(/скопировано/);
    const msg = writeText.mock.calls[0]![0];
    expect(msg).toMatch(/^Я делаю Reels[\s\S]*Попробуй по моей ссылке:\nhttps:\/\/xreels\.one\/\?ref=abcd1234$/);
    expect(msg.match(/xreels\.one/g)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Скопировать" }));
    expect(writeText).toHaveBeenLastCalledWith("https://xreels.one/?ref=abcd1234");
  });

  it("closing the share sheet does not copy anything", async () => {
    const writeText = vi.fn(async (_s: string) => undefined);
    const shareFn = vi.fn(async () => {
      throw Object.assign(new Error("cancel"), { name: "AbortError" });
    });
    Object.assign(navigator, { clipboard: { writeText }, share: shareFn, canShare: () => true });
    wrap(<ReferralScreenView summary={fresh} history={[]} origin="https://xreels.one" canShare />);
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
        <ReferralScreenView summary={fresh} history={[]} origin="https://xreels.one" />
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
