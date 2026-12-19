import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";

const list = vi.fn();
const create = vi.fn();
const revoke = vi.fn();
const setActions = vi.fn();
vi.mock("@/lib/api-keys.functions", () => ({
  listApiKeys: (...a: unknown[]) => list(...a),
  createApiKey: (...a: unknown[]) => create(...a),
  revokeApiKey: (...a: unknown[]) => revoke(...a),
  setApiKeyActions: (...a: unknown[]) => setActions(...a),
}));

const mcpStatus = vi.fn();
vi.mock("@/lib/mcp-status.functions", () => ({ getMcpStatus: (...a: unknown[]) => mcpStatus(...a) }));

import { McpConnect, cursorConfig, mcpSnippet } from "@/components/cabinet/McpConnect";

beforeEach(() => {
  cleanup();
  list.mockReset();
  create.mockReset();
  revoke.mockReset();
  setActions.mockReset();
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
    expect(screen.getAllByRole("tab").map((t) => t.querySelector("span span")?.textContent)).toEqual(["Grok", "Claude", "ChatGPT", "Claude Code и Cursor"]);
    // По умолчанию открыт Grok.
    expect(screen.getByTestId("mcp-tab-grok").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByTestId("mcp-tab-claude"));
    // Claude: 3 карточки, URL, ссылка на коннекторы, жёлтая кнопка.
    expect(stepTitles()).toEqual([
      "Возьми адрес сервера",
      "Добавь коннектор в Claude",
      "Разреши доступ в окне xReels",
    ]);
    expect(screen.getByTestId("mcp-url").textContent).toBe("https://xreels.fun/mcp");
    expect(screen.getByTestId("mcp-open-client").getAttribute("href")).toBe("https://claude.ai/settings/connectors");
    expect(screen.getByTestId("mcp-open-client").textContent).toBe("Открыть настройки Claude");
    expect(screen.getByTestId("mcp-create-key").textContent).toBe("Создать ключ для Claude");
    // ChatGPT
    fireEvent.click(screen.getByTestId("mcp-tab-chatgpt"));
    expect(stepTitles()).toEqual(["Возьми адрес сервера", "Заведи свой MCP-сервер в ChatGPT", "Подтверди вход ключом"]);
    expect(screen.getByTestId("mcp-open-client").textContent).toBe("Открыть настройки ChatGPT");
    // Claude Code: 2 карточки и команда
    fireEvent.click(screen.getByTestId("mcp-tab-claudecode"));
    expect(stepTitles()).toEqual(["Создай ключ", "Claude Code: запусти команду в терминале", "Cursor: добавь сервер в mcp.json"]);
    expect(screen.getByTestId("mcp-snippet").textContent).toBe(mcpSnippet("ТВОЙ_КЛЮЧ"));
    expect(screen.getByTestId("mcp-cursor-json").textContent).toBe(cursorConfig("ТВОЙ_КЛЮЧ"));
    expect(JSON.parse(cursorConfig("K")).mcpServers.xreels).toEqual({ url: "https://xreels.fun/mcp", headers: { Authorization: "Bearer K" } });
    // Grok
    fireEvent.click(screen.getByTestId("mcp-tab-grok"));
    // Поля по одному, в порядке формы Grok; «Заголовки» пустые - вход через окно xReels.
    expect(stepTitles()).toEqual([
      "Открой Connect Apps - Добавить сервер MCP",
      "«Название» - xreels",
      "«URL сервера» - https://xreels.fun/mcp",
      "«Заголовки» оставь пустыми",
      "Нажми «Сохранить» и войди в xReels",
    ]);
    expect(screen.getByTestId("mcp-open-client").getAttribute("href")).toBe("https://grok.com/connectors");
    expect((screen.getByTestId("mcp-grok-name") as HTMLInputElement).value).toBe("xreels");
    expect((screen.getByTestId("mcp-grok-url") as HTMLInputElement).value).toBe("https://xreels.fun/mcp");
    expect(screen.getByTestId("mcp-grok-headers").textContent).toContain("Заголовки");
    expect(screen.getByTestId("mcp-grok-empty").textContent).toBe("Пусто - так и должно быть");
    // Ключ в заголовке - только в свёрнутом «Другой способ - с ключом», подписи как в Grok, поля не переставлены.
    const alt = screen.getByTestId("mcp-grok-alt") as HTMLDetailsElement;
    expect(alt.open).toBe(false);
    expect(alt.querySelector("summary")?.textContent).toBe("Другой способ - с ключом");
    const form = screen.getByTestId("mcp-grok-form");
    expect([...form.querySelectorAll("label > span:first-child")].map((e) => e.textContent)).toEqual(["Ключ", "Значение"]);
    expect((screen.getByTestId("mcp-grok-key") as HTMLInputElement).value).toBe("Authorization");
    expect((screen.getByTestId("mcp-grok-value") as HTMLInputElement).value).toBe("Bearer ТВОЙ_КЛЮЧ");
    expect(screen.getByTestId("mcp-grok-alt-note").textContent).toContain("«Ключ» - это имя заголовка, не твой ключ.");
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
    fireEvent.click(screen.getByTestId("mcp-tab-claude"));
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
    expect(mcpSnippet("K")).toBe('claude mcp add --transport http xreels https://xreels.fun/mcp --header "Authorization: Bearer K"');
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
    expect((screen.getByTestId("mcp-grok-name") as HTMLInputElement).value).toBe("xreels");
    fireEvent.click(screen.getByTestId("mcp-tab-claude"));
    expect(screen.getByTestId("mcp-create-key")).toBeTruthy();
  });
});

