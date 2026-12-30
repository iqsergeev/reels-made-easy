import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  handleAccountWebhook,
  listDisconnectedForUser,
  verifyWebhookSignature,
} from "./social-disconnect.server";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Простая память вместо базы: фильтры eq/is/in, upsert, update, maybeSingle. */
function fakeDb(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = JSON.parse(JSON.stringify(seed));
  const from = (table: string) => {
    tables[table] ??= [];
    const filters: Array<(r: Row) => boolean> = [];
    let mode: "select" | "update" | "upsert" = "select";
    let patch: Row = {};
    let upsertRow: Row | null = null;
    let conflict = "account_id";
    const run = () => {
      const rows = tables[table]!;
      if (mode === "upsert" && upsertRow) {
        const idx = rows.findIndex((r) => r[conflict] === upsertRow![conflict]);
        if (idx >= 0) rows[idx] = { ...rows[idx], ...upsertRow };
        else rows.push({ ...upsertRow });
        return { data: null, error: null };
      }
      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (mode === "update") for (const r of matched) Object.assign(r, patch);
      return { data: matched, error: null };
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q: any = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      is: (k: string, v: unknown) => (
        filters.push((r) => (v === null ? r[k] == null : r[k] === v)),
        q
      ),
      in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), q),
      limit: () => q,
      update: (p: Row) => ((mode = "update"), (patch = p), q),
      upsert: (row: Row, opts?: { onConflict?: string }) => (
        (mode = "upsert"),
        (upsertRow = row),
        (conflict = opts?.onConflict ?? conflict),
        q
      ),
      maybeSingle: async () => {
        const res = run();
        return { data: (res.data as Row[])[0] ?? null, error: null };
      },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };
  return { from, tables };
}

const SECRET = "test-secret-123";
const sign = (body: string, secret = SECRET) =>
  createHmac("sha256", secret).update(body).digest("hex");

function req(body: unknown, opts: { secret?: string; signature?: string } = {}) {
  const raw = JSON.stringify(body);
  return new Request("https://xreels.one/api/public/social-accounts-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-zernio-signature": opts.signature ?? sign(raw, opts.secret),
    },
    body: raw,
  });
}

const seed = () => ({
  social_accounts: [
    {
      user_id: "u1",
      platform: "instagram",
      zernio_account_id: "acc-ig",
      username: "alex.sergeev_live",
    },
  ],
  profiles: [
    {
      user_id: "u1",
      zernio_profile_id: "prof-1",
      zernio_account_id: "acc-ig",
      instagram_username: "alex.sergeev_live",
    },
  ],
  social_account_disconnects: [] as Row[],
});

const disconnected = {
  id: "evt_1",
  event: "account.disconnected",
  timestamp: "2026-12-30T10:00:00.000Z",
  account: {
    accountId: "acc-ig",
    profileId: "prof-1",
    platform: "instagram",
    username: "alex.sergeev_live",
    disconnectionType: "unintentional",
    reason: "Token expired",
  },
};

