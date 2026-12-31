import { describe, expect, it } from "vitest";
import { aiCatalogJson, handleWellKnown, mcpServerCardJson, MCP_REGISTRY_AUTH } from "@/lib/mcp-oauth.server";

const get = (path: string) => handleWellKnown(new Request("https://xreels.one" + path));

describe("обнаружение MCP-сервера xReels", () => {
  it("отдаёт ключ проверки домена для реестра MCP", async () => {
    const res = get("/.well-known/mcp-registry-auth");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect((await res.text()).trim()).toBe(MCP_REGISTRY_AUTH);
    expect(MCP_REGISTRY_AUTH).toMatch(/^v=MCPv1; k=ed25519; p=[A-Za-z0-9+/]{43}=$/);
  });

  it("отдаёт каталог ai-catalog.json со ссылкой на карточку сервера", async () => {
    const res = get("/.well-known/ai-catalog.json");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.specVersion).toBe("1.0");
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].type).toBe("application/mcp-server-card+json");
    expect(body.entries[0].url).toBe("https://xreels.one/.well-known/mcp/server-card.json");
    expect(aiCatalogJson().entries[0].identifier).toBe("urn:air:xreels.one:mcp:xreels");
  });

  it("отдаёт карточку MCP-сервера", async () => {
    const res = get("/.well-known/mcp/server-card.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/mcp-server-card+json");
    const card = mcpServerCardJson();
    expect(card.name).toBe("one.xreels/xreels");
    expect(card.description.length).toBeLessThanOrEqual(100);
    expect(card.remotes[0]).toMatchObject({ type: "streamable-http", url: "https://xreels.one/mcp" });
  });

  it("прежние адреса discovery работают, неизвестные дают 404", () => {
    expect(get("/.well-known/mcp.json").status).toBe(200);
    expect(get("/.well-known/oauth-protected-resource").status).toBe(200);
    expect(get("/.well-known/unknown").status).toBe(404);
  });
});
