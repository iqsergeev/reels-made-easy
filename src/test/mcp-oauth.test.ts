import { describe, expect, it } from "vitest";
import {
  authorizationServerMetadata,
  authorizeParamsProblem,
  isAllowedRedirectUri,
  pkceS256,
  protectedResourceMetadata,
  readAuthorizeParams,
  redirectUriMatches,
  redirectWith,
  verifyPkce,
  wwwAuthenticate,
} from "@/lib/mcp-oauth";
import { bearerAccessToken } from "@/lib/api-keys";
import { handleWellKnown } from "@/lib/mcp-oauth.server";
import { handleMcpRequest } from "@/lib/mcp.server";

describe("MCP OAuth", () => {
  it("PKCE S256 matches RFC 7636 example", async () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    expect(await pkceS256(verifier)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(await verifyPkce(verifier, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(true);
    expect(await verifyPkce("short", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")).toBe(false);
  });

  it("redirect URIs: https or localhost, loopback port may differ", () => {
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:3333/callback")).toBe(true);
    expect(isAllowedRedirectUri("http://evil.example/cb")).toBe(false);
    expect(isAllowedRedirectUri("javascript:alert(1)")).toBe(false);
    expect(redirectUriMatches(["http://localhost:1/cb"], "http://localhost:5555/cb")).toBe(true);
    expect(redirectUriMatches(["https://a.example/cb"], "https://a.example/cb2")).toBe(false);
  });

  it("authorize params validation", () => {
    const ok = readAuthorizeParams(
      new URLSearchParams({
        response_type: "code",
        client_id: "xrcl_x",
        redirect_uri: "https://claude.ai/cb",
        code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
        code_challenge_method: "S256",
        resource: "https://xreels.one/mcp",
      }),
    );
    expect(authorizeParamsProblem(ok)).toBeNull();
    expect(authorizeParamsProblem({ ...ok, code_challenge_method: "plain" })).toBe("invalid_pkce");
    expect(authorizeParamsProblem({ ...ok, resource: "https://other.example/mcp" })).toBe("invalid_target");
    expect(redirectWith("https://claude.ai/cb?x=1", { code: "c", state: "s" })).toBe("https://claude.ai/cb?x=1&code=c&state=s");
  });

  it("discovery documents", async () => {
    expect(protectedResourceMetadata().resource).toBe("https://xreels.one/mcp");
    expect(authorizationServerMetadata().code_challenge_methods_supported).toEqual(["S256"]);
    const r1 = handleWellKnown(new Request("https://xreels.one/.well-known/oauth-protected-resource/mcp"));
    expect(((await r1.json()) as { authorization_servers: string[] }).authorization_servers).toEqual(["https://xreels.one"]);
    const r2 = handleWellKnown(new Request("https://xreels.one/.well-known/oauth-authorization-server"));
    expect(((await r2.json()) as { registration_endpoint: string }).registration_endpoint).toBe("https://xreels.one/oauth/register");
    expect(handleWellKnown(new Request("https://xreels.one/.well-known/nope")).status).toBe(404);
  });

  it("MCP without a header answers 401 with resource_metadata", async () => {
    const res = await handleMcpRequest(new Request("https://xreels.one/mcp", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(wwwAuthenticate());
    expect(res.headers.get("www-authenticate")).toContain('resource_metadata="https://xreels.one/.well-known/oauth-protected-resource"');
  });

  it("access token parsing", () => {
    const t = "xro_" + "b".repeat(43);
    expect(bearerAccessToken(`Bearer ${t}`)).toBe(t);
    expect(bearerAccessToken("Bearer xr_" + "b".repeat(43))).toBeNull();
  });
});
