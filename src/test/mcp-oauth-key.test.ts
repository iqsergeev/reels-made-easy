import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { insertApiKeyFor } from "@/lib/api-keys.functions";
import { OAUTH_KEY_OPTIONS } from "@/lib/mcp-oauth.functions";
import { defaultScopes, oauthScopes } from "@/lib/mcp-scopes";

/** Поддельная база: считает ключи и запоминает вставленную строку. */
function fakeDb() {
  const inserted: Record<string, unknown>[] = [];
  const chain = {
    select: () => chain,
    eq: () => chain,
    is: () => Promise.resolve({ count: 0, error: null }),
    insert: (row: Record<string, unknown>) => {
      inserted.push(row);
      return {
        select: () => ({
          single: () =>
            Promise.resolve({
              data: { id: "k1", name: row["name"], prefix: row["prefix"], created_at: "2026-12-12T00:00:00Z", last_used_at: null, scopes: row["scopes"], expires_at: null, actions_enabled: row["actions_enabled"] },
              error: null,
            }),
        }),
      };
    },
  };
  return { db: { from: () => chain }, inserted };
}

describe("ключ MCP из входа через OAuth (1.426)", () => {
  it("OAuth-ключ: «Действия» включены сразу, запись в сценарии, «Мой контент» и «Медиаплан»", async () => {
    const { db, inserted } = fakeDb();
    const res = await insertApiKeyFor(db, "u1", "ChatGPT", OAUTH_KEY_OPTIONS);
    expect(res.ok).toBe(true);
    expect(inserted[0]!["actions_enabled"]).toBe(true);
    if (res.ok) {
      expect(res.item.actionsEnabled).toBe(true);
      expect(res.item.scopes.workshop).toEqual({ read: true, write: true });
      expect(res.item.scopes.content.write).toBe(true);
      expect(res.item.scopes.plan.write).toBe(true);
    }
    expect(oauthScopes().profile).toEqual({ read: true, write: true });
  });

  it("ключ из кабинета создаётся с включёнными действиями и полными правами (1.645)", async () => {
    const { db, inserted } = fakeDb();
    const res = await insertApiKeyFor(db, "u1", "Мой ключ");
    expect(res.ok).toBe(true);
    expect(inserted[0]!["actions_enabled"]).toBe(true);
    expect(inserted[0]!["scopes"]).toEqual(defaultScopes());
  });
});

describe("полные права по умолчанию (1.645)", () => {
  it("новый ключ из кабинета и OAuth-ключ получают запись во всех разделах", async () => {
    const { fullScopes } = await import("@/lib/mcp-scopes");
    expect(defaultScopes()).toEqual(fullScopes());
    expect(oauthScopes()).toEqual(fullScopes());
    for (const a of Object.values(defaultScopes())) expect(a).toEqual({ read: true, write: true });
  });

  it("действия можно выключить явно при создании", async () => {
    const { db, inserted } = fakeDb();
    await insertApiKeyFor(db, "u1", "Мой ключ", { actionsEnabled: false });
    expect(inserted[0]!["actions_enabled"]).toBe(false);
  });
});
