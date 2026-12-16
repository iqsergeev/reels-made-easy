import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBillingTrialAdapter, type BillingTrialRpc } from "@/lib/billing-v2-trial.server";

type Postgres = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
const dbModule = process.env["XREELS_PGLITE_MODULE"];

describe.skipIf(!dbModule)(
  "v2 successful own-footage Reel quota + real worker completion SQL",
  () => {
    let db: Postgres;
    let trial: ReturnType<typeof createBillingTrialAdapter>;

    beforeAll(async () => {
      const { PGlite } = (await import(/* @vite-ignore */ dbModule!)) as {
        PGlite: new () => Postgres;
      };
      db = new PGlite();
      await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE SCHEMA storage;
      CREATE TABLE auth.users (id uuid PRIMARY KEY,email text NOT NULL);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
      CREATE TABLE storage.objects (
        bucket_id text NOT NULL, name text NOT NULL, owner_id text, PRIMARY KEY (bucket_id,name)
      );
      -- Minimal fixture for the historically applied DDL in 0002/0003 and kind in 0016.
      CREATE TABLE public.reel_batches (
        id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id),
        kind text NOT NULL DEFAULT 'standard', template_id uuid,
        status text NOT NULL DEFAULT 'queued', source_count integer NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.reel_batch_assets (
        id uuid PRIMARY KEY, batch_id uuid NOT NULL REFERENCES reel_batches(id) ON DELETE CASCADE,
        object_path text NOT NULL, content_type text NOT NULL, created_at timestamptz NOT NULL
      );
      CREATE TABLE public.reel_batch_outputs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        batch_id uuid NOT NULL REFERENCES reel_batches(id) ON DELETE CASCADE,
        object_path text NOT NULL UNIQUE, sequence integer NOT NULL, hook_text text NOT NULL
      );
    `);
      for (const migration of [
        "0000_subscription_profiles",
        "0004_render_worker_api",
        "0098_billing_v2_storage",
        "0099_billing_v2_start_checkout",
        "0100_billing_v2_trial_reels",
      ]) {
        await db.exec(await readFile(`drizzle/migrations/${migration}.sql`, "utf8"));
      }
      const rpc: BillingTrialRpc = async (...[operation, args]) => {
        const subjects = [args.p_user_id, args.p_batch_id];
        let result: { rows: { data: string }[] };
        switch (operation) {
          case "reserve_billing_v2_trial_reels":
            result = await db.query(
              "SELECT public.reserve_billing_v2_trial_reels($1,$2,$3) AS data",
              [...subjects, args.p_verified_upload_asset_ids],
            );
            break;
          case "complete_billing_v2_trial_reels":
            result = await db.query(
              "SELECT public.complete_billing_v2_trial_reels($1,$2,$3::jsonb) AS data",
              [...subjects, JSON.stringify(args.p_outputs)],
            );
            break;
          case "settle_billing_v2_trial_reels":
            result = await db.query(
              "SELECT public.settle_billing_v2_trial_reels($1,$2) AS data",
              subjects,
            );
            break;
          case "cancel_billing_v2_trial_reels":
            result = await db.query(
              "SELECT public.cancel_billing_v2_trial_reels($1,$2) AS data",
              subjects,
            );
            break;
        }
        return { data: result.rows[0]?.data, error: null };
      };
      trial = createBillingTrialAdapter({ enabled: true, rpc });
    }, 30_000);
    afterAll(async () => db?.close());

    async function enable() {
      await db.exec(`
      INSERT INTO public.billing_v2_switch (trial_enabled) VALUES (true)
      ON CONFLICT(singleton) DO UPDATE SET trial_enabled=true
    `);
    }
    async function owner(
      opts: { enrolled?: boolean; legacy?: boolean; paid?: "basic" | "full" } = {},
    ) {
      const id = randomUUID();
      await db.query("INSERT INTO auth.users (id,email) VALUES ($1,$2)", [
        id,
        `${id}@example.invalid`,
      ]);
      if (opts.legacy) {
        await db.query(
          "UPDATE profiles SET subscription_status='cancelled',lava_contract_id=$1 WHERE user_id=$2",
          [randomUUID(), id],
        );
      }
      if (opts.paid) {
        const now = Date.now();
        await db.query(
          `
        INSERT INTO billing_v2_accounts
          (user_id,version,plan,provider,recurring_contract_id,period_start_ms,period_end_ms,credit_grant,credit_balance)
        VALUES ($1,1,$2,'sandbox-local',$3,$4,$5,$6,$7)
      `,
          [
            id,
            opts.paid,
            randomUUID(),
            now - 60_000,
            now + 60_000,
            opts.paid === "full" ? 2500 : 0,
            opts.paid === "full" ? 1749 : 0,
          ],
        );
      } else if (opts.enrolled !== false) {
        await db.query("INSERT INTO billing_v2_accounts (user_id) VALUES ($1)", [id]);
      }
      return id;
    }
    async function job(
      userId: string,
      size: number,
      options: {
        kind?: string;
        mime?: string;
        actor?: string;
        state?: string;
      } = {},
    ) {
      const batchId = randomUUID();
      await db.query(
        "INSERT INTO reel_batches(id,user_id,source_count,kind,status) VALUES ($1,$2,$3,$4,$5)",
        [batchId, userId, size, options.kind ?? "standard", options.state ?? "queued"],
      );
      const assets: string[] = [];
      for (let i = 0; i < size; i += 1) {
        const asset = randomUUID();
        assets.push(asset);
        const path = `${userId}/test-${asset}.mp4`;
        await db.query(
          "INSERT INTO reel_batch_assets (id,batch_id,object_path,content_type,created_at) VALUES ($1,$2,$3,$4,$5)",
          [
            asset,
            batchId,
            path,
            options.mime ?? "video/mp4",
            new Date(1700000000000 + i).toISOString(),
          ],
        );
        await db.query("INSERT INTO storage.objects VALUES ('reel-source-videos',$1,$2)", [
          path,
          options.actor ?? userId,
        ]);
      }
      return {
        subject: { userId, batchId },
        reserve: { userId, batchId, verifiedUploadAssetIds: assets },
      };
    }
    async function processing(id: string) {
      await db.query("UPDATE reel_batches SET status='processing' WHERE id=$1", [id]);
    }
    async function fail(id: string) {
      await db.query("UPDATE reel_batches SET status='failed' WHERE id=$1", [id]);
    }
    async function complete(subject: { userId: string; batchId: string }, sequences: number[]) {
      await processing(subject.batchId);
      const outputs = sequences.map((sequence) => ({
        object_path: `${subject.userId}/${subject.batchId}/reel-${sequence}.mp4`,
        hook_text: "Хук",
        sequence,
      }));
      for (const { object_path } of outputs) {
        await db.query("INSERT INTO storage.objects VALUES ('reel-ready-videos',$1,NULL)", [
          object_path,
        ]);
      }
      const result = await db.query<{ ok: boolean }>(
        "SELECT public.complete_reel_batch($1,$2::jsonb) AS ok",
        [subject.batchId, JSON.stringify(outputs)],
      );
      expect(result.rows[0]?.ok).toBe(true);
    }
    async function counts(userId: string) {
      const { rows } = await db.query<{ used: number; held: number }>(
        `
      SELECT (SELECT count(*)::int FROM billing_v2_trial_outputs o
        JOIN billing_v2_trial_jobs j ON j.batch_id=o.batch_id WHERE j.user_id=$1) AS used,
        (SELECT coalesce(sum(cardinality(j.asset_ids)),0)::int FROM billing_v2_trial_jobs j
          WHERE j.user_id=$1 AND j.state='reserved') AS held
    `,
        [userId],
      );
      return rows[0];
    }

    it("does not reserve, settle or cancel anything with the DB gate off", async () => {
      const id = await owner();
      const one = await job(id, 1);
      expect(await trial.reserve(one.reserve)).toBe("disabled");
      expect(await trial.settle(one.subject)).toBe("disabled");
      expect(await trial.cancel(one.subject)).toBe("disabled");
      expect(await counts(id)).toEqual({ used: 0, held: 0 });
    });

    it("reserves atomically by anticipated output count; repeats and concurrent requests never exceed five", async () => {
      await enable();
      const id = await owner();
      const tooBig = await job(id, 6);
      expect(await trial.reserve(tooBig.reserve)).toBe("invalid");
      const a = await job(id, 3);
      const b = await job(id, 3);
      expect(
        (await Promise.all([trial.reserve(a.reserve), trial.reserve(b.reserve)])).sort(),
      ).toEqual(["limit", "reserved"]);
      expect(await counts(id)).toEqual({ used: 0, held: 3 });
      const c = await job(id, 2);
      expect(await trial.reserve(c.reserve)).toBe("reserved");
      expect(await trial.reserve(c.reserve)).toBe("reserved");
      expect(await trial.reserve((await job(id, 1)).reserve)).toBe("limit");
      expect(await counts(id)).toEqual({ used: 0, held: 5 });
    });

    it("consumes only persisted successful sequences, never on a repeated callback or deletion", async () => {
      await enable();
      const id = await owner();
      const a = await job(id, 5);
      expect(await trial.reserve(a.reserve)).toBe("reserved");
      expect(await trial.settle(a.subject)).toBe("pending");
      await complete(a.subject, [1, 4]);
      expect(await trial.settle(a.subject)).toBe("settled");
      expect(await trial.settle(a.subject)).toBe("duplicate");
      expect(await trial.cancel(a.subject)).toBe("conflict");
      const { rows } = await db.query(
        "SELECT sequence FROM billing_v2_trial_outputs WHERE batch_id=$1 ORDER BY sequence",
        [a.subject.batchId],
      );
      expect(rows).toEqual([{ sequence: 1 }, { sequence: 4 }]);
      // User deleting a result or whole production project must not restore quota.
      await db.query("DELETE FROM reel_batches WHERE id=$1", [a.subject.batchId]);
      expect(await trial.settle(a.subject)).toBe("duplicate");
      expect(await counts(id)).toEqual({ used: 2, held: 0 });
      expect(await trial.reserve((await job(id, 4)).reserve)).toBe("limit");
      const rest = await job(id, 3);
      expect(await trial.reserve(rest.reserve)).toBe("reserved");
      await complete(rest.subject, [1, 2, 3]);
      expect(await trial.settle(rest.subject)).toBe("settled");
      expect(await counts(id)).toEqual({ used: 5, held: 0 });
      expect(await trial.reserve((await job(id, 1)).reserve)).toBe("limit");
    });

    it("atomically completes and settles; rolls ready back if worker emits an unreserved sequence", async () => {
      await enable();
      const id = await owner();
      const a = await job(id, 1);
      expect(await trial.reserve(a.reserve)).toBe("reserved");
      await processing(a.subject.batchId);
      const output = (sequence: number) => ({
        object_path: `${id}/${a.subject.batchId}/reel-${sequence}.mp4`,
        hook_text: "Хук",
        sequence,
      });
      for (const sequence of [1, 2]) {
        await db.query("INSERT INTO storage.objects VALUES ('reel-ready-videos',$1,NULL)", [
          output(sequence).object_path,
        ]);
      }
      expect(await trial.complete({ ...a.subject, outputs: [output(2)] })).toBe(
        "storage_unavailable",
      );
      expect(await counts(id)).toEqual({ used: 0, held: 1 });
      expect(
        (await db.query("SELECT status FROM reel_batches WHERE id=$1", [a.subject.batchId]))
          .rows[0],
      ).toEqual({ status: "processing" });
      expect(
        (await db.query("SELECT id FROM reel_batch_outputs WHERE batch_id=$1", [a.subject.batchId]))
          .rows,
      ).toHaveLength(0);
      expect(await trial.complete({ ...a.subject, outputs: [output(1)] })).toBe("settled");
      expect(await trial.complete({ ...a.subject, outputs: [output(1)] })).toBe("duplicate");
      expect(await counts(id)).toEqual({ used: 1, held: 0 });
    });

    it("releases failed attempts and leaves a new immutable job ID available for retry", async () => {
      await enable();
      const id = await owner();
      const first = await job(id, 5);
      expect(await trial.reserve(first.reserve)).toBe("reserved");
      await processing(first.subject.batchId);
      expect(await trial.reserve(first.reserve)).toBe("reserved");
      await fail(first.subject.batchId);
      expect(await trial.settle(first.subject)).toBe("released");
      expect(await trial.settle(first.subject)).toBe("duplicate");
      await db.query("UPDATE reel_batches SET status='queued' WHERE id=$1", [
        first.subject.batchId,
      ]);
      expect(await trial.reserve(first.reserve)).toBe("conflict");
      expect(await counts(id)).toEqual({ used: 0, held: 0 });
      const retry = await job(id, 5);
      expect(await trial.reserve(retry.reserve)).toBe("reserved");
      await complete(retry.subject, [2]);
      expect(await trial.settle(retry.subject)).toBe("settled");
      expect(await counts(id)).toEqual({ used: 1, held: 0 });
    });

    it("cancels the exact queued job but not a claimed, an unreserved or another account's batch", async () => {
      await enable();
      const a = await owner();
      const b = await owner();
      const queued = await job(a, 2);
      expect(await trial.reserve(queued.reserve)).toBe("reserved");
      expect(await trial.cancel({ ...queued.subject, userId: b })).toBe("not_found");
      expect(await trial.cancel(queued.subject)).toBe("released");
      expect(await trial.cancel(queued.subject)).toBe("duplicate");
      expect(await counts(a)).toEqual({ used: 0, held: 0 });

      const claimed = await job(a, 2, { state: "processing" });
      expect(await trial.reserve(claimed.reserve)).toBe("conflict");
      const own = await job(a, 5);
      expect(await trial.reserve(own.reserve)).toBe("reserved");
      expect(await trial.settle({ ...own.subject, userId: b })).toBe("not_found");
      await processing(own.subject.batchId);
      expect(await trial.cancel(own.subject)).toBe("conflict");
      expect(await trial.reserve((await job(b, 5)).reserve)).toBe("reserved");
    });

    it("does not trust a ready status, altered source manifest, wrong sequence or missing output blob", async () => {
      await enable();
      const id = await owner();
      const one = await job(id, 1);
      expect(await trial.reserve(one.reserve)).toBe("reserved");
      await db.query("UPDATE reel_batches SET status='ready' WHERE id=$1", [one.subject.batchId]);
      expect(await trial.settle(one.subject)).toBe("unverifiable");
      // Run the existing SQL completion, but its sequence may exceed reserved inputs.
      await complete(one.subject, [2]);
      expect(await trial.settle(one.subject)).toBe("unverifiable");
      expect(await counts(id)).toEqual({ used: 0, held: 1 });

      const two = await job(id, 2);
      expect(await trial.reserve(two.reserve)).toBe("reserved");
      await complete(two.subject, [1, 2]);
      await db.query(
        "DELETE FROM storage.objects WHERE bucket_id='reel-ready-videos' AND name=$1",
        [`${id}/${two.subject.batchId}/reel-2.mp4`],
      );
      expect(await trial.settle(two.subject)).toBe("unverifiable");
      await db.query("DELETE FROM reel_batches WHERE id=$1", [two.subject.batchId]);
      expect(await trial.settle(two.subject)).toBe("unverifiable");
      expect(await counts(id)).toEqual({ used: 0, held: 3 });
    });

    it("rejects model-generated/unverified, other owner's video, photo, and non-background manifests", async () => {
      await enable();
      const id = await owner();
      const other = await owner();
      for (const options of [
        { kind: "reach" },
        { kind: "cuts" },
        { mime: "image/png" },
        { actor: other },
      ]) {
        expect(await trial.reserve((await job(id, 1, options)).reserve)).toBe("ineligible");
      }
      const a = await job(id, 2);
      expect(
        await trial.reserve({ ...a.reserve, verifiedUploadAssetIds: [randomUUID(), randomUUID()] }),
      ).toBe("ineligible");
      expect(await trial.reserve({ ...a.reserve, userId: other })).toBe("not_found");
      expect(await counts(id)).toEqual({ used: 0, held: 0 });
    });

    it("keeps all mutations service-only; even service cannot write quota tables directly", async () => {
      const checks = (
        await db.query(`
        SELECT has_function_privilege('authenticated', 'public.reserve_billing_v2_trial_reels(uuid,uuid,uuid[])','EXECUTE') AS "reserve",
          has_function_privilege('authenticated','public.complete_billing_v2_trial_reels(uuid,uuid,jsonb)','EXECUTE') AS "complete",
          has_function_privilege('anon','public.cancel_billing_v2_trial_reels(uuid,uuid)','EXECUTE') AS "cancel",
          has_function_privilege('authenticated','public.settle_billing_v2_trial_reels(uuid,uuid)','EXECUTE') AS "settle",
          has_function_privilege('service_role','public.complete_billing_v2_trial_reels(uuid,uuid,jsonb)','EXECUTE') AS "worker",
          has_table_privilege('service_role','public.billing_v2_trial_jobs','INSERT,UPDATE,DELETE') AS "job",
          has_table_privilege('service_role','public.billing_v2_trial_outputs','INSERT,UPDATE,DELETE') AS "receipt"
      `)
      ).rows[0];
      expect(checks).toEqual({
        reserve: false,
        complete: false,
        cancel: false,
        settle: false,
        worker: true,
        job: false,
        receipt: false,
      });
    });

    it("leaves old contracts and active v2 limits/credit balance intact, does not auto-enroll", async () => {
      await enable();
      const notEnrolled = await owner({ enrolled: false });
      expect(await trial.reserve((await job(notEnrolled, 1)).reserve)).toBe("not_enrolled");
      const old = await owner({ legacy: true, enrolled: false });
      expect(await trial.reserve((await job(old, 1)).reserve)).toBe("legacy");
      for (const paid of ["basic", "full"] as const) {
        const id = await owner({ paid });
        const a = await job(id, 2);
        expect(await trial.reserve(a.reserve)).toBe("unlimited");
        expect(await counts(id)).toEqual({ used: 0, held: 0 });
        expect(
          (await db.query("SELECT credit_balance FROM billing_v2_accounts WHERE user_id=$1", [id]))
            .rows[0],
        ).toEqual({ credit_balance: paid === "full" ? 1749 : 0 });
      }
    });
  },
);
