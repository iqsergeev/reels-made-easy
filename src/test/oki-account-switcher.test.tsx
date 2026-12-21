import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OkiAccountSwitcher } from "@/components/cabinet/OkiAccountSwitcher";
import { MemoryPortrait } from "@/components/cabinet/MemoryPortrait";
import { saveChatAccountChoice, type ChatAccount } from "@/lib/chat-account";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

const getMemoryPortrait = vi.fn();
const saveMemoryPortrait = vi.fn();
const pullBaseExpertiseToAccount = vi.fn();
vi.mock("@/lib/author-unpack.functions", () => ({
  getMemoryPortrait: (...a: unknown[]) => getMemoryPortrait(...a),
  saveMemoryPortrait: (...a: unknown[]) => saveMemoryPortrait(...a),
  pullBaseExpertiseToAccount: (...a: unknown[]) => pullBaseExpertiseToAccount(...a),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

const ACCOUNTS: ChatAccount[] = [
  { id: "ig-1", platform: "instagram", username: "alex.live", primary: true },
  { id: "tt-2", platform: "tiktok", username: "alex.tiktok" },
  { id: "fb-3", platform: "facebook", username: "xReels Page" },
];

describe("переключатель аккаунта в шапке OKI (OkiAccountSwitcher)", () => {
  it("показывает «Аккаунт» без подключённых аккаунтов и открывает встроенное подключение без ухода из чата", () => {
    const onSelect = vi.fn();
    const onConnectPlatform = vi.fn();
    render(
      <OkiAccountSwitcher
        accounts={[]}
        active={null}
        lang="ru"
        onSelect={onSelect}
        onConnectPlatform={onConnectPlatform}
      />,
    );
    expect(screen.getByTestId("oki-account-switcher-label").textContent).toBe("Аккаунт");
    fireEvent.click(screen.getByTestId("oki-account-switcher-trigger"));
    expect(screen.getByTestId("oki-account-switcher-menu")).toBeTruthy();
    fireEvent.click(screen.getByTestId("oki-account-add"));
    expect(screen.getByTestId("oki-account-connect-inline")).toBeTruthy();
    fireEvent.click(screen.getByTestId("oki-account-connect-instagram"));
    expect(onConnectPlatform).toHaveBeenCalledWith("instagram");
  });

  it("переключает активный аккаунт между подключёнными и «Общим профилем»", () => {
    const onSelect = vi.fn();
    render(
      <OkiAccountSwitcher
        accounts={ACCOUNTS}
        active={ACCOUNTS[0]!}
        lang="ru"
        onSelect={onSelect}
      />,
    );
    expect(screen.getByTestId("oki-account-switcher-label").textContent).toBe("@alex.live");
    fireEvent.click(screen.getByTestId("oki-account-switcher-trigger"));
    fireEvent.click(screen.getByTestId("oki-account-option-tt-2"));
    expect(onSelect).toHaveBeenCalledWith("tt-2");

    fireEvent.click(screen.getByTestId("oki-account-switcher-trigger"));
    fireEvent.click(screen.getByTestId("oki-account-option-base"));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("строго монохромный стиль, короткое тире и без упоминания сторонних сервисов", () => {
    const src = readFileSync("src/components/cabinet/OkiAccountSwitcher.tsx", "utf8");
    expect(src).not.toMatch(/zernio/i);
    expect(src).not.toContain("—");
    expect(src).not.toMatch(/(bg|text|border)-(green|emerald|purple|yellow|amber|blue|indigo|violet|teal|cyan)-/);
  });
});

describe("«Моя память» с привязкой к выбранному аккаунту (MemoryPortrait)", () => {
  it("показывает активный аккаунт, кнопку «Подтянуть базовую экспертность» и перезагружается при переключении аккаунта", async () => {
    saveChatAccountChoice("tt-2");
    getMemoryPortrait.mockResolvedValueOnce({
      ok: true,
      hasProfile: true,
      built: "",
      saved: null,
      savedAt: null,
      builtLayers: { facts: "", voice: "", stories: "" },
      savedLayers: { facts: "", voice: "", stories: "" },
      scope: "account",
      accountId: "tt-2",
      inheritedFromBase: false,
      canPullBase: true,
    });
    pullBaseExpertiseToAccount.mockResolvedValueOnce({
      ok: true,
      layers: { facts: "Базовый опыт", voice: "На «ты»", stories: "Кейс 1" },
      saved: "Базовый опыт",
      savedAt: "2026-12-21T06:00:00Z",
    });

    render(<MemoryPortrait lang="ru" accounts={ACCOUNTS} />);
    expect(await screen.findByTestId("memory-active-account")).toHaveTextContent("@alex.tiktok");
    expect(getMemoryPortrait).toHaveBeenCalledWith({ data: { lang: "ru", accountId: "tt-2" } });

    const pullBtn = screen.getByTestId("memory-pull-base");
    fireEvent.click(pullBtn);
    await waitFor(() =>
      expect(pullBaseExpertiseToAccount).toHaveBeenCalledWith({
        data: { accountId: "tt-2", lang: "ru" },
      }),
    );
    await waitFor(() =>
      expect((screen.getByTestId("memory-portrait-text") as HTMLTextAreaElement).value).toBe("Базовый опыт"),
    );

    // Переключаем аккаунт через общий event - память сразу подгружается под ig-1.
    getMemoryPortrait.mockResolvedValueOnce({
      ok: true,
      hasProfile: true,
      built: "",
      saved: "Блог 1",
      savedAt: "2026-12-21T06:01:00Z",
      builtLayers: { facts: "", voice: "", stories: "" },
      savedLayers: { facts: "Блог 1", voice: "Ирония", stories: "" },
      scope: "account",
      accountId: "ig-1",
      inheritedFromBase: true,
      canPullBase: false,
    });
    saveChatAccountChoice("ig-1");
    await waitFor(() => expect(screen.getByTestId("memory-active-account")).toHaveTextContent("@alex.live"));
    await waitFor(() =>
      expect((screen.getByTestId("memory-portrait-text") as HTMLTextAreaElement).value).toBe("Блог 1"),
    );
  });
});
