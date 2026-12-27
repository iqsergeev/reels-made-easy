import { describe, expect, it } from "vitest";
import {
  accountsFromPublications,
  accountsKeyPart,
  accountsOverlap,
  hasAccountTimeConflict,
  platformAccount,
} from "@/lib/account-time-conflict";

const A = { id: "acc-a", platform: "instagram" };
const B = { id: "acc-b", platform: "instagram" };
const T = { id: "acc-t", platform: "tiktok" };
const AT = "2026-12-28T10:00:00.000Z";

describe("конфликт времени по аккаунтам", () => {
  it("разные аккаунты на одно время - разрешено", () => {
    expect(accountsOverlap([A], [B])).toBe(false);
    expect(accountsOverlap([A], [T])).toBe(false);
    expect(hasAccountTimeConflict({ at: AT, accounts: [B], busy: [{ at: AT, accounts: [A] }] })).toBe(false);
    // То же время в другой записи ISO.
    expect(
      hasAccountTimeConflict({ at: "2026-12-28T13:00:00+03:00", accounts: [B], busy: [{ at: AT, accounts: [A] }] }),
    ).toBe(false);
  });

  it("один аккаунт на одно время - блокируется", () => {
    expect(accountsOverlap([A], [A])).toBe(true);
    expect(hasAccountTimeConflict({ at: AT, accounts: [A], busy: [{ at: AT, accounts: [A] }] })).toBe(true);
  });

  it("пересекающиеся наборы аккаунтов - блокируется", () => {
    expect(accountsOverlap([A, T], [B, T])).toBe(true);
    expect(accountsOverlap([A, B], [B])).toBe(true);
    expect(hasAccountTimeConflict({ at: AT, accounts: [A, B], busy: [{ at: AT, accounts: [B] }] })).toBe(true);
  });

  it("разное время - конфликта нет даже на одном аккаунте", () => {
    expect(
      hasAccountTimeConflict({ at: AT, accounts: [A], busy: [{ at: "2026-12-28T11:00:00.000Z", accounts: [A] }] }),
    ).toBe(false);
  });

  it("ролик без аккаунта (общий слот) конфликтует с любым роликом на это время", () => {
    expect(accountsOverlap(null, [A])).toBe(true);
    expect(accountsOverlap([A], null)).toBe(true);
    expect(accountsOverlap([], [B])).toBe(true);
    expect(hasAccountTimeConflict({ at: AT, accounts: [B], busy: [{ at: AT, accounts: null }] })).toBe(true);
    expect(hasAccountTimeConflict({ at: AT, accounts: null, busy: [{ at: AT, accounts: [B] }] })).toBe(true);
  });

  it("аккаунты из публикаций: нет строк - общий слот, пустой account_id - основной аккаунт сети", () => {
    expect(accountsFromPublications([])).toBeNull();
    expect(accountsFromPublications(undefined)).toBeNull();
    expect(accountsFromPublications([{ platform: "instagram", accountId: "acc-a" }])).toEqual([A]);
    expect(accountsFromPublications([{ platform: "facebook", accountId: "" }])).toEqual([platformAccount("facebook")]);
    // «Вся сеть» пересекается с любым аккаунтом этой сети, но не другой.
    expect(accountsOverlap([platformAccount("instagram")], [B])).toBe(true);
    expect(accountsOverlap([platformAccount("facebook")], [B])).toBe(false);
  });

  it("ключ id загрузки: одинаковые аккаунты дают один ключ, разные - разный", () => {
    expect(accountsKeyPart([A, T])).toBe(accountsKeyPart([T, A]));
    expect(accountsKeyPart([A])).not.toBe(accountsKeyPart([B]));
    expect(accountsKeyPart(null)).toBe("");
  });
});
