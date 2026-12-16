import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDailyScriptCanaryHandler,
  dailyScriptCanaryGate,
} from "@/lib/daily-script-canary.server";
import {
  DAILY_CANARY_MODEL,
  DAILY_CANARY_RESERVE_MICROUSD,
} from "@/lib/daily-script-canary-policy";

type Pg = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, args?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
type Row = Record<string, unknown>;

// Isolated compatibility adapter for exact tables and SECURITY DEFINER RPCs.
// The worker and real provider adapter run unchanged, only the HTTP transport is fake.
function dbFor(pg: Pg) {
  function from(table: string) {
    if (!["author_profiles", "social_accounts", "profiles", "account_analyses"].includes(table))
      throw new Error("Unapproved canary fixture table");
    const filters: Array<[string, unknown]> = [];
    const safeColumn = (name: string) => {
      if (!/^[a-z_]+$/u.test(name)) throw new Error("Unapproved canary fixture column");
      return name;
    };
    const chain = {
      select(_columns: string) {
        return chain;
      },
      eq(column: string, value: unknown) {
        filters.push([safeColumn(column), value]);
        return chain;
      },
      async maybeSingle() {
        const { rows } = await pg.query<Row>(
          "SELECT * FROM public." +
            table +
            " WHERE " +
            filters.map(([c], i) => c + "=$" + (i + 1)).join(" AND "),
          filters.map(([, v]) => v),
        );
        return rows.length > 1 ? { error: "Non unique" } : { data: rows[0] ?? null };
      },
    };
    return chain;
  }
  async function rpc(name: string, args: Row) {
    const sig = {
      get_daily_script_canary_access: ["$1", [args["p_user_id"]]],
      claim_daily_script_canary_jobs: ["", []],
      reserve_daily_script_canary_job: ["$1,$2", [args["p_id"], args["p_token"]]],
      hold_daily_script_job: ["$1,$2", [args["p_id"], args["p_token"]]],
      finish_daily_script_canary_job: [
        "$1,$2,$3::jsonb",
        [args["p_id"], args["p_token"], JSON.stringify(args["p_scripts"])],
      ],
    } as const;
    if (!Object.hasOwn(sig, name)) throw new Error("Unapproved canary fixture RPC");
    const [sql, values] = sig[name as keyof typeof sig];
    const q = await pg.query<Row>("SELECT public." + name + "(" + sql + ") AS result", [...values]);
    return { data: q.rows[0]?.["result"], error: null };
  }
  return { from, rpc } as unknown as SupabaseClient;
}

const pgModule = process.env["XREELS_PGLITE_MODULE"];
const token = "daily-canary-synthetic-scheduler-key-not-a-secret";
const key = "xai-daily-canary-fake-provider-key-not-a-secret";
const env = {
  XREELS_DAILY_SCRIPTS: "true",
  XREELS_DAILY_SCRIPTS_SCHEDULER_ENABLED: "true",
  XREELS_DAILY_SCHEDULER_TOKEN: token,
  XREELS_DAILY_XAI_KEY: key,
};
const cost = DAILY_CANARY_RESERVE_MICROUSD;
const fixture = [
  { title: "Настраиваем помол", hook: "Помол меняет вкус.", beats: ["Попробуй средний помол."] },
  {
    title: "Сравниваем фильтры",
    hook: "Вкус одной чашки меняется.",
    beats: ["Сравни фильтры дома."],
  },
  {
    title: "Меняем температуру",
    hook: "Слишком горячая вода мешает.",
    beats: ["Остуди воду на пару градусов."],
  },
];
function input(init?: RequestInit) {
  return new Request("https://xreels-stage.invalid/api/public/worker/daily-scripts", {
    method: "POST",
    headers: { authorization: "Bearer " + token },
    ...init,
  });
}
function fakeProvider(handler?: () => Promise<Response>) {
  return vi.fn(async (_url: string | Request | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { max_tokens: number };
    if (handler) return handler();
    const count = (body.max_tokens - 250) / 500;
    return Response.json({
      model: DAILY_CANARY_MODEL,
      usage: { prompt_tokens: 412, completion_tokens: 102 },
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify({ scripts: fixture.slice(0, count) }) },
        },
      ],
    });
  });
}

