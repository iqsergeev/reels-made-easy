import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthorContextInput } from "@/lib/author-context";
import type { DailyModelRequest } from "@/lib/daily-script-model.server";
import {
  createDailyScriptWorker,
  type DailyScriptWorkerRpc,
} from "@/lib/daily-script-worker.server";

type Postgres = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, args?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
type Lease = {
  id: string;
  lease_token: string;
  user_id: string;
  local_day: string;
  account_key: string;
};
const pg = process.env["XREELS_PGLITE_MODULE"];
const token = "stage-dummy-no-real-scheduler-credentials";

describe.skipIf(!pg)(
  "isolated daily worker: authenticated tick + PostgreSQL lease/budget + fake model",
  () => {
    let db: Postgres;
    let call: DailyScriptWorkerRpc;
    beforeAll(async () => {
      const { PGlite } = (await import(/* @vite-ignore */ pg!)) as { PGlite: new () => Postgres };
      db = new PGlite();
      await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('fixture.uid')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
    `);
      for (const id of ["0103_daily_scripts", "0104_daily_script_scheduler"])
        await db.exec(await readFile(`drizzle/migrations/${id}.sql`, "utf8"));
      call = async (...[name, args]) => {
        let value: { rows: { data: unknown }[] };
        switch (name) {
          case "claim_daily_script_jobs":
            value = await db.query("SELECT public.claim_daily_script_jobs() AS data");
            break;
          case "begin_daily_script_job":
            value = await db.query("SELECT public.begin_daily_script_job($1,$2) AS data", [
              args.p_id,
              args.p_token,
            ]);
            break;
          case "hold_daily_script_job":
            value = await db.query("SELECT public.hold_daily_script_job($1,$2) AS data", [
              args.p_id,
              args.p_token,
            ]);
            break;
          case "finish_daily_script_job":
            value = await db.query(
              "SELECT public.finish_daily_script_job($1,$2,$3::jsonb) AS data",
              [args.p_id, args.p_token, JSON.stringify(args.p_scripts)],
            );
            break;
        }
        return { data: value.rows[0]?.data, error: null };
      };
    }, 30_000);
    afterAll(async () => db?.close());
    beforeEach(async () => {
      await db.exec("RESET ROLE; DELETE FROM auth.users; DELETE FROM daily_script_worker_policy");
    });
    async function policy(
      opts: {
        from?: number;
        to?: number;
        user?: number;
        global?: number;
        claim?: number;
        maxBatch?: number;
      } = {},
    ) {
      await db.query(
        `INSERT INTO public.daily_script_worker_policy
      (enabled,local_start_hour,local_end_hour,max_claims,lease_seconds,max_batch_scripts,max_jobs_per_utc_day,max_scripts_per_user_utc_day)
      VALUES(true,$1,$2,$3,30,$4,$5,$6)`,
        [
          opts.from ?? 0,
          opts.to ?? 24,
          opts.claim ?? 5,
          opts.maxBatch ?? 3,
          opts.global ?? 100,
          opts.user ?? 10,
        ],
      );
    }
    async function user() {
      const id = randomUUID();
      await db.query("INSERT INTO auth.users VALUES($1)", [id]);
      return id;
    }
    async function opt(userId: string, account: string, count = 2, zone = "UTC", enabled = true) {
      await db.query(
        `INSERT INTO daily_script_settings
      (user_id,account_key,enabled,daily_count,time_zone,lang) VALUES($1,$2,$3,$4,$5,'ru')`,
        [userId, account, enabled, count, zone],
      );
    }
    const stories = [
      {
        title: "Разный заголовок",
        hook: "Зачем вы делаете это?",
        beats: ["Посмотри на первую причину."],
      },
      {
        title: "Другая тема",
        hook: "Начните с нового примера",
        beats: ["Собери идеи и проверь эффект."],
      },
      { title: "Третий взгляд", hook: "Почему так проще?", beats: ["Выбери действие на сегодня."] },
    ];
    function stage(override: Partial<Parameters<typeof createDailyScriptWorker>[0]> = {}) {
      const context = vi.fn(async (req: AuthorContextInput) => {
        const topic = req.accountId ?? "My author";
        return {
          facts: { topic },
          sources: ["analysis" as const],
          input: JSON.stringify({ facts: { topic } }),
          instructions: "Use trusted scoped profile.",
        };
      });
      const dispatch = vi.fn(async (req: DailyModelRequest, _key: string) => {
        const n = (JSON.parse(req.input) as { angles: unknown[] }).angles.length;
        return JSON.stringify({ scripts: stories.slice(0, n) });
      });
      const authorize = vi.fn<
        NonNullable<Parameters<typeof createDailyScriptWorker>[0]["authorize"]>
      >(async () => "allowed");
      const run = createDailyScriptWorker({
        enabled: true,
        schedulerToken: token,
        authorize,
        context,
        rpc: call,
        provider: {
          mode: "sandbox",
          model: { surface: "responses", model: "sandbox/dummy" },
          dispatch,
        },
        ...override,
      });
      async function tick(init?: RequestInit) {
        const response = await run(
          new Request("https://xreels-stage.invalid/daily-scheduler", {
            method: "POST",
            headers: { authorization: `Bearer ${token}` },
            ...init,
          }),
        );
        return { status: response.status, ...(await response.json()) };
      }
      return { dispatch, authorize, context, tick, run };
    }
    async function batches() {
      return (
        await db.query<{
          user_id: string;
          account_key: string;
          local_day: string;
          daily_count: number;
          scripts: unknown;
        }>(
          "SELECT user_id,account_key,local_day::text,daily_count,scripts FROM daily_script_batches ORDER BY account_key",
        )
      ).rows;
    }
    async function claimOne() {
      const data = (await call("claim_daily_script_jobs", {})).data as Lease[];
      expect(data).toHaveLength(1);
      return data[0]!;
    }
    const args = (j: Lease) => ({ p_id: j.id, p_token: j.lease_token });

    it("fails closed before DB or provider if application policy/config or auth is missing", async () => {
      const missing = vi.fn();
      const off = stage({ enabled: false, rpc: missing });
      expect(await off.tick()).toEqual({ status: 503, state: "disabled" });
      expect(missing).not.toHaveBeenCalled();
      const unsupported = stage({
        rpc: missing,
        provider: {
          mode: "sandbox",
          model: { surface: "responses", model: "gpt-real" },
          dispatch: vi.fn(),
        },
      });
      expect(await unsupported.tick()).toEqual({ status: 503, state: "disabled" });
      const on = stage({ rpc: missing });
      expect(await on.tick({ headers: { authorization: "Bearer wrong" } })).toEqual({
        status: 401,
        state: "unauthorized",
      });
      expect(await on.tick({ body: JSON.stringify({ account: "forged" }) })).toEqual({
        status: 400,
        state: "unexpected_body",
      });
      expect(missing).not.toHaveBeenCalled();
      const s = stage();
      await opt(await user(), "author");
      expect(await s.tick()).toEqual({ status: 503, state: "disabled" });
      expect(s.context).not.toHaveBeenCalled();
      expect(s.dispatch).not.toHaveBeenCalled();
      expect(await batches()).toHaveLength(0);
    });

    it("authenticates and counts distinct opted-in scopes in their exact local dates, not server timezone", async () => {
      await policy();
      const a = await user(),
        b = await user(),
        c = await user();
      await opt(a, "instagram:first", 2, "Pacific/Kiritimati");
      await db.query("UPDATE daily_script_settings SET selected_topics=$1 WHERE user_id=$2", [
        ["Монтаж", "Хуки"],
        a,
      ]);
      await opt(a, "instagram:future_news", 1, "Pacific/Kiritimati");
      await db.query(
        "UPDATE daily_script_settings SET source_mode='memory_plus_news' WHERE user_id=$1 AND account_key='instagram:future_news'",
        [a],
      );
      await opt(b, "author", 1, "America/Los_Angeles");
      await opt(a, "instagram:disabled", 2, "Pacific/Kiritimati", false);
      await opt(b, "instagram:unknown_zone", 2, "Not/AZone");
      await opt(c, "instagram:exceeds_cap", 4, "UTC");
      const s = stage();
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 2,
        skipped: 0,
        needsReview: 0,
      });
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 0,
        needsReview: 0,
      });
      const rows = await batches();
      expect(
        rows.map(({ user_id, account_key, daily_count }) => [user_id, account_key, daily_count]),
      ).toEqual([
        [b, "author", 1],
        [a, "instagram:first", 2],
      ]);
      for (const [actor, zone] of [
        [a, "Pacific/Kiritimati"],
        [b, "America/Los_Angeles"],
      ]) {
        const local = (
          await db.query<{ day: string }>(
            "SELECT (statement_timestamp() AT TIME ZONE $1)::date::text AS day",
            [zone],
          )
        ).rows[0]?.day;
        expect(rows.find((r) => r.user_id === actor)?.local_day).toBe(local);
      }
      const model = s.dispatch.mock.calls.find(([req]) => req.userId === a)!;
      const prompt = JSON.parse(model[0].input);
      expect(prompt).toMatchObject({
        author: { facts: { topic: "first" } },
        requestedTopics: ["Монтаж", "Хуки"],
      });
      expect(prompt).not.toHaveProperty("key");
      expect(model[0].maxOutputTokens).toBe(1250);
      expect(s.dispatch.mock.calls.length).toBe(2);
    });

    it("waits for the configured local window and never queues a catch-up for a missing day", async () => {
      const hour = (
        await db.query<{ hour: number }>(
          "SELECT extract(hour FROM (now() AT TIME ZONE 'UTC'))::int AS hour",
        )
      ).rows[0]!.hour;
      const other = (hour + 8) % 24;
      await policy({ from: other, to: other + 1 });
      await opt(await user(), "author", 2, "UTC");
      const s = stage();
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 0,
        needsReview: 0,
      });
      expect(s.dispatch).not.toHaveBeenCalled();
      expect(await batches()).toHaveLength(0);
    });

    it("reissues only expired pre-call leases; an old holder token cannot start a second call", async () => {
      await policy();
      await opt(await user(), "author");
      const a = await claimOne();
      await db.query(
        "UPDATE daily_script_jobs SET lease_until=now()-interval '1 second' WHERE id=$1",
        [a.id],
      );
      const b = await claimOne();
      expect(b.id).toBe(a.id);
      expect(b.lease_token).not.toBe(a.lease_token);
      expect((await call("begin_daily_script_job", args(a))).data).toBe("stale");
      expect((await call("begin_daily_script_job", args(b))).data).toBe("begun");
      await db.query(
        "UPDATE daily_script_jobs SET lease_until=now()-interval '1 second' WHERE id=$1",
        [a.id],
      );
      expect((await call("claim_daily_script_jobs", {})).data).toEqual([]);
      expect((await batches())[0]?.scripts).toBeNull();
    });

    it("parallel ticks and account budgets limit model calls and an uncertain result is never retried", async () => {
      await policy({ user: 2, global: 1, maxBatch: 2 });
      const a = await user();
      await opt(a, "instagram:first", 2);
      await opt(a, "instagram:second", 1);
      await opt(await user(), "author", 2);
      const s = stage();
      s.dispatch.mockRejectedValueOnce(new Error("fake timeout after accepted store"));
      const res = await Promise.all([s.tick(), s.tick(), s.tick()]);
      expect(res.reduce((n, x) => n + (x.needsReview ?? 0), 0)).toBe(1);
      expect(s.dispatch).toHaveBeenCalledTimes(1);
      expect((await batches())[0]?.scripts).toBeNull();
      expect(
        (await db.query("SELECT state FROM daily_script_jobs WHERE started_at IS NOT NULL")).rows,
      ).toEqual([{ state: "needs_review" }]);
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 0,
        needsReview: 0,
      });
    });

    it("enforces the per-user daily budget across accounts without blocking a different member", async () => {
      await policy({ user: 2, maxBatch: 2 });
      const a = await user(),
        b = await user();
      await opt(a, "instagram:first", 2);
      await opt(a, "instagram:second", 2);
      await opt(b, "author", 2);
      const s = stage();
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 2,
        skipped: 1,
        needsReview: 0,
      });
      expect(s.dispatch.mock.calls.map(([r]) => r.userId).sort()).toEqual([a, b].sort());
    });

    it("never delivers a stale topic selection or an unverified profile during a provider call", async () => {
      await policy();
      const id = await user();
      await opt(id, "instagram:theme", 1);
      const s = stage();
      s.dispatch.mockImplementationOnce(async () => {
        await db.query("UPDATE daily_script_settings SET selected_topics=$1 WHERE user_id=$2", [
          ["New theme"],
          id,
        ]);
        return JSON.stringify({ scripts: [stories[0]] });
      });
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 0,
        needsReview: 1,
      });
      expect((await batches())[0]?.scripts).toBeNull();
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 0,
        needsReview: 0,
      });
    });

    it("invalidates lease on opt-out/re-enable even with identical old settings", async () => {
      await policy();
      const id = await user();
      await opt(id, "author");
      const s = stage();
      s.authorize.mockImplementation(async () => {
        await db.query("UPDATE daily_script_settings SET enabled=false WHERE user_id=$1", [id]);
        await db.query("UPDATE daily_script_settings SET enabled=true WHERE user_id=$1", [id]);
        return "allowed";
      });
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 1,
        needsReview: 0,
      });
      expect(s.dispatch).not.toHaveBeenCalled();
      expect(await batches()).toHaveLength(0);
    });

    it("avoids a second charge when the begin ACK is lost and hides outputs on revocation mid-call", async () => {
      await policy();
      const old = await user();
      await opt(old, "author");
      const withLostAck: DailyScriptWorkerRpc = async (...operation) => {
        const r = await call(...operation);
        if (operation[0] === "begin_daily_script_job")
          throw new Error("fake transport lost begin ACK");
        return r;
      };
      const a = stage({ rpc: withLostAck });
      expect(await a.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 0,
        needsReview: 1,
      });
      expect(a.dispatch).not.toHaveBeenCalled();
      const next = await user();
      await opt(next, "instagram:revoked", 1);
      const b = stage();
      b.dispatch.mockImplementationOnce(async () => {
        await db.query("UPDATE daily_script_settings SET enabled=false WHERE user_id=$1", [next]);
        return JSON.stringify({ scripts: [stories[0]] });
      });
      expect(await b.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 0,
        needsReview: 1,
      });
      expect((await batches()).map((r) => r.scripts)).toEqual([null, null]);
      expect(await b.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 0,
        skipped: 0,
        needsReview: 0,
      });
    });

    it("keeps denied access uncharged and prevents authenticated browsing or mutation of worker jobs", async () => {
      await policy();
      const a = await user(),
        b = await user();
      await opt(a, "instagram:first", 2);
      await opt(b, "author", 1);
      const s = stage();
      s.authorize.mockImplementation(async ({ scope }) =>
        scope.userId === a ? "allowed" : "denied",
      );
      expect(await s.tick()).toEqual({
        status: 200,
        state: "ok",
        ready: 1,
        skipped: 1,
        needsReview: 0,
      });
      expect(s.dispatch).toHaveBeenCalledTimes(1);
      await db.exec("SET ROLE authenticated");
      try {
        await db.query("SELECT set_config('fixture.uid',$1,false)", [b]);
        expect(await batches()).toHaveLength(0);
        await expect(db.query("SELECT * FROM daily_script_jobs")).rejects.toMatchObject({
          code: "42501",
        });
        await expect(db.query("SELECT claim_daily_script_jobs()")).rejects.toMatchObject({
          code: "42501",
        });
        await db.query("SELECT set_config('fixture.uid',$1,false)", [a]);
        expect(await batches()).toHaveLength(1);
      } finally {
        await db.exec("RESET ROLE");
      }
    });
  },
);
