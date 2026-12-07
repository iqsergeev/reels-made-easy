import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";

const status = vi.fn();
vi.mock("@/lib/mcp-status.functions", () => ({ getMcpStatus: (...a: unknown[]) => status(...a) }));

import { McpStatusBadge } from "@/components/cabinet/McpStatusBadge";

afterEach(() => {
  cleanup();
  status.mockReset();
});

const wrap = (onOpen = vi.fn()) =>
  render(<LangProvider initialLang="ru" initialSource="saved"><McpStatusBadge onOpen={onOpen} /></LangProvider>);

describe("бейдж MCP в чате", () => {
  it("не подключён - клик ведёт в раздел MCP", async () => {
    status.mockResolvedValue({ ok: true, connected: false, lastUsedAt: null, client: null, keys: 0, reachable: null });
    const onOpen = vi.fn();
    wrap(onOpen);
    await waitFor(() => expect(screen.getByTestId("mcp-status-badge-text").textContent).toBe("MCP не подключён"));
    fireEvent.click(screen.getByTestId("mcp-status-badge-open"));
    expect(onOpen).toHaveBeenCalled();
  });

  it("подключён - клиент и время, проверка делает живой запрос", async () => {
    const at = new Date(Date.now() - 3 * 60000).toISOString();
    status.mockResolvedValue({ ok: true, connected: true, lastUsedAt: at, client: "Claude", keys: 1, reachable: true });
    wrap();
    await waitFor(() => expect(screen.getByTestId("mcp-status-badge-text").textContent).toBe("MCP подключён · Claude · 3 мин назад"));
    fireEvent.click(screen.getByTestId("mcp-status-badge-check"));
    await waitFor(() => expect(status).toHaveBeenLastCalledWith({ data: { live: true } }));
  });
});
