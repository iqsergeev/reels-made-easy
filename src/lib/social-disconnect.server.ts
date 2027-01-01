/**
 * Отключение соцсетей: обработка событий подключения аккаунтов и список отключённых аккаунтов для кабинета.
 * Только сервер. Наружу не отдаём названия сторонних сервисов.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type DisconnectRow = {
  account_id: string;
  user_id: string;
  platform: string;
  username: string | null;
  profile_id: string | null;
  reason: string | null;
  source: string;
  disconnected_at: string;
  cleared_at: string | null;
};

export type LinkedAccount = { id: string; platform: string; username: string };

export type DisconnectedAccount = {
  accountId: string;
  platform: string;
  username: string;
  disconnectedAt: string | null;
};

type DbError = { code?: string | null; message?: string | null } | null;
type QueryResult = { data: unknown; error: DbError };
/** Минимальный интерфейс админ-клиента, чтобы обработчик можно было проверить без базы. */
export interface DisconnectDb {
  from(table: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export function missingTable(error: DbError): boolean {
  if (!error) return false;
  return (
    ["PGRST205", "42P01", "PGRST204", "42703"].includes(error.code ?? "") ||
    /relation .* does not exist|could not find the table/i.test(error.message ?? "")
  );
}

const safeEqual = (a: string, b: string) => {
  const ha = createHmac("sha256", "cmp").update(a).digest();
  const hb = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
};

/**
 * Проверка подписи. Старый формат: X-Zernio-Signature = hex HMAC-SHA256 тела.
 * Новый формат (Standard Webhooks): webhook-signature = "v1,<base64 HMAC(id.timestamp.body)>".
 */
export function verifyWebhookSignature(
  rawBody: string,
  headers: Headers,
  secret: string | undefined,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  if (!secret) return false;
  const hex = headers.get("x-zernio-signature") ?? headers.get("x-late-signature");
  if (hex) {
    const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
    return safeEqual(hex.trim().toLowerCase(), expected);
  }
  const std = headers.get("webhook-signature");
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  if (std && id && ts) {
    const t = Number(ts);
    if (!Number.isFinite(t) || Math.abs(nowSec - t) > 5 * 60) return false;
    const key = secret.startsWith("whsec_")
      ? Buffer.from(secret.slice(6), "base64")
      : Buffer.from(secret, "utf8");
    const expected = createHmac("sha256", key)
      .update(`${id}.${ts}.${rawBody}`, "utf8")
      .digest("base64");
    return std
      .split(" ")
      .some((part) => part.startsWith("v1,") && safeEqual(part.slice(3), expected));
  }
  return false;
}

export type AccountEvent = {
  kind: "disconnected" | "connected" | "other";
  eventId: string | null;
  accountId: string | null;
  profileId: string | null;
  platform: string | null;
  username: string | null;
  reason: string | null;
  intentional: boolean;
  at: string | null;
  test: boolean;
};

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Разбирает оба формата события: старый (event + account) и новый (type + data.object). */
export function parseAccountEvent(body: unknown): AccountEvent | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const name = str(b["event"]) ?? str(b["type"]);
  if (!name) return null;
  const kind =
    name === "account.disconnected"
      ? "disconnected"
      : name === "account.connected"
        ? "connected"
        : "other";
  const base = { kind, eventId: str(b["id"]), test: b["test"] === true } as const;
  const acc = b["account"] as Record<string, unknown> | undefined;
  if (acc && typeof acc === "object") {
    const dtype = str(acc["disconnectionType"]);
    return {
      ...base,
      accountId: str(acc["accountId"]) ?? str(acc["_id"]) ?? str(acc["id"]),
      profileId: str(acc["profileId"]),
      platform: str(acc["platform"]),
      username: str(acc["username"]),
      reason: [dtype, str(acc["reason"])].filter(Boolean).join(": ").slice(0, 300) || null,
      intentional: dtype === "intentional",
      at: str(b["timestamp"]),
    };
  }
  const data = b["data"] as Record<string, unknown> | undefined;
  const obj = data?.["object"] as Record<string, unknown> | undefined;
  if (obj && typeof obj === "object") {
    const prof = obj["profileId"];
    const reason = data?.["reason"] as Record<string, unknown> | undefined;
    const rtype = reason && typeof reason === "object" ? str(reason["type"]) : null;
    return {
      ...base,
      accountId: str(obj["id"]),
      profileId:
        typeof prof === "string" ? prof : str((prof as Record<string, unknown> | null)?.["_id"]),
      platform: str(obj["platform"]),
      username: str(obj["username"]),
      reason:
        [rtype, reason && typeof reason === "object" ? str(reason["message"]) : null]
          .filter(Boolean)
          .join(": ")
          .slice(0, 300) || null,
      intentional: rtype === "intentional",
      at: str(b["createdAt"]),
    };
  }
  return {
    ...base,
    accountId: null,
    profileId: null,
    platform: null,
    username: null,
    reason: null,
    intentional: false,
    at: null,
  };
}

const norm = (s: string | null | undefined) => (s ?? "").replace(/^@/, "").trim().toLowerCase();

/** Аккаунты человека, привязанные в кабинете: social_accounts + основные из profiles. */
export async function loadLinkedAccounts(
  db: DisconnectDb,
  userId: string,
): Promise<LinkedAccount[]> {
  const out = new Map<string, LinkedAccount>();
  const { data } = await db
    .from("social_accounts")
    .select("platform, zernio_account_id, username")
    .eq("user_id", userId);
  for (const r of (data ?? []) as Array<{
    platform: string;
    zernio_account_id: string;
    username: string | null;
  }>) {
    if (r.zernio_account_id)
      out.set(r.zernio_account_id, {
        id: r.zernio_account_id,
        platform: r.platform,
        username: r.username ?? "",
      });
  }
  const { data: p } = await db
    .from("profiles")
    .select(
      "zernio_account_id, instagram_username, zernio_tiktok_account_id, tiktok_username, zernio_facebook_account_id, facebook_page_name",
    )
    .eq("user_id", userId)
    .maybeSingle();
  const row = p as Record<string, string | null> | null;
  if (row) {
    const legacy: Array<[string | null, string, string | null]> = [
      [row["zernio_account_id"] ?? null, "instagram", row["instagram_username"] ?? null],
      [row["zernio_tiktok_account_id"] ?? null, "tiktok", row["tiktok_username"] ?? null],
      [row["zernio_facebook_account_id"] ?? null, "facebook", row["facebook_page_name"] ?? null],
    ];
    for (const [id, platform, username] of legacy) {
      if (id && !out.has(id)) out.set(id, { id, platform, username: username ?? "" });
    }
  }
  return [...out.values()];
}

/** Владелец аккаунта: по id аккаунта в social_accounts или profiles, иначе по профилю подключения. */
export async function findAccountOwner(
  db: DisconnectDb,
  accountId: string,
  profileId: string | null,
): Promise<{ userId: string; linked: LinkedAccount | null } | null> {
  const { data: sa } = await db
    .from("social_accounts")
    .select("user_id, platform, username")
    .eq("zernio_account_id", accountId)
    .maybeSingle();
  const s = sa as { user_id: string; platform: string; username: string | null } | null;
  if (s?.user_id)
    return {
      userId: s.user_id,
      linked: { id: accountId, platform: s.platform, username: s.username ?? "" },
    };
  for (const [col, platform, nameCol] of [
    ["zernio_account_id", "instagram", "instagram_username"],
    ["zernio_tiktok_account_id", "tiktok", "tiktok_username"],
    ["zernio_facebook_account_id", "facebook", "facebook_page_name"],
  ] as const) {
    const { data } = await db
      .from("profiles")
      .select(`user_id, ${nameCol}`)
      .eq(col, accountId)
      .limit(1);
    const r = ((data ?? []) as Array<Record<string, string | null>>)[0];
    if (r?.["user_id"])
      return {
        userId: r["user_id"]!,
        linked: { id: accountId, platform, username: r[nameCol] ?? "" },
      };
  }
  if (profileId) {
    const { data } = await db
      .from("profiles")
      .select("user_id")
      .eq("zernio_profile_id", profileId)
      .limit(1);
    const r = ((data ?? []) as Array<{ user_id: string }>)[0];
    // Аккаунт в профиле человека, но в кабинете не привязан: владелец известен, связи нет.
    if (r?.user_id) return { userId: r.user_id, linked: null };
  }
  return null;
}

export async function markDisconnected(
  db: DisconnectDb,
  row: {
    accountId: string;
    userId: string;
    platform: string;
    username: string | null;
    profileId: string | null;
    reason: string | null;
    source: string;
    at?: string | null;
  },
): Promise<boolean> {
  const now = new Date().toISOString();
  const { error } = await db.from("social_account_disconnects").upsert(
    {
      account_id: row.accountId,
      user_id: row.userId,
      platform: row.platform,
      username: row.username ? row.username.replace(/^@/, "").slice(0, 80) : null,
      profile_id: row.profileId,
      reason: row.reason,
      source: row.source,
      disconnected_at:
        row.at && !Number.isNaN(Date.parse(row.at)) ? new Date(row.at).toISOString() : now,
      cleared_at: null,
      updated_at: now,
    },
    { onConflict: "account_id" },
  );
  if (error) {
    if (!missingTable(error)) console.error("disconnect mark failed", error.message);
    return false;
  }
  return true;
}

/** Снимает пометку отключения. По accountId и, если известны, по той же сети и имени (переподключение могло дать новый id). */
export async function clearDisconnected(
  db: DisconnectDb,
  match: {
    accountId?: string | null;
    userId?: string | null;
    platform?: string | null;
    username?: string | null;
  },
): Promise<void> {
  const now = new Date().toISOString();
  try {
    if (match.accountId) {
      await db
        .from("social_account_disconnects")
        .update({ cleared_at: now, updated_at: now })
        .eq("account_id", match.accountId)
        .is("cleared_at", null);
    }
    if (match.userId && match.platform && norm(match.username)) {
      const { data } = await db
        .from("social_account_disconnects")
        .select("account_id, username")
        .eq("user_id", match.userId)
        .eq("platform", match.platform)
        .is("cleared_at", null);
      const ids = ((data ?? []) as Array<{ account_id: string; username: string | null }>)
        .filter((r) => norm(r.username) === norm(match.username))
        .map((r) => r.account_id);
      if (ids.length)
        await db
          .from("social_account_disconnects")
          .update({ cleared_at: now, updated_at: now })
          .in("account_id", ids);
    }
  } catch {
    /* таблицы ещё нет - снимать нечего */
  }
}

export type WebhookOutcome = { status: number; body: Record<string, unknown> };

/** Обработчик вебхука: подпись, затем запись или снятие пометки отключения. */
export async function handleAccountWebhook(
  request: Request,
  deps: {
    db: DisconnectDb;
    secret: string | undefined;
    nowSec?: number;
    onRawEvent?: (json: unknown) => Promise<Record<string, unknown> | null>;
  },
): Promise<WebhookOutcome> {
  const raw = await request.text();
  if (!deps.secret) return { status: 503, body: { ok: false, error: "not_configured" } };
  if (!verifyWebhookSignature(raw, request.headers, deps.secret, deps.nowSec)) {
    return { status: 401, body: { ok: false, error: "invalid_signature" } };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { status: 400, body: { ok: false, error: "bad_json" } };
  }
  const ev = parseAccountEvent(json);
  if (!ev || ev.kind === "other") {
    if (deps.onRawEvent) {
      const handled = await deps.onRawEvent(json);
      if (handled) return { status: 200, body: { ok: true, ...handled } };
    }
    return { status: 200, body: { ok: true, ignored: true } };
  }
  if (!ev.accountId) return { status: 200, body: { ok: true, ignored: true } };
  const owner = await findAccountOwner(deps.db, ev.accountId, ev.profileId);
  if (ev.kind === "connected") {
    await clearDisconnected(deps.db, {
      accountId: ev.accountId,
      userId: owner?.userId ?? null,
      platform: ev.platform ?? owner?.linked?.platform ?? null,
      username: ev.username ?? owner?.linked?.username ?? null,
    });
    return { status: 200, body: { ok: true, cleared: true } };
  }
  // Отключили намеренно и связи в кабинете уже нет - предупреждать не о чем.
  if (!owner || (ev.intentional && !owner.linked))
    return { status: 200, body: { ok: true, ignored: true } };
  const ok = await markDisconnected(deps.db, {
    accountId: ev.accountId,
    userId: owner.userId,
    platform: ev.platform ?? owner.linked?.platform ?? "instagram",
    username: ev.username ?? owner.linked?.username ?? null,
    profileId: ev.profileId,
    reason: ev.reason,
    source: ev.test ? "test" : "webhook",
    at: ev.at,
  });
  return ok
    ? { status: 200, body: { ok: true, recorded: true } }
    : { status: 500, body: { ok: false } };
}

type RemoteAccount = { id: string; platform: string; username: string; inactive: boolean };

/** Все аккаунты ключа человека с признаком «неактивен». null - сервис не ответил. */
export async function fetchRemoteAccounts(
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<RemoteAccount[] | null> {
  try {
    const res = await fetcher("https://zernio.com/api/v1/accounts", {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { accounts?: Array<Record<string, unknown>> };
    return (body.accounts ?? []).map((a) => ({
      id: String(a["_id"] ?? a["id"] ?? ""),
      platform: String(a["platform"] ?? ""),
      username: String(a["username"] ?? ""),
      inactive: a["isActive"] === false || a["needsReconnection"] === true,
    }));
  } catch {
    return null;
  }
}

/**
 * Отключённые аккаунты человека для предупреждения в кабинете.
 * Сверяет привязанные аккаунты со списком аккаунтов сервиса: неактивный - помечаем, снова активный - снимаем.
 * Показываем только аккаунты, которые сейчас привязаны в кабинете.
 */
export async function listDisconnectedForUser(
  db: DisconnectDb,
  userId: string,
  remote: RemoteAccount[] | null,
): Promise<DisconnectedAccount[]> {
  const linked = await loadLinkedAccounts(db, userId);
  if (!linked.length) return [];
  const byId = new Map(linked.map((l) => [l.id, l]));
  if (remote) {
    for (const r of remote) {
      const l = byId.get(r.id);
      if (!l) continue;
      if (r.inactive) {
        await markDisconnected(db, {
          accountId: r.id,
          userId,
          platform: l.platform,
          username: l.username || r.username,
          profileId: null,
          reason: "inactive",
          source: "sync",
        });
      } else {
        await clearDisconnected(db, {
          accountId: r.id,
          userId,
          platform: l.platform,
          username: l.username || r.username,
        });
      }
    }
    // Переподключили под новым id: тот же ник той же сети снова активен.
    for (const r of remote) {
      if (!r.inactive && r.username)
        await clearDisconnected(db, { userId, platform: r.platform, username: r.username });
    }
  }
  const { data, error } = await db
    .from("social_account_disconnects")
    .select("account_id, platform, username, disconnected_at")
    .eq("user_id", userId)
    .is("cleared_at", null);
  if (error) return [];
  const remoteById = new Map((remote ?? []).map((r) => [r.id, r]));
  const out: DisconnectedAccount[] = [];
  for (const r of (data ?? []) as Array<{
    account_id: string;
    platform: string;
    username: string | null;
    disconnected_at: string;
  }>) {
    const l = byId.get(r.account_id);
    const sameName = linked.find(
      (x) => x.platform === r.platform && norm(x.username) && norm(x.username) === norm(r.username),
    );
    const link = l ?? sameName;
    if (!link) continue;
    // Если сервис ответил и аккаунт активен - не показываем (пометка уже снята выше).
    const rr = remoteById.get(r.account_id);
    if (rr && !rr.inactive) continue;
    if (
      out.some(
        (o) =>
          o.platform === link.platform && norm(o.username) === norm(link.username || r.username),
      )
    )
      continue;
    out.push({
      accountId: link.id,
      platform: link.platform,
      username: (link.username || r.username || "").replace(/^@/, ""),
      disconnectedAt: r.disconnected_at,
    });
  }
  return out;
}
