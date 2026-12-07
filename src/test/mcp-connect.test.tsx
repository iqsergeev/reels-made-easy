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
const stepTitles = () => screen.getAllByTestId("mcp-step").map((li) => li.querySelector("p")?.textContent);

describe("«Подключить MCP»", () => {
  it("hero, 4 client tabs and the template steps", async () => {
    list.mockResolvedValue({ ok: true, keys: [item] });
    wrap();
    expect(screen.getByRole("heading", { name: "xReels MCP для любого ИИ" })).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Claude", "ChatGPT", "Claude Code", "Grok"]);
    // Claude: 3 карточки, URL, ссылка на коннекторы, жёлтая кнопка.
    expect(stepTitles()).toEqual([
      "Скопируй URL коннектора xReels",
      "Открой Claude - Настройки - Коннекторы - Добавить свой коннектор",
      "Нажми Add и следуй инструкции",
    ]);
    expect(screen.getByTestId("mcp-url").textContent).toBe("https://xreels.one/mcp");
    expect(screen.getByTestId("mcp-open-client").getAttribute("href")).toBe("https://claude.ai/settings/connectors");
    expect(screen.getByTestId("mcp-open-client").textContent).toBe("Добавить коннектор");
    expect(screen.getByTestId("mcp-create-key").textContent).toBe("Создать API-ключ");
    // ChatGPT
    fireEvent.click(screen.getByTestId("mcp-tab-chatgpt"));
    expect(stepTitles()).toEqual(["Скопируй URL коннектора xReels", "Добавь xReels в разделе коннекторов", "Подключи и вставь API-ключ"]);
    expect(screen.getByTestId("mcp-open-client").textContent).toBe("Добавить плагин");
    // Claude Code: 2 карточки и команда
    fireEvent.click(screen.getByTestId("mcp-tab-claudecode"));
    expect(stepTitles()).toEqual(["Выполни команду в терминале", "Создай API-ключ и начни"]);
    expect(screen.getByTestId("mcp-snippet").textContent).toBe(mcpSnippet("ТВОЙ_КЛЮЧ"));
    // Grok
    fireEvent.click(screen.getByTestId("mcp-tab-grok"));
    expect(screen.getAllByTestId("mcp-step")).toHaveLength(3);
    expect(screen.getByTestId("mcp-open-client").getAttribute("href")).toBe("https://grok.com/connectors");
    expect(screen.getByTestId("mcp-any-client").textContent).toBe("Подойдёт и любой другой MCP-совместимый клиент");
    await waitFor(() => expect(screen.getAllByTestId("api-key-item")).toHaveLength(1));
    expect(document.body.textContent).not.toContain("—");
    expect(document.body.textContent).not.toMatch(/(^|[^а-яё])вы([^а-яё]|$)/i);
  });

  it("yellow button creates a key, shows it once, revokes from the list", async () => {
    list.mockResolvedValue({ ok: true, keys: [] });
    create.mockResolvedValue({ ok: true, key: "xr_" + "a".repeat(43), item });
    revoke.mockResolvedValue({ ok: true });
    wrap();
    await waitFor(() => expect(screen.getByText("Ключей пока нет.")).toBeTruthy());
    fireEvent.click(screen.getByTestId("mcp-tab-claudecode"));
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

  it("Claude Code command uses the server URL and the key", () => {
    expect(mcpSnippet("K")).toBe('claude mcp add --transport http xreels https://xreels.one/mcp --header "Authorization: Bearer K"');
  });
});
