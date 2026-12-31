import { describe, expect, it } from "vitest";
import { handleMcpRequest, refusalText, toolList, MCP_TOOLS, TOOL_DISABLED_TEXT, ACTIONS_OFF_TEXT, actionBlocked, writeToolsEnabled } from "@/lib/mcp.server";
import { isExpired, normalizeScopes } from "@/lib/mcp-scopes";
import { apiKeyPrefix, bearerApiKey, generateApiKey, hashApiKey, looksLikeApiKey, PLANS_URL } from "@/lib/api-keys";
import { DEMO_LIMIT_MESSAGE } from "@/lib/demo-limit";

const okAuth = async () => ({ ok: true as const, userId: "u1" });
const scope = async (userId: string) => ({ supabase: {} as never, userId });
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://xreels.one/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer xr_test", ...headers },
    body: JSON.stringify(body),
  });

describe("api keys", () => {
  it("generates xr_ keys with 256 bits, stable sha-256 hash and short prefix", async () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a).not.toBe(b);
    expect(looksLikeApiKey(a)).toBe(true);
    expect(apiKeyPrefix(a)).toHaveLength(10);
    const h = await hashApiKey(a);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashApiKey(a)).toBe(h);
    expect(h).not.toContain(a.slice(3));
  });

  it("reads only Bearer xr_ keys from Authorization", () => {
    const k = generateApiKey();
    expect(bearerApiKey(`Bearer ${k}`)).toBe(k);
    expect(bearerApiKey(`bearer ${k}`)).toBe(k);
    expect(bearerApiKey(k)).toBeNull();
    expect(bearerApiKey("Bearer eyJhbGciOi.x.y")).toBeNull();
    expect(bearerApiKey(null)).toBeNull();
  });
});

describe("mcp server", () => {
  it("401 with WWW-Authenticate when the key is missing or revoked", async () => {
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 1, method: "tools/list" }), {
      auth: async () => ({ ok: false, status: 401 }),
      scope,
    });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/^Bearer/);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain("API-ключ");
  });

  it("429 with Retry-After when the key is over the rate limit", async () => {
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 1, method: "ping" }), {
      auth: async () => ({ ok: false, status: 429 }),
      scope,
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
  });

  it("initialize, notifications and tools/list", async () => {
    const init = await handleMcpRequest(
      post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }),
      { auth: okAuth, scope },
    );
    const initBody = (await init.json()) as { result: { protocolVersion: string; serverInfo: { name: string }; capabilities: { tools: unknown } } };
    expect(initBody.result.protocolVersion).toBe("2025-06-18");
    expect(initBody.result.serverInfo.name).toBe("xreels");
    expect(initBody.result.capabilities.tools).toBeTruthy();

    const note = await handleMcpRequest(post({ jsonrpc: "2.0", method: "notifications/initialized" }), { auth: okAuth, scope });
    expect(note.status).toBe(202);

    const list = await handleMcpRequest(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), { auth: okAuth, scope });
    const names = ((await list.json()) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
    expect(names).toEqual([
      "get_profile",
      "list_backings",
      "list_library",
      "get_calendar",
      "start_reel_build",
      "get_build_status",
      "generate_hooks",
      "get_niche",
      "generate_media",
      "get_media_status",
      "upload_media",
      "import_carousel",
      "schedule_carousel",
      "schedule_reel",
      "import_reel",
      "unschedule_reel",
      "list_voices",
      "clone_voice",
      "delete_voice",
      "estimate_voiceover",
      "generate_voiceover",
      "cancel_reel",
    ]);
  });

  it("unknown method and bad arguments are errors, GET is 405", async () => {
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 3, method: "nope" }), { auth: okAuth, scope });
    expect(((await res.json()) as { error: { code: number } }).error.code).toBe(-32601);
    const bad = await handleMcpRequest(
      post({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_build_status", arguments: { batchId: "x" } } }),
      { auth: okAuth, scope },
    );
    const badBody = (await bad.json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(badBody.result.isError).toBe(true);
    expect(badBody.result.content[0]!.text).toContain("Неверные параметры");
    const get = await handleMcpRequest(new Request("https://xreels.one/mcp", { headers: { authorization: "Bearer x" } }), { auth: okAuth, scope });
    expect(get.status).toBe(405);
  });

  it("plan refusals point to the plans page, in Russian, with a short dash only", () => {
    const text = refusalText(DEMO_LIMIT_MESSAGE);
    expect(text).toContain(PLANS_URL);
    expect(text).toContain("подписк");
    expect(refusalText("Доступно с подпиской")).toContain(PLANS_URL);
    expect(refusalText("Сеть недоступна")).not.toContain(PLANS_URL);
    for (const t of toolList()) {
      expect(t.description).not.toContain("—");
      expect(t.inputSchema).toHaveProperty("type", "object");
    }
    expect(MCP_TOOLS.filter((t) => t.readOnly).map((t) => t.name)).toEqual([
      "get_profile",
      "list_backings",
      "list_library",
      "get_calendar",
      "get_build_status",
      "get_niche",
      "get_media_status",
      "list_voices",
      "estimate_voiceover",
    ]);
  });
});

