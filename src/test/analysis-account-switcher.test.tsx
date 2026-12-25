import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AccountAnalysis } from "@/components/cabinet/AccountAnalysis";
import type { AccountAnalysisView } from "@/lib/account-analysis.server";

class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= RO;
afterEach(() => cleanup());

const accounts = [
  { id: "mas", username: "masyana.world", primary: true },
  { id: "avr", username: "avrora.broker", primary: false },
];

function view(id: string, list = accounts): AccountAnalysisView {
  const acc = list.find((a) => a.id === id) ?? list[0]!;
  return {
    ok: true,
    access: "ok",
    keyState: "ok",
    account: { id: acc.id, username: acc.username, followers: 100 },
    mismatch: null,
    connectedAccounts: list,
    persistable: true,
    bio: { source: "memory", text: "" },
    analysis: null,
    reels: [],
  };
}

describe("Разбор аккаунта: переключатель профилей и «Отключить»", () => {
  it("показывает все подключённые профили и грузит разбор выбранного", async () => {
    const load = vi.fn(async (opts: { connectedAccountId?: string | null }) => view(opts.connectedAccountId ?? "mas"));
    const start = vi.fn(async () => ({ ok: true as const, status: "queued" as const }));
    render(<AccountAnalysis load={load} connect={vi.fn()} start={start} save={vi.fn()} onOpenKeys={vi.fn()} onSubscribe={vi.fn()} />);
    await screen.findByTestId("analysis-account-switcher");
    expect(screen.getByTestId("analysis-account-avr")).toHaveTextContent("@avrora.broker");
    fireEvent.click(screen.getByTestId("analysis-account-avr"));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith({ username: null, connectedAccountId: "avr" }));
    await waitFor(() => expect(screen.getByTestId("analysis-account-avr")).toHaveAttribute("aria-selected", "true"));
    fireEvent.click(screen.getByTestId("analysis-run"));
    await waitFor(() => expect(start).toHaveBeenCalledWith(null, "avr"));
  });

  it("один профиль - переключателя нет", async () => {
    const load = vi.fn(async () => view("avr", [accounts[1]!]));
    render(<AccountAnalysis load={load} connect={vi.fn()} start={vi.fn()} save={vi.fn()} onOpenKeys={vi.fn()} onSubscribe={vi.fn()} />);
    await screen.findByTestId("analysis-hero");
    expect(screen.queryByTestId("analysis-account-switcher")).toBeNull();
  });

  it("«Отключить» спрашивает подтверждение и переключает на оставшийся профиль", async () => {
    let list = accounts;
    const load = vi.fn(async (opts: { connectedAccountId?: string | null }) => view(opts.connectedAccountId ?? list[0]!.id, list));
    const disconnect = vi.fn(async (id: string) => {
      list = list.filter((a) => a.id !== id);
      return { ok: true };
    });
    render(<AccountAnalysis load={load} connect={vi.fn()} start={vi.fn()} save={vi.fn()} disconnect={disconnect} onOpenKeys={vi.fn()} onSubscribe={vi.fn()} />);
    await screen.findByTestId("analysis-account-switcher");
    fireEvent.click(screen.getByTestId("analysis-disconnect"));
    expect(disconnect).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId("analysis-disconnect-confirm"));
    await waitFor(() => expect(disconnect).toHaveBeenCalledWith("mas"));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith({ username: null, connectedAccountId: "avr" }));
    await waitFor(() => expect(screen.queryByTestId("analysis-account-mas")).toBeNull());
  });
});
