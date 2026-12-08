import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanZernioKey,
  looksLikeZernioKey,
  maskZernioKey,
  pickZernioKey,
  resolveZernioKey,
} from "@/lib/zernio-key";

const KEY = `sk_${"a1b2c3d4".repeat(8)}`;

describe("выбор ключа Zernio", () => {
  it("владелец берёт общий ключ сайта, даже если свой тоже есть", () => {
    expect(pickZernioKey({ isOwner: true, platformKey: "sk_platform", userKey: "sk_own" })).toEqual({
      key: "sk_platform",
      source: "platform",
    });
  });
  it("не владелец берёт только свой ключ и никогда общий", () => {
    expect(pickZernioKey({ isOwner: false, platformKey: "sk_platform", userKey: "sk_own" })).toEqual({
      key: "sk_own",
      source: "user",
    });
    expect(pickZernioKey({ isOwner: false, platformKey: "sk_platform", userKey: null })).toEqual({
      key: null,
      source: "none",
    });
  });
  it("владелец без общего ключа - ключа нет, без падения", () => {
    expect(pickZernioKey({ isOwner: true, platformKey: undefined, userKey: "sk_own" })).toEqual({
      key: null,
      source: "none",
    });
  });
  it("resolveZernioKey: строка, функция и пусто", async () => {
    expect(await resolveZernioKey("sk_x", "u1")).toBe("sk_x");
    expect(await resolveZernioKey(undefined, "u1")).toBeUndefined();
    expect(await resolveZernioKey("", "u1")).toBeUndefined();
    const src = vi.fn(async (id: string) => (id === "u1" ? "sk_u1" : undefined));
    expect(await resolveZernioKey(src, "u1")).toBe("sk_u1");
    expect(await resolveZernioKey(src, "u2")).toBeUndefined();
  });
});

describe("маска и проверка формата ключа", () => {
  it("маска показывает только последние 4 символа", () => {
    expect(maskZernioKey("a1b2")).toBe("sk_••••a1b2");
    expect(maskZernioKey(KEY.slice(-4))).not.toContain(KEY.slice(0, 20));
    expect(maskZernioKey("")).toBeNull();
    expect(maskZernioKey(null)).toBeNull();
    expect(maskZernioKey("ab")).toBeNull();
  });
  it("cleanZernioKey убирает пробелы, переносы и кавычки", () => {
    expect(cleanZernioKey(`  "${KEY}"\n`)).toBe(KEY);
    expect(cleanZernioKey(`'${KEY}'`)).toBe(KEY);
  });
  it("looksLikeZernioKey отсекает мусор", () => {
    expect(looksLikeZernioKey(KEY)).toBe(true);
    expect(looksLikeZernioKey("sk_short")).toBe(false);
    expect(looksLikeZernioKey("pk_" + "a".repeat(64))).toBe(false);
    expect(looksLikeZernioKey(`${KEY} extra`)).toBe(false);
    expect(looksLikeZernioKey("")).toBe(false);
  });
});

describe("ensureUserProfile на ключе платформы", () => {
  const prev = process.env["ZERNIO_API_KEY"];
  afterEach(() => {
    vi.unstubAllGlobals();
    if (prev === undefined) delete process.env["ZERNIO_API_KEY"];
    else process.env["ZERNIO_API_KEY"] = prev;
  });

  it("не создаёт профиль в аккаунте платформы (нет POST /profiles)", async () => {
    process.env["ZERNIO_API_KEY"] = "sk_platform_test_key_1234567890";
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { method?: string }) => {
        calls.push(`${init?.method ?? "GET"} ${String(url)}`);
        return new Response(JSON.stringify({ profiles: [] }), { status: 200 });
      }),
    );
    const { ensureUserProfile } = await import("@/lib/zernio.server");
    await expect(ensureUserProfile("sk_platform_test_key_1234567890", "user-1")).rejects.toThrow();
    expect(calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("на своём ключе берёт первый профиль или создаёт один свой", async () => {
    process.env["ZERNIO_API_KEY"] = "sk_platform_test_key_1234567890";
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { method?: string }) => {
        const m = init?.method ?? "GET";
        calls.push(`${m} ${String(url)}`);
        if (m === "POST") return new Response(JSON.stringify({ profile: { _id: "p_new" } }), { status: 201 });
        return new Response(JSON.stringify({ profiles: [] }), { status: 200 });
      }),
    );
    const { ensureUserProfile } = await import("@/lib/zernio.server");
    expect(await ensureUserProfile("sk_user_own_key_abcdefghijklmnop", "user-2")).toBe("p_new");
    expect(calls.filter((c) => c.startsWith("POST")).length).toBe(1);
  });
});
