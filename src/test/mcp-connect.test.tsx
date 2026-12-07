import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";

const list = vi.fn();
const create = vi.fn();
const revoke = vi.fn();
vi.mock("@/lib/api-keys.functions", () => ({
  listApiKeys: (...a: unknown[]) => list(...a),
  createApiKey: (...a: unknown[]) => create(...a),
  revokeApiKey: (...a: unknown[]) => revoke(...a),
}));

import { McpConnect, mcpSnippet } from "@/components/cabinet/McpConnect";

afterEach(() => {
  cleanup();
  list.mockReset();
  create.mockReset();
  revoke.mockReset();
});

const wrap = () => render(<LangProvider initialLang="ru" initialSource="saved"><McpConnect /></LangProvider>);
const item = { id: "11111111-1111-4111-8111-111111111111", name: "Ноутбук", prefix: "xr_AbCdEfG", createdAt: "2026-12-07T10:00:00Z", lastUsedAt: null };

describe("«Подключить MCP»", () => {
  it("card: URL, tabs, 3 steps, any client line, no long dash", async () => {
    list.mockResolvedValue({ ok: true, keys: [item] });
    wrap();
    expect(screen.getByRole("heading", { name: "Подключить MCP" })).toBeTruthy();
    expect(screen.getByTestId("mcp-url").textContent).toBe("https://xreels.one/mcp");
    expect(screen.getByTestId("mcp-any-client").textContent).toBe("Подойдёт любой MCP-совместимый клиент.");
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByTestId("mcp-steps").querySelectorAll(":scope > li")).toHaveLength(3);
    fireEvent.click(screen.getByTestId("mcp-tab-vscode"));
    expect(screen.getByTestId("mcp-snippet").textContent).toContain('"type": "http"');
    await waitFor(() => expect(screen.getAllByTestId("api-key-item")).toHaveLength(1));
    expect(document.body.textContent).not.toContain("—");
    expect(document.body.textContent).not.toMatch(/(^|[^а-яё])вы([^а-яё]|$)/i);
  });

  it("creates a key, shows it once, revokes from the list", async () => {
    list.mockResolvedValue({ ok: true, keys: [] });
    create.mockResolvedValue({ ok: true, key: "xr_" + "a".repeat(43), item });
    revoke.mockResolvedValue({ ok: true });
    wrap();
    await waitFor(() => expect(screen.getByText("Ключей пока нет.")).toBeTruthy());
    fireEvent.click(screen.getByTestId("mcp-create-key"));
    await waitFor(() => expect(screen.getByTestId("api-key-value").textContent).toBe("xr_" + "a".repeat(43)));
    expect(screen.getByTestId("mcp-snippet").textContent).toContain("Bearer xr_");
    fireEvent.click(screen.getByText("Готово, я сохранил"));
    expect(screen.queryByTestId("api-key-value")).toBeNull();
    fireEvent.click(screen.getByTestId("api-key-revoke"));
    fireEvent.click(screen.getByTestId("api-key-revoke-yes"));
    await waitFor(() => expect(screen.queryAllByTestId("api-key-item")).toHaveLength(0));
    expect(revoke).toHaveBeenCalledWith({ data: { id: item.id } });
  });

  it("snippets use the server URL and the key placeholder", () => {
    expect(mcpSnippet("claude", "K")).toBe('claude mcp add --transport http xreels https://xreels.one/mcp --header "Authorization: Bearer K"');
    expect(mcpSnippet("other", "K")).toContain('"Authorization": "Bearer K"');
  });
});