describe("Daily metered route: auth and explicit app switches", () => {
  it("does not load the elevated client or send anything when switched off or credentials wrong", async () => {
    const db = vi.fn();
    const fetcher = fakeProvider();
    for (const patch of [
      { XREELS_DAILY_SCRIPTS: undefined },
      { XREELS_DAILY_SCRIPTS_SCHEDULER_ENABLED: undefined },
      { XREELS_DAILY_XAI_KEY: undefined, OKI_XAI_API_KEY: key },
      { XREELS_DAILY_SCHEDULER_TOKEN: "short" },
    ]) {
      const handler = createDailyScriptCanaryHandler({ ...env, ...patch }, { db, fetcher });
      expect(await (await handler(input())).json()).toEqual({ state: "disabled" });
    }
    const handler = createDailyScriptCanaryHandler(env, { db, fetcher });
    expect((await handler(input({ headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    expect((await handler(input({ method: "GET" }))).status).toBe(405);
    expect(
      (
        await handler(
          input({ body: JSON.stringify({ model: "other", url: "https://else.invalid" }) }),
        )
      ).status,
    ).toBe(400);
    expect(db).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe.skipIf(!pgModule)("Daily metered canary: real local SQL policies and fake HTTP", () => {
  let pg: Pg;
  let db: SupabaseClient;
  beforeAll(async () => {
    const { PGlite } = (await import(/* @vite-ignore */ pgModule!)) as { PGlite: new () => Pg };
    pg = new PGlite();
    await pg.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('fixture.uid')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE TABLE social_accounts(user_id uuid, platform text, zernio_account_id text, username text);
      CREATE TABLE profiles(user_id uuid, zernio_account_id text, instagram_username text);
      CREATE TABLE author_profiles(user_id uuid, status text, confirmed_at timestamptz, profile jsonb, memory_portrait text, memory_portrait_at timestamptz);
      CREATE TABLE account_analyses(user_id uuid, account_key text, status text, analyzed_at timestamptz, brand_profile text);
      CREATE TABLE fixture_credits(user_id uuid PRIMARY KEY, balance integer);
    `);
    for (const id of [
      "0103_daily_scripts",
      "0104_daily_script_scheduler",
      "0106_daily_script_canary_budget",
    ])
      await pg.exec(await readFile("drizzle/migrations/" + id + ".sql", "utf8"));
    db = dbFor(pg);
  }, 30_000);
  afterAll(() => pg?.close());
  beforeEach(async () => {
    await pg.exec(
      "RESET ROLE; TRUNCATE auth.users, social_accounts, profiles, author_profiles, account_analyses, fixture_credits, daily_script_worker_policy, daily_script_canary_policy, daily_script_spend_reservations CASCADE",
    );
    await pg.exec("INSERT INTO daily_script_worker_policy VALUES (true,true,0,24,5,45,3,100,10)");
  });
  async function policy(total = cost, perUser = cost, expiry = "1 hour") {
    await pg.query(
      "INSERT INTO daily_script_canary_policy VALUES(true,true,now()+$1::interval,$2,$3)",
      [expiry, perUser, total],
    );
  }
  async function person(opts: { allowed?: boolean; opted?: boolean; count?: number } = {}) {
    const id = randomUUID();
    await pg.query("INSERT INTO auth.users VALUES($1)", [id]);
    await pg.query("INSERT INTO fixture_credits VALUES($1, 17)", [id]);
    await pg.query(
      "INSERT INTO author_profiles VALUES($1,'confirmed',now(),'{\"about\":\"Обжарка кофе\"}',NULL,NULL)",
      [id],
    );
    if (opts.allowed !== false)
      await pg.query(
        "INSERT INTO daily_script_canary_users VALUES($1,true,now()+interval '1 hour')",
        [id],
      );
    if (opts.opted !== false)
      await pg.query(
        "INSERT INTO daily_script_settings(user_id,account_key,enabled,daily_count,time_zone,lang) VALUES($1,'author',true,$2,'UTC','ru')",
        [id, opts.count ?? 2],
      );
    return id;
  }
  function stage(fetcher = fakeProvider()) {
    const deps = { db: vi.fn(async () => db), fetcher };
    const handler = createDailyScriptCanaryHandler(env, deps);
    return {
      ...deps,
      access: (id: string) => dailyScriptCanaryGate(id, env, deps),
      tick: async () => {
        const response = await handler(input());
        return { status: response.status, ...(await response.json()) };
      },
    };
  }
  const spent = async () =>
    (
      await pg.query<{ total: number }>(
        "SELECT coalesce(sum(reserved_microusd),0)::int AS total FROM daily_script_spend_reservations",
      )
    ).rows[0]!.total;
  const balance = async (id: string) =>
    (
      await pg.query<{ balance: number }>("SELECT balance FROM fixture_credits WHERE user_id=$1", [
        id,
      ])
    ).rows[0]!.balance;

  it("keeps all users off with an absent or expired price approval", async () => {
    const id = await person();
    const s = stage();
    expect(await s.access(id)).toBe("not_configured");
    expect(await s.tick()).toEqual({ status: 503, state: "disabled" });
    await policy(cost, cost, "-1 second");
    expect(await s.access(id)).toBe("not_configured");
    expect(await s.tick()).toEqual({ status: 503, state: "disabled" });
    expect(s.fetcher).not.toHaveBeenCalled();
    expect(await spent()).toBe(0);
  });

  it.each([1, 2, 3])(
    "only an opted-in canary receives %i scripts and reserves before one call",
    async (count) => {
      await policy();
      const allowed = await person({ count });
      const outside = await person({ allowed: false });
      const notOpted = await person({ opted: false });
      const provider = fakeProvider();
      const seen: number[] = [];
      const s = stage(
        vi.fn(async (url, init) => {
          seen.push(await spent());
          return provider(url, init);
        }),
      );
      expect(await s.access(allowed)).toBeNull();
      expect(await s.access(outside)).toBe("not_configured");
      expect(await s.access(notOpted)).toBeNull(); // may opt in, but has no job yet.
      expect(await s.tick()).toMatchObject({ status: 200, ready: 1 });
      expect(await s.tick()).toMatchObject({ status: 200, ready: 0 });
      expect(s.fetcher).toHaveBeenCalledTimes(1);
      expect(seen).toEqual([cost]);
      const [url, req] = s.fetcher.mock.calls[0]!;
      expect(url).toBe("https://api.x.ai/v1/chat/completions");
      expect(req?.redirect).toBe("error");
      expect(req?.headers).toHaveProperty("Authorization", "Bearer " + key);
      const body = JSON.parse(String(req?.body));
      expect(body).toMatchObject({
        n: 1,
        stream: false,
        max_tokens: 500 * count + 250,
        model: DAILY_CANARY_MODEL,
      });
      expect(body).not.toHaveProperty("tools");
      expect(req?.body).toContain("Обжарка кофе");
      expect(req?.body).not.toContain(allowed);
      const { rows } = await pg.query<{ user_id: string; scripts: unknown[] }>(
        "SELECT user_id,scripts FROM daily_script_batches",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]?.user_id).toBe(allowed);
      expect(rows[0]?.scripts).toHaveLength(count);
      expect(await balance(allowed)).toBe(17);
      expect(await balance(outside)).toBe(17);
    },
  );

  it("caps spend across scopes and users; removing a user cannot restore shared capacity", async () => {
    await policy(2 * cost);
    const first = await person();
    for (const [id, name] of [
      ["scope-a", "one"],
      ["scope-b", "two"],
    ]) {
      await pg.query("INSERT INTO social_accounts VALUES($1,'instagram',$2,$3)", [first, id, name]);
      await pg.query(
        "INSERT INTO account_analyses VALUES($1,$2,'completed',now(),'Мой профиль кофе')",
        [first, "instagram:" + id],
      );
      await pg.query(
        "INSERT INTO daily_script_settings(user_id,account_key,enabled,daily_count,time_zone,lang) VALUES($1,$2,true,2,'UTC','ru')",
        [first, "instagram:" + id],
      );
    }
    const s = stage();
    expect(await s.tick()).toMatchObject({ ready: 1, skipped: 2 });
    expect(await spent()).toBe(cost);
    const second = await person();
    expect(await s.tick()).toMatchObject({ ready: 1 });
    expect(await spent()).toBe(2 * cost);
    await pg.query("DELETE FROM auth.users WHERE id=$1", [second]);
    const third = await person();
    expect(await s.tick()).toMatchObject({ ready: 0, skipped: 1 });
    expect(await spent()).toBe(2 * cost);
    expect(s.fetcher).toHaveBeenCalledTimes(2);
    expect(await balance(third)).toBe(17);
  });

  it("keeps the reserve after a provider failure with no retry or delivery", async () => {
    await policy();
    const id = await person();
    const s = stage(fakeProvider(async () => new Response("synthetic 400", { status: 400 })));
    expect(await s.tick()).toMatchObject({ ready: 0, needsReview: 1 });
    expect(await s.tick()).toMatchObject({ ready: 0, needsReview: 0 });
    expect(s.fetcher).toHaveBeenCalledTimes(1);
    expect(await spent()).toBe(cost);
    expect((await pg.query("SELECT scripts FROM daily_script_batches")).rows).toEqual([
      { scripts: null },
    ]);
    expect(await balance(id)).toBe(17);
  });

  it("does not deliver after canary membership is revoked during the request", async () => {
    await policy();
    const id = await person();
    const normal = fakeProvider();
    const s = stage(
      vi.fn(async (url, init) => {
        await pg.query("UPDATE daily_script_canary_users SET enabled=false WHERE user_id=$1", [id]);
        return normal(url, init);
      }),
    );
    expect(await s.tick()).toMatchObject({ ready: 0, needsReview: 1 });
    expect(await s.access(id)).toBe("not_configured");
    expect(await spent()).toBe(cost);
    expect((await pg.query("SELECT scripts FROM daily_script_batches")).rows).toEqual([
      { scripts: null },
    ]);
  });

  it("never dispatches after a lost reservation ACK, even when the money was already reserved", async () => {
    await policy();
    await person();
    const fetcher = fakeProvider();
    const uncertain = {
      from: (table: string) => db.from(table),
      rpc: async (name: string, args: Row) => {
        const response = await db.rpc(name, args);
        if (name === "reserve_daily_script_canary_job") throw new Error("synthetic response lost");
        return response;
      },
    } as unknown as SupabaseClient;
    const run = createDailyScriptCanaryHandler(env, { db: async () => uncertain, fetcher });
    expect(await (await run(input())).json()).toMatchObject({ ready: 0, needsReview: 1 });
    expect(await (await run(input())).json()).toMatchObject({ ready: 0, needsReview: 0 });
    expect(await spent()).toBe(cost);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("accepts concurrent ticks without generating or reserving twice", async () => {
    await policy(2 * cost);
    await person();
    const s = stage();
    const runs = await Promise.all([s.tick(), s.tick(), s.tick()]);
    expect(runs.map((r) => (r as { ready?: unknown }).ready).sort()).toEqual([0, 0, 1]);
    expect(await spent()).toBe(cost);
    expect(s.fetcher).toHaveBeenCalledOnce();
  });

  it("allows the exact service role to claim, reserve and deliver to one authenticated owner", async () => {
    await policy();
    const id = await person({ count: 1 });
    const outside = await person({ allowed: false });
    await pg.exec("SET ROLE service_role");
    try {
      expect(
        (await pg.query("SELECT public.get_daily_script_canary_access($1) AS allowed", [id])).rows,
      ).toEqual([{ allowed: true }]);
      const { rows } = await pg.query<{
        jobs: { user_id: string; id: string; lease_token: string }[];
      }>("SELECT public.claim_daily_script_canary_jobs() AS jobs");
      expect(rows[0]?.jobs.map((j) => j.user_id)).toEqual([id]);
      expect(
        (await pg.query("SELECT public.claim_daily_script_canary_jobs() AS jobs")).rows,
      ).toEqual([{ jobs: [] }]);
      const job = rows[0]!.jobs[0]!;
      const params = [job.id, job.lease_token];
      expect(
        (await pg.query("SELECT public.reserve_daily_script_canary_job($1,$2) AS result", params))
          .rows,
      ).toEqual([{ result: "begun" }]);
      const scripts = JSON.stringify([{ title: "Test", hook: "Hook", script: "Hook\\nBeat" }]);
      const finish = "SELECT public.finish_daily_script_canary_job($1,$2,$3::jsonb) AS result";
      expect((await pg.query(finish, [...params, scripts])).rows).toEqual([{ result: "ready" }]);
      expect((await pg.query(finish, [...params, scripts])).rows).toEqual([
        { result: "duplicate" },
      ]);
    } finally {
      await pg.exec("RESET ROLE");
    }
    expect(await spent()).toBe(cost);
    await pg.exec("SET ROLE authenticated");
    try {
      for (const [viewer, allowed] of [
        [id, 1],
        [outside, 0],
      ] as const) {
        await pg.query("SELECT set_config('fixture.uid',$1,false)", [viewer]);
        expect(
          (await pg.query("SELECT count(*)::int AS n FROM public.daily_script_batches")).rows,
        ).toEqual([{ n: allowed }]);
      }
    } finally {
      await pg.exec("RESET ROLE");
    }
  });

  it("revokes the service role's old unmetered entry and denies direct user RPCs", async () => {
    await pg.exec("SET ROLE service_role");
    await expect(pg.query("SELECT public.claim_daily_script_jobs()")).rejects.toMatchObject({
      code: "42501",
    });
    await expect(pg.query("SELECT public.begin_daily_script_job(NULL,NULL)")).rejects.toMatchObject(
      { code: "42501" },
    );
    await expect(
      pg.query("SELECT public.finish_daily_script_job(NULL,NULL,NULL)"),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      pg.query("UPDATE public.daily_script_batches SET scripts=NULL"),
    ).rejects.toMatchObject({ code: "42501" });
    await pg.exec("RESET ROLE; SET ROLE authenticated");
    await expect(
      pg.query("SELECT public.reserve_daily_script_canary_job(NULL,NULL)"),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      pg.query("SELECT public.get_daily_script_canary_access(NULL)"),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      pg.query("SELECT * FROM public.daily_script_spend_reservations"),
    ).rejects.toMatchObject({ code: "42501" });
    await pg.exec("RESET ROLE");
  });
});