describe("права ключа и выключенные действия", () => {
  const readOnly = {
    profile: { read: true, write: false },
    niche: { read: false, write: false },
    workshop: { read: false, write: false },
    content: { read: true, write: false },
    plan: { read: false, write: false },
    stats: { read: false, write: false },
    chat: { read: false, write: false },
  };
  const scopedAuth = async () => ({ ok: true as const, userId: "u1", scopes: readOnly });
  const call = (name: string, args: unknown = {}) =>
    post({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name, arguments: args } });

  it("tools/list показывает только инструменты разделов ключа", async () => {
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), { auth: scopedAuth, scope });
    const names = ((await res.json()) as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
    expect(names).toEqual(["get_profile", "list_library", "get_media_status", "list_voices", "estimate_voiceover"]);
  });

  it("инструмент чужого раздела - отказ с подсказкой", async () => {
    const res = await handleMcpRequest(call("get_calendar"), { auth: scopedAuth, scope });
    const body = (await res.json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0]!.text).toContain("«Медиаплан и публикации»");
  });

  it("переключатель «Действия» у ключа: без него действия отвечают отказом, с ним проходят проверку прав", async () => {
    expect(writeToolsEnabled()).toBe(true);
    const on = async () => ({ ok: true as const, userId: "u1", actionsEnabled: true });
    const off = async () => ({ ok: true as const, userId: "u1", actionsEnabled: false });
    for (const name of ["start_reel_build", "generate_hooks"]) {
      const res = await handleMcpRequest(call(name, { backings: ["a.mp4"] }), { auth: off, scope });
      const body = (await res.json()) as { result: { isError: boolean; content: { text: string }[] } };
      expect(body.result.isError).toBe(true);
      expect(body.result.content[0]!.text).toBe(ACTIONS_OFF_TEXT);
    }
    // С действиями и правом записи: неверные аргументы - до самой сборки дело не доходит.
    const bad = await handleMcpRequest(call("start_reel_build", { backings: [] }), { auth: on, scope });
    const badBody = (await bad.json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(badBody.result.content[0]!.text).toContain("Неверные параметры");
    // Действия включены, но права записи на «Цех и сценарии» нет - отказ по правам.
    const noWrite = async () => ({ ok: true as const, userId: "u1", scopes: readOnly, actionsEnabled: true });
    const nw = await handleMcpRequest(call("start_reel_build", { backings: [] }), { auth: noWrite, scope });
    expect(((await nw.json()) as { result: { content: { text: string }[] } }).result.content[0]!.text).toContain("нет права на запись");
    // schedule_reel больше не заглушка: без параметров отвечает ошибкой параметров, а не «выключен».
    {
      const res = await handleMcpRequest(call("schedule_reel"), { auth: on, scope });
      const text = ((await res.json()) as { result: { content: { text: string }[] } }).result.content[0]!.text;
      expect(text).not.toBe(TOOL_DISABLED_TEXT);
      expect(text).toContain("Неверные параметры");
    }
    expect(toolList().find((t) => t.name === "start_reel_build")!.description).toContain("Сейчас выключен");
    expect(toolList(undefined, true).find((t) => t.name === "start_reel_build")!.description).not.toContain("выключен");
    expect(toolList(undefined, true).find((t) => t.name === "get_profile")!.description).not.toContain("выключен");
  });

  it("флаг MCP_WRITE_TOOLS_ENABLED - только аварийный выключатель при явном false", () => {
    const prev = process.env["MCP_WRITE_TOOLS_ENABLED"];
    try {
      delete process.env["MCP_WRITE_TOOLS_ENABLED"];
      expect(writeToolsEnabled()).toBe(true);
      process.env["MCP_WRITE_TOOLS_ENABLED"] = "true";
      expect(writeToolsEnabled()).toBe(true);
      process.env["MCP_WRITE_TOOLS_ENABLED"] = "false";
      expect(writeToolsEnabled()).toBe(false);
      expect(actionBlocked({ readOnly: false }, true)).toBe(TOOL_DISABLED_TEXT);
    } finally {
      if (prev === undefined) delete process.env["MCP_WRITE_TOOLS_ENABLED"];
      else process.env["MCP_WRITE_TOOLS_ENABLED"] = prev;
    }
  });

  it("scopes: нормализация, запись включает чтение, старые ключи - полный доступ", () => {
    expect(normalizeScopes(null).chat).toEqual({ read: true, write: true });
    const n = normalizeScopes({ niche: { write: true }, bogus: { read: true } });
    expect(n.niche).toEqual({ read: true, write: true });
    expect(n.profile).toEqual({ read: false, write: false });
    expect(Object.keys(n)).not.toContain("bogus");
    expect(isExpired("2000-01-01T00:00:00Z")).toBe(true);
    expect(isExpired(null)).toBe(false);
  });
});
