import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PublishTargetsDialog } from "@/components/cabinet/PublishTargetsDialog";
import { PublishAccessContext } from "@/components/cabinet/publish-access-context";
import { LangProvider } from "@/lib/i18n";
import {
  pickPublishAccounts,
  verifyPublishTargets,
  type PublishAccount,
  type SocialAccountItem,
} from "@/lib/social-accounts";

const AVRORA_ID = "6b2e6155c8dd3fe09b459e78";
const XREELS_ID = "6b302559a35f15a818375516";

const twoIgAccounts: SocialAccountItem[] = [
  {
    id: AVRORA_ID,
    platform: "instagram",
    username: "avrora.content",
    autopilot: true,
    primary: true,
    connectedAt: "2026-12-25T12:28:12Z",
  },
  {
    id: XREELS_ID,
    platform: "instagram",
    username: "xreels.fun",
    autopilot: true,
    primary: false,
    connectedAt: "2026-12-26T20:36:45Z",
  },
];

const ownAccounts: PublishAccount[] = [
  { platform: "instagram", id: AVRORA_ID, primary: true },
  { platform: "instagram", id: XREELS_ID, primary: false },
];

afterEach(() => cleanup());

describe("Выбранные аккаунты при публикации (без реальной отправки)", () => {
  it("при снятии галочки с @avrora.content в payload и превью остаётся строго @xreels.fun", () => {
    const onConfirm = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <PublishAccessContext.Provider
          value={{ enforced: false, accounts: {}, socialAccounts: twoIgAccounts }}
        >
          <PublishTargetsDialog
            open
            onOpenChange={vi.fn()}
            connected={{ instagram: { username: "avrora.content" }, tiktok: null }}
            mode="now"
            reelsDefault={{ mode: "feed", graduation: "MANUAL" }}
            onConfirm={onConfirm}
          />
        </PublishAccessContext.Provider>
      </LangProvider>,
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /@avrora.content/ }));

    const preview = screen.getByTestId("publish-recipients-preview");
    expect(preview).toHaveTextContent("@xreels.fun");
    expect(preview).toHaveTextContent(XREELS_ID);
    expect(preview).not.toHaveTextContent("@avrora.content");

    fireEvent.click(screen.getByRole("button", { name: "Опубликовать сейчас" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(
      ["instagram"],
      undefined,
      { mode: "feed", graduation: "MANUAL" },
      [XREELS_ID],
    );
  });

  it("фоновое обновление publications пока окно открыто не возвращает снятую галочку @avrora.content", () => {
    const onConfirm = vi.fn();
    const { rerender } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <PublishAccessContext.Provider
          value={{ enforced: false, accounts: {}, socialAccounts: twoIgAccounts }}
        >
          <PublishTargetsDialog
            open
            onOpenChange={vi.fn()}
            connected={{ instagram: { username: "avrora.content" }, tiktok: null }}
            mode="now"
            publications={[]}
            onConfirm={onConfirm}
          />
        </PublishAccessContext.Provider>
      </LangProvider>,
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /@avrora.content/ }));
    expect(screen.getByRole("checkbox", { name: /@avrora.content/ })).not.toBeChecked();

    // Симулируем фоновый refresh(false) с новым массивом publications.
    rerender(
      <LangProvider initialLang="ru" initialSource="saved">
        <PublishAccessContext.Provider
          value={{ enforced: false, accounts: {}, socialAccounts: [...twoIgAccounts] }}
        >
          <PublishTargetsDialog
            open
            onOpenChange={vi.fn()}
            connected={{ instagram: { username: "avrora.content" }, tiktok: null }}
            mode="now"
            publications={[{ platform: "tiktok", status: "none" }]}
            onConfirm={onConfirm}
          />
        </PublishAccessContext.Provider>
      </LangProvider>,
    );

    expect(screen.getByRole("checkbox", { name: /@avrora.content/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /@xreels.fun/ })).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Опубликовать сейчас" }));
    expect(onConfirm).toHaveBeenCalledWith(["instagram"], undefined, undefined, [XREELS_ID]);
  });

  it("серверный pickPublishAccounts не делает фолбэк на основной аккаунт при пустом или чужом accountIds", () => {
    expect(
      pickPublishAccounts({
        own: ownAccounts,
        accountIds: [XREELS_ID],
        platforms: ["instagram"],
      }).map((a) => a.id),
    ).toEqual([XREELS_ID]);

    expect(
      pickPublishAccounts({
        own: ownAccounts,
        accountIds: [],
        platforms: ["instagram"],
      }),
    ).toEqual([]);

    expect(
      pickPublishAccounts({
        own: ownAccounts,
        accountIds: ["unknown-account-id"],
        platforms: ["instagram"],
      }),
    ).toEqual([]);
  });

  it("серверная сверка verifyPublishTargets отменяет отправку при любом расхождении списка получателей", () => {
    const okRes = verifyPublishTargets({
      requestedAccountIds: [XREELS_ID],
      resolvedAccounts: [{ platform: "instagram", id: XREELS_ID, primary: false }],
    });
    expect(okRes.ok).toBe(true);

    // Если каким-то образом в получателях оказались оба аккаунта вместо одного - отмена.
    const mismatchRes = verifyPublishTargets({
      requestedAccountIds: [XREELS_ID],
      resolvedAccounts: ownAccounts,
    });
    expect(mismatchRes).toEqual({
      ok: false,
      error: "account_mismatch",
      expectedIds: [XREELS_ID],
      actualIds: [AVRORA_ID, XREELS_ID],
    });

    // Если вместо выбранного аккаунта подставился основной - отмена.
    const swappedRes = verifyPublishTargets({
      requestedAccountIds: [XREELS_ID],
      resolvedAccounts: [{ platform: "instagram", id: AVRORA_ID, primary: true }],
    });
    expect(swappedRes.ok).toBe(false);
    if (!swappedRes.ok) expect(swappedRes.error).toBe("account_mismatch");

    // Пустой список аккаунтов - отмена.
    const emptyRes = verifyPublishTargets({
      requestedAccountIds: [],
      resolvedAccounts: [],
    });
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) expect(emptyRes.error).toBe("empty_accounts");
  });
});

describe("MCP get_calendar: точные получатели публикации", () => {
  it("возвращает platform, accountId, username, mode, status, postUrl и taskId", async () => {
    const { formatCalendarNetworks } = await import("@/lib/mcp.server");
    const networks = formatCalendarNetworks(
      [
        {
          platform: "instagram",
          status: "published",
          accountId: XREELS_ID,
          postUrl: "https://www.instagram.com/reel/DhdSjxOSc6k/",
          zernioPostId: "6b3133d3779d09b2c02b25dd",
        },
      ],
      {
        socialAccounts: twoIgAccounts,
        instagram: { username: "avrora.content" },
        reelMode: "feed",
      },
    );
    expect(networks).toEqual([
      {
        platform: "instagram",
        accountId: XREELS_ID,
        username: "xreels.fun",
        mode: "feed",
        status: "published",
        postUrl: "https://www.instagram.com/reel/DhdSjxOSc6k/",
        taskId: "6b3133d3779d09b2c02b25dd",
      },
    ]);
  });
});
