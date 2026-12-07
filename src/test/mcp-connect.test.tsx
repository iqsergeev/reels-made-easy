import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

const mcpStatus = vi.fn();
vi.mock("@/lib/mcp-status.functions", () => ({ getMcpStatus: (...a: unknown[]) => mcpStatus(...a) }));

import { McpConnect, mcpSnippet } from "@/components/cabinet/McpConnect";

beforeEach(() => {
  cleanup();
  list.mockReset();
  create.mockReset();
  revoke.mockReset();
  mcpStatus.mockReset();
  mcpStatus.mockResolvedValue({ ok: true, connected: false, lastUsedAt: null, client: null, keys: 0, reachable: null, clients: {} });
});

const wrap = () => render(<LangProvider initialLang="ru" initialSource="saved"><McpConnect /></LangProvider>);
const item = { id: "11111111-1111-4111-8111-111111111111", name: "Ноутбук", prefix: "xr_AbCdEfG", createdAt: "2026-12-07T10:00:00Z", lastUsedAt: null };
const stepTitles = () => screen.getAllByTestId("mcp-step").map((li) => li.querySelector("p")?.textContent);

describe("«Подключить MCP»", () => {
  it("header, 4 services and the step timeline", async () => {
    list.mockResolvedValue({ ok: true, keys: [item] });
    wrap();
    expect(screen.getByRole("heading", { name: "Подключи к xReels свою нейросетку" })).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.querySelector("span span")?.textContent)).toEqual(["Claude", "ChatGPT", "Claude Code", "Grok"]);
    // Claude: 3 карточки, URL, ссылка на коннекторы, жёлтая кнопка.
    expect(stepTitles()).toEqual([
      "Возьми адрес сервера",
      "Добавь коннектор в Claude",
      "Разреши доступ в окне xReels",
    ]);
    expect(screen.getByTestId("mcp-url").textContent).toBe("https://xreels.one/mcp");
    expect(screen.getByTestId("mcp-open-client").getAttribute("href")).toBe("https://claude.ai/settings/connectors");
    expect(screen.getByTestId("mcp-open-client").textContent).toBe("Открыть настройки Claude");
    expect(screen.getByTestId("mcp-create-key").textContent).toBe("Создать ключ для Claude");
    // ChatGPT
    fireEvent.click(screen.getByTestId("mcp-tab-chatgpt"));
    expect(stepTitles()).toEqual(["Возьми адрес сервера", "Заведи свой MCP-сервер в ChatGPT", "Подтверди вход ключом"]);
    expect(screen.getByTestId("mcp-open-client").textContent).toBe("Открыть настройки ChatGPT");
    // Claude Code: 2 карточки и команда
    fireEvent.click(screen.getByTestId("mcp-tab-claudecode"));
    expect(stepTitles()).toEqual(["Создай ключ", "Запусти команду в терминале"]);
    expect(screen.getByTestId("mcp-snippet").textContent).toBe(mcpSnippet("ТВОЙ_КЛЮЧ"));
    // Grok
    fireEvent.click(screen.getByTestId("mcp-tab-grok"));
    expect(stepTitles()).toEqual(["Открой Connect Apps - Добавить сервер MCP", "Перенеси поля в форму", "Сохрани сервер"]);
    expect(screen.getByTestId("mcp-open-client").getAttribute("href")).toBe("https://grok.com/connectors");
    const form = screen.getByTestId("mcp-grok-form");
    expect([...form.querySelectorAll("label > span:first-child, p")].map((e) => e.textContent)).toEqual([
      "Название",
      "URL сервера",
      "Заголовки",
      "Ключ",
      "Значение",
    ]);
    expect((screen.getByTestId("mcp-grok-name") as HTMLInputElement).value).toBe("xreels");
    expect((screen.getByTestId("mcp-grok-url") as HTMLInputElement).value).toBe("https://xreels.one/mcp");
    expect((screen.getByTestId("mcp-grok-key") as HTMLInputElement).value).toBe("Authorization");
    expect((screen.getByTestId("mcp-grok-value") as HTMLInputElement).value).toBe("Bearer ТВОЙ_КЛЮЧ");
    expect(screen.getByTestId("mcp-create-key").textContent).toBe("Создать ключ для Grok");
    expect(screen.getByTestId("mcp-any-client").textContent).toContain("Другой клиент с поддержкой MCP тоже подойдёт");
    await waitFor(() => expect(screen.getAllByTestId("api-key-item")).toHaveLength(1));
    expect(document.body.textContent).not.toContain("—");
    expect(document.body.textContent).not.toMatch(/(^|[^а-яё])вы([^а-яё]|$)/i);
  });

  it("main button creates a key, shows it once, revokes from the list", async () => {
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

  it("Grok: the new key goes straight into «Значение»", async () => {
    list.mockResolvedValue({ ok: true, keys: [] });
    create.mockResolvedValue({ ok: true, key: "xr_" + "g".repeat(43), item });
    wrap();
    fireEvent.click(screen.getByTestId("mcp-tab-grok"));
    fireEvent.click(screen.getByTestId("mcp-create-key"));
    await waitFor(() => expect((screen.getByTestId("mcp-grok-value") as HTMLInputElement).value).toBe("Bearer xr_" + "g".repeat(43)));
    expect(screen.queryByTestId("mcp-create-key")).toBeNull();
    fireEvent.click(screen.getByText("Готово, я сохранил"));
    expect((screen.getByTestId("mcp-grok-value") as HTMLInputElement).value).toBe("Bearer ТВОЙ_КЛЮЧ");
  });

  it("статус свой у каждого клиента: Grok подключён, Claude и остальные - нет", async () => {
    const fiveMin = new Date(Date.now() - 5 * 60000).toISOString();
    // Ключ использовался - но статус вкладки берётся только из обращений этого клиента.
    list.mockResolvedValue({ ok: true, keys: [{ ...item, lastUsedAt: fiveMin }] });
    mcpStatus.mockResolvedValue({ ok: true, connected: true, lastUsedAt: fiveMin, client: "Grok", keys: 1, reachable: null, clients: { grok: fiveMin } });
    wrap();
    await waitFor(() => expect(screen.getAllByTestId("api-key-item")).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("mcp-status-text").textContent).toBe("Не подключено - ещё не было запросов от этого клиента"));
    fireEvent.click(screen.getByTestId("mcp-tab-grok"));
    await waitFor(() => expect(screen.getByTestId("mcp-status-text").textContent).toBe("Подключено - последний запрос 5 мин назад"));
    expect(screen.getByTestId("mcp-try").textContent).toContain("Проверь в Grok: напиши «Покажи мой профиль xReels»");
    for (const id of ["chatgpt", "claudecode", "claude"]) {
      fireEvent.click(screen.getByTestId(`mcp-tab-${id}`));
      expect(screen.getByTestId("mcp-status-text").textContent).toBe("Не подключено - ещё не было запросов от этого клиента");
    }
    fireEvent.click(screen.getByTestId("mcp-check"));
    await waitFor(() => expect(mcpStatus.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it("Claude Code command uses the server URL and the key", () => {
    expect(mcpSnippet("K")).toBe('claude mcp add --transport http xreels https://xreels.one/mcp --header "Authorization: Bearer K"');
  });
});

describe("кнопки подключения в шагах", () => {
  it("подключённый Grok - без кнопки создания ключа и ссылки «Открыть Grok»; неподключённые - с кнопками", async () => {
    const fiveMin = new Date(Date.now() - 5 * 60000).toISOString();
    list.mockResolvedValue({ ok: true, keys: [{ ...item, lastUsedAt: fiveMin }] });
    mcpStatus.mockResolvedValue({ ok: true, connected: true, lastUsedAt: fiveMin, client: "Grok", keys: 1, reachable: null, clients: { grok: fiveMin } });
    wrap();
    await waitFor(() => expect(screen.getAllByTestId("api-key-item")).toHaveLength(1));
    for (const id of ["claude", "chatgpt"]) {
      fireEvent.click(screen.getByTestId(`mcp-tab-${id}`));
      expect(screen.getByTestId("mcp-create-key")).toBeTruthy();
      expect(screen.getByTestId("mcp-open-client")).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId("mcp-tab-grok"));
    await waitFor(() => expect(screen.getByTestId("mcp-status-text").textContent).toContain("Подключено"));
    expect(screen.queryByTestId("mcp-create-key")).toBeNull();
    expect(screen.queryByTestId("mcp-open-client")).toBeNull();
    expect(screen.getByTestId("mcp-grok-form")).toBeTruthy();
    fireEvent.click(screen.getByTestId("mcp-tab-claude"));
    expect(screen.getByTestId("mcp-create-key")).toBeTruthy();
  });
});
