import { describe, expect, it } from "vitest";
import { clientFromOauth, initializeClientInfo, resolveMcpClient } from "@/lib/mcp-client-detect";

describe("определение клиента MCP", () => {
  it("OAuth: по redirect_uri", () => {
    expect(clientFromOauth({ client_name: "Grok", redirect_uris: ["https://grok.com/connectors-oauth-exchange-code/"] })).toBe("grok");
    expect(clientFromOauth({ client_name: "", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] })).toBe("claude");
    expect(clientFromOauth({ client_name: "", redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"] })).toBe("chatgpt");
  });

  it("OAuth: redirect важнее имени; Claude Code по имени", () => {
    expect(clientFromOauth({ client_name: "Claude", redirect_uris: ["https://grok.com/x"] })).toBe("grok");
    expect(clientFromOauth({ client_name: "Claude Code", redirect_uris: ["http://localhost:3118/callback"] })).toBe("claudecode");
    expect(clientFromOauth({ client_name: "My app", redirect_uris: ["https://example.com/cb"] })).toBeNull();
  });

  it("initialize clientInfo и User-Agent", () => {
    const body = { jsonrpc: "2.0", id: 1, method: "initialize", params: { clientInfo: { name: "claude-code", version: "2" } } };
    expect(initializeClientInfo(body)).toBe("claude-code");
    expect(resolveMcpClient({ clientInfoName: "claude-code" })).toEqual({ client: "claudecode", by: "clientInfo" });
    expect(resolveMcpClient({ userAgent: "Grok-Connectors/1.0" })).toEqual({ client: "grok", by: "user-agent" });
    expect(resolveMcpClient({ userAgent: "curl/8.0" })).toBeNull();
  });

  it("неизвестный клиент не делает подключённой ни одну вкладку", () => {
    expect(resolveMcpClient({ oauth: { client_name: "Something", redirect_uris: [] }, userAgent: "node" })).toBeNull();
  });
});
