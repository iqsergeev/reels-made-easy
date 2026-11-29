import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SocialNetworksCard } from "@/components/cabinet/SocialNetworksCard";
import { CalendarReelCard } from "@/components/cabinet/CalendarReelCard";
import {
  PublishAccessContext,
  type PublishAccessUi,
} from "@/components/cabinet/publish-access-context";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const nowMs = new Date("2026-11-16T12:00:00+03:00").getTime();
const item: CabinetCalendarItem = {
  id: "11111111-1111-1111-1111-111111111111",
  batchId: "22222222-2222-2222-2222-222222222222",
  hook: "Хук",
  caption: "Напиши «ГАЙД» в комментариях",
  codeWord: "ГАЙД",
  reward: "",
  lang: "ru",
  kind: "regular",
  scheduledFor: "2026-11-16T09:00:00+03:00",
  publishStatus: "none",
  url: "https://example.com/v.mp4",
  downloadUrl: "https://example.com/v.mp4",
} as CabinetCalendarItem;

function renderReel(access: PublishAccessUi) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <PublishAccessContext.Provider value={access}>
        <CalendarReelCard
          item={item}
          nowMs={nowMs}
          onSave={vi.fn()}
          connected={{ instagram: { username: "test_account" }, tiktok: null }}
          onPublish={vi.fn(async () => ({ ok: true as const }))}
        />
      </PublishAccessContext.Provider>
    </LangProvider>,
  );
}

describe("доплата за аккаунт: интерфейс", () => {
  it("«Соцсети»: без доплаты - «Оплатить автопубликацию - 600 ₽/мес»", () => {
    const onPay = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SocialNetworksCard
          addonsEnforced
          accounts={{
            instagram: {
              username: "test_account",
              onDisconnect: vi.fn(),
              addon: { access: { covered: false, reason: "unpaid" }, onPay },
            },
            tiktok: { username: "" },
          }}
        />
      </LangProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Оплатить автопубликацию - 600 ₽/мес" }));
    expect(onPay).toHaveBeenCalled();
    expect(screen.getByTestId("addon-hint")).toHaveTextContent("отдельно, 600 ₽/мес");
  });

  it("«Соцсети»: оплачено - дата, без кнопки", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SocialNetworksCard
          addonsEnforced
          accounts={{
            instagram: {
              username: "test_account",
              addon: {
                access: {
                  covered: true,
                  reason: "paid",
                  until: "2026-12-18T10:00:00Z",
                  cancelled: false,
                },
              },
            },
          }}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("addon-instagram")).toHaveTextContent(
      "Автопубликация оплачена до 18 декабря",
    );
    expect(screen.queryByRole("button", { name: /Оплатить автопубликацию/ })).toBeNull();
  });

  it("ролик без доплаты: нет «Опубликовать», есть «Сохранить», «Скопировать подпись» и «Пора выложить»", () => {
    renderReel({
      enforced: true,
      accounts: { instagram: { covered: false, reason: "unpaid" } },
      onOpenAddons: vi.fn(),
    });
    expect(screen.queryByRole("button", { name: "Опубликовать" })).toBeNull();
    expect(screen.getAllByText("Сохранить").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Скопировать подпись" })).toBeInTheDocument();
    expect(screen.getByText("Пора выложить: скачай ролик и скопируй подпись")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Оплатить автопубликацию - 600 ₽/мес" }),
    ).toBeInTheDocument();
  });

  it("доплата выключена - «Опубликовать» как раньше", () => {
    renderReel({ enforced: false, accounts: {} });
    expect(screen.getByRole("button", { name: "Опубликовать" })).toBeInTheDocument();
    expect(screen.queryByTestId("addon-post-prompt")).toBeNull();
  });
});
