
import { describe, expect, it, beforeEach } from "vitest";
import { moduleBalanceText, resetDayMonth } from "@/lib/module-balance";
import { clearModuleBalanceCache, moduleBalance, parseElevenBalance, parseHeygenBalance } from "@/lib/module-balance.server";

describe("остаток баланса модулей", () => {
  beforeEach(() => clearModuleBalanceCache());

  it("подписи на русском и английском", () => {
    const e = { kind: "elevenlabs" as const, remaining: 29867, limit: 30000, resetUnix: 1800751476 };
    expect(moduleBalanceText(e)).toBe("Осталось 29 867 из 30 000 символов, обновится 24.01");
    expect(moduleBalanceText(e, "en")).toBe("29,867 of 30,000 characters left, resets 01/24");
    expect(moduleBalanceText({ kind: "heygen", amount: 4.21, currency: "usd" })).toBe("Баланс: $4.21");
    expect(resetDayMonth(1800751476)).toBe("24.01");
  });

  it("разбирает ответы сервисов", () => {
    expect(parseElevenBalance({ character_count: 819, character_limit: 30000, next_character_count_reset_unix: 1800751476 })).toEqual({
      kind: "elevenlabs", remaining: 29181, limit: 30000, resetUnix: 1800751476,
    });
    expect(parseHeygenBalance({ data: { billing_type: "wallet", wallet: { currency: "usd", remaining_balance: 4.21 } } })).toEqual({
      kind: "heygen", amount: 4.21, currency: "usd",
    });
    expect(parseHeygenBalance({ data: {} })).toBeNull();
  });

  it("кеширует около 60 с и молча прячет остаток при ошибке или гео-заглушке", async () => {
    let calls = 0;
    const f = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ character_count: 100, character_limit: 1000 }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const loadKey = async () => "k".repeat(20);
    let t = 0;
    const now = () => t;
    expect(await moduleBalance("u1", "elevenlabs", { loadKey, fetch: f, now })).toMatchObject({ remaining: 900 });
    t = 30_000;
    await moduleBalance("u1", "elevenlabs", { loadKey, fetch: f, now });
    expect(calls).toBe(1);
    t = 61_000;
    await moduleBalance("u1", "elevenlabs", { loadKey, fetch: f, now });
    expect(calls).toBe(2);

    const html = (async () => new Response("<html>Access restricted</html>", { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch;
    expect(await moduleBalance("u2", "elevenlabs", { loadKey, fetch: html })).toBeNull();
    const boom = (async () => { throw new Error("net"); }) as typeof fetch;
    expect(await moduleBalance("u3", "heygen", { loadKey, fetch: boom })).toBeNull();
    expect(await moduleBalance("u4", "heygen", { loadKey: async () => null, fetch: f })).toBeNull();
  });
});