describe("окно «Создать ключ»", () => {
  it("права по разделам, срок, ключ один раз над списком", async () => {
    list.mockResolvedValue({ ok: true, keys: [] });
    const scoped = {
      ...item,
      expiresAt: "2027-01-10T10:00:00Z",
      scopes: {
        profile: { read: true, write: false },
        niche: { read: true, write: true },
        workshop: { read: false, write: false },
        content: { read: false, write: false },
        plan: { read: false, write: false },
        stats: { read: false, write: false },
        chat: { read: false, write: false },
      },
    };
    create.mockResolvedValue({ ok: true, key: "xr_" + "d".repeat(43), item: scoped });
    wrap();
    await waitFor(() => expect(screen.getByText("Ключей пока нет.")).toBeTruthy());
    expect(screen.getByTestId("mcp-write-off").textContent).toContain("переключатель «Действия»");
    fireEvent.click(screen.getByTestId("api-key-create"));
    const dialog = await screen.findByTestId("api-key-dialog");
    expect(dialog.querySelectorAll("[data-testid^=scope-][data-testid$=-read]")).toHaveLength(7);
    expect(screen.getByTestId("scope-profile-read").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("scope-profile-write").getAttribute("aria-pressed")).toBe("false");
    fireEvent.change(screen.getByTestId("api-key-name"), { target: { value: "Grok" } });
    for (const a of ["workshop", "content", "plan", "stats", "chat"]) fireEvent.click(screen.getByTestId(`scope-${a}-read`));
    fireEvent.click(screen.getByTestId("scope-niche-write"));
    fireEvent.click(screen.getByTestId("expiry-30"));
    fireEvent.click(screen.getByTestId("api-key-dialog-create"));
    await waitFor(() => expect(create).toHaveBeenCalled());
    const arg = create.mock.calls[0]![0] as { data: { name: string; scopes: Record<string, { read: boolean; write: boolean }>; expiresInDays: number } };
    expect(arg.data.name).toBe("Grok");
    expect(arg.data.expiresInDays).toBe(30);
    expect(arg.data.scopes["niche"]).toEqual({ read: true, write: true });
    expect(arg.data.scopes["workshop"]).toEqual({ read: false, write: false });
    await waitFor(() => expect(screen.getByTestId("api-key-list-value").textContent).toBe("xr_" + "d".repeat(43)));
    expect(screen.getByTestId("api-key-scopes-text").textContent).toBe("Доступ: Профиль и память: чтение, Ниша: чтение и запись");
    expect(screen.getByTestId("api-key-expiry").textContent).toContain("Действует до");
    fireEvent.click(screen.getByText("Готово, я сохранил"));
    expect(screen.queryByTestId("api-key-list-value")).toBeNull();
    expect(document.body.textContent).not.toContain("—");
  });

  it("без разделов создать нельзя", async () => {
    list.mockResolvedValue({ ok: true, keys: [] });
    wrap();
    fireEvent.click(screen.getByTestId("api-key-create"));
    await screen.findByTestId("api-key-dialog");
    for (const a of ["profile", "niche", "workshop", "content", "plan", "stats", "chat"]) fireEvent.click(screen.getByTestId(`scope-${a}-read`));
    expect((screen.getByTestId("api-key-dialog-create") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Включи хотя бы один раздел.")).toBeTruthy();
  });
});

describe("переключатель «Действия» в списке ключей", () => {
  it("новый ключ без действий, переключение сохраняется на сервере, ошибка возвращает назад", async () => {
    list.mockResolvedValue({ ok: true, keys: [{ ...item, actionsEnabled: false }] });
    setActions.mockResolvedValue({ ok: true });
    wrap();
    await waitFor(() => expect(screen.getAllByTestId("api-key-item")).toHaveLength(1));
    const sw = screen.getByTestId("api-key-actions");
    expect(sw.getAttribute("role")).toBe("switch");
    expect(sw.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(sw);
    await waitFor(() => expect(setActions).toHaveBeenCalledWith({ data: { id: item.id, enabled: true } }));
    expect(screen.getByTestId("api-key-actions").getAttribute("aria-checked")).toBe("true");
    setActions.mockResolvedValue({ ok: false, error: "Не получилось сохранить переключатель «Действия». Попробуй ещё раз." });
    fireEvent.click(screen.getByTestId("api-key-actions"));
    await waitFor(() => expect(screen.getByTestId("api-key-actions").getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("alert").textContent).toContain("Действия");
  });
});