describe("вебхук отключения соцсетей", () => {
  it("принимает верную подпись и отклоняет неверную", async () => {
    const raw = JSON.stringify(disconnected);
    expect(
      verifyWebhookSignature(raw, new Headers({ "x-zernio-signature": sign(raw) }), SECRET),
    ).toBe(true);
    expect(
      verifyWebhookSignature(
        raw,
        new Headers({ "x-zernio-signature": sign(raw, "other") }),
        SECRET,
      ),
    ).toBe(false);
    const db = fakeDb(seed());
    const bad = await handleAccountWebhook(req(disconnected, { secret: "wrong" }), {
      db,
      secret: SECRET,
    });
    expect(bad.status).toBe(401);
    expect(db.tables["social_account_disconnects"]).toHaveLength(0);
    const none = await handleAccountWebhook(
      new Request("https://x", { method: "POST", body: raw }),
      { db, secret: SECRET },
    );
    expect(none.status).toBe(401);
  });

  it("проверяет подпись нового формата", () => {
    const raw = JSON.stringify({ type: "account.disconnected" });
    const ts = "1798624800";
    const sig = createHmac("sha256", SECRET).update(`evt_9.${ts}.${raw}`).digest("base64");
    const h = new Headers({
      "webhook-id": "evt_9",
      "webhook-timestamp": ts,
      "webhook-signature": `v1,${sig}`,
    });
    expect(verifyWebhookSignature(raw, h, SECRET, Number(ts) + 10)).toBe(true);
    expect(verifyWebhookSignature(raw, h, SECRET, Number(ts) + 3600)).toBe(false);
  });

  it("account.disconnected записывает отключение владельца", async () => {
    const db = fakeDb(seed());
    const res = await handleAccountWebhook(req(disconnected), { db, secret: SECRET });
    expect(res.status).toBe(200);
    const rows = db.tables["social_account_disconnects"]!;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      account_id: "acc-ig",
      user_id: "u1",
      platform: "instagram",
      username: "alex.sergeev_live",
      cleared_at: null,
    });
    expect(rows[0]!.reason).toContain("Token expired");
    // повторная доставка не создаёт дубль
    await handleAccountWebhook(req(disconnected), { db, secret: SECRET });
    expect(db.tables["social_account_disconnects"]).toHaveLength(1);
  });

  it("понимает новый формат события", async () => {
    const db = fakeDb(seed());
    const v2 = {
      id: "evt_2",
      type: "account.disconnected",
      createdAt: "2026-12-30T10:00:00.000Z",
      data: {
        reason: { type: "unintentional", message: "Token expired or revoked" },
        object: {
          id: "acc-ig",
          platform: "instagram",
          profileId: "prof-1",
          username: "alex.sergeev_live",
        },
      },
    };
    const res = await handleAccountWebhook(req(v2), { db, secret: SECRET });
    expect(res.status).toBe(200);
    expect(db.tables["social_account_disconnects"]).toHaveLength(1);
  });

  it("account.connected снимает пометку отключения", async () => {
    const db = fakeDb(seed());
    await handleAccountWebhook(req(disconnected), { db, secret: SECRET });
    const connected = {
      id: "evt_3",
      event: "account.connected",
      timestamp: "2026-12-30T11:00:00.000Z",
      account: {
        accountId: "acc-ig",
        profileId: "prof-1",
        platform: "instagram",
        username: "alex.sergeev_live",
      },
    };
    const res = await handleAccountWebhook(req(connected), { db, secret: SECRET });
    expect(res.status).toBe(200);
    expect(db.tables["social_account_disconnects"]![0]!.cleared_at).toBeTruthy();
    expect(await listDisconnectedForUser(db, "u1", null)).toEqual([]);
  });

  it("намеренное отключение непривязанного аккаунта не записывается", async () => {
    const db = fakeDb({
      ...seed(),
      social_accounts: [],
      profiles: [{ user_id: "u1", zernio_profile_id: "prof-1" }],
    });
    const ev = {
      ...disconnected,
      account: { ...disconnected.account, disconnectionType: "intentional" },
    };
    const res = await handleAccountWebhook(req(ev), { db, secret: SECRET });
    expect(res.status).toBe(200);
    expect(db.tables["social_account_disconnects"]).toHaveLength(0);
  });
});

describe("список отключённых аккаунтов для кабинета", () => {
  it("неактивный аккаунт при открытии кабинета показывается, снова активный - снимается", async () => {
    const db = fakeDb(seed());
    const items = await listDisconnectedForUser(db, "u1", [
      { id: "acc-ig", platform: "instagram", username: "alex.sergeev_live", inactive: true },
    ]);
    expect(items).toEqual([
      expect.objectContaining({
        accountId: "acc-ig",
        platform: "instagram",
        username: "alex.sergeev_live",
      }),
    ]);
    const after = await listDisconnectedForUser(db, "u1", [
      { id: "acc-ig", platform: "instagram", username: "alex.sergeev_live", inactive: false },
    ]);
    expect(after).toEqual([]);
  });

  it("пометка из вебхука видна, если сервис не ответил", async () => {
    const db = fakeDb(seed());
    await handleAccountWebhook(req(disconnected), { db, secret: SECRET });
    const items = await listDisconnectedForUser(db, "u1", null);
    expect(items).toHaveLength(1);
  });

  it("чужие отключения не показываются", async () => {
    const db = fakeDb(seed());
    await handleAccountWebhook(req(disconnected), { db, secret: SECRET });
    expect(await listDisconnectedForUser(db, "u2", null)).toEqual([]);
  });
});
