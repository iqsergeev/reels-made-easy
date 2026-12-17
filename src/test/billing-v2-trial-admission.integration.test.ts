import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createBillingTrialAdmission,
  type BillingTrialAdmissionRpc,
} from "@/lib/billing-v2-trial-admission.server";

import { resolveBillingRelease, type BillingReleaseRpc } from "@/lib/billing-v2-release.server";

type Postgres = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
type Receipt = {
  actorId: string;
  uploadId: string;
  origin: "authenticated_direct_upload";
  objectId: string;
  version: string;
  sizeBytes: number;
  inspection: "valid_mp4";
};
const dbModule = process.env["XREELS_PGLITE_MODULE"];
const headerFixture = new TextEncoder().encode("\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2");
const path = (userId: string, uploadId: string) => `${userId}/_xreels_v2_trial/${uploadId}.mp4`;

describe.skipIf(!dbModule)("v2 staged upload/submit + deployed worker SQL", () => {
  let db: Postgres;
  let rpc: BillingTrialAdmissionRpc;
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
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version text NOT NULL DEFAULT 'v1',
        bucket_id text NOT NULL, name text NOT NULL, metadata jsonb, UNIQUE(bucket_id,name)
      );
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      GRANT USAGE ON SCHEMA storage TO authenticated;
      GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
      CREATE POLICY ambient_test_access ON storage.objects FOR ALL TO authenticated USING (true) WITH CHECK (true);
      CREATE TABLE public.reel_batches (
        id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id),
        kind text NOT NULL DEFAULT 'standard', template_id uuid,
        status text NOT NULL DEFAULT 'queued', source_count integer NOT NULL,
        lang text NOT NULL DEFAULT 'ru', created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.reel_batch_assets (
        id uuid PRIMARY KEY, batch_id uuid NOT NULL REFERENCES reel_batches(id) ON DELETE CASCADE,
        object_path text NOT NULL UNIQUE, content_type text NOT NULL, created_at timestamptz NOT NULL,
        file_name text NOT NULL, file_size integer NOT NULL, hook_text text
      );
      ALTER TABLE public.reel_batch_assets ENABLE ROW LEVEL SECURITY;
      GRANT INSERT ON public.reel_batch_assets TO authenticated;
      CREATE POLICY ambient_test_assets ON public.reel_batch_assets FOR INSERT TO authenticated WITH CHECK (true);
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
      "0101_billing_v2_trial_admission",
      "0105_billing_v2_release_boundary",
    ]) {
      await db.exec(await readFile(`drizzle/migrations/${migration}.sql`, "utf8"));
    }
    rpc = async (...[operation, args]) => {
      const result =
        operation === "record_billing_v2_trial_upload"
          ? await db.query<{ data: string }>(
              "SELECT public.record_billing_v2_trial_upload($1,$2,$3,$4,$5,$6) AS data",
              [
                args.p_user_id,
                args.p_upload_id,
                args.p_object_id,
                args.p_version,
                args.p_size,
                args.p_sha256,
              ],
            )
          : await db.query<{ data: string }>(
              "SELECT public.submit_billing_v2_trial_batch($1,$2,$3,$4::jsonb) AS data",
              [args.p_user_id, args.p_batch_id, args.p_lang, JSON.stringify(args.p_manifest)],
            );
      return { data: result.rows[0]?.data, error: null };
    };
  }, 30_000);
  afterAll(async () => db?.close());

  async function enable() {
    await db.exec(`
      INSERT INTO public.billing_v2_switch (trial_enabled,trial_admission_enabled) VALUES(true,true)
      ON CONFLICT(singleton) DO UPDATE SET trial_enabled=true,trial_admission_enabled=true
    `);
  }
  async function owner(legacy = false) {
    const id = randomUUID();
    await db.query("INSERT INTO auth.users (id,email) VALUES ($1,$2)", [
      id,
      `${id}@example.invalid`,
    ]);
    if (legacy)
      await db.query(
        "UPDATE profiles SET subscription_status='active',lava_contract_id=$1 WHERE user_id=$2",
        [randomUUID(), id],
      );
    await db.query("INSERT INTO billing_v2_accounts (user_id) VALUES ($1)", [id]);
    return id;
  }
  const readRelease: BillingReleaseRpc = async (_name, args) => {
    const { rows } = await db.query<{ data: unknown }>(
      "SELECT public.read_billing_v2_release_member($1,$2) AS data",
      [args.p_user_id, args.p_email],
    );
    return { data: rows[0]?.data, error: null };
  };

  it("isolates old, genuinely new, ambiguous and unqueryable cohorts in actual SQL", async () => {
    const legacy = await owner(true);
    const fresh = await owner();
    const notEnrolled = randomUUID();
    await db.query("INSERT INTO auth.users (id,email) VALUES ($1,$2)", [
      notEnrolled,
      `${notEnrolled}@example.invalid`,
    ]);
    await db.exec(`
      INSERT INTO billing_v2_switch (enabled,trial_enabled,trial_admission_enabled)
        VALUES(false,true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=false;
    `);
    expect(await resolveBillingRelease(true, { userId: fresh }, readRelease)).toEqual({
      kind: "unavailable",
    });
    expect(await resolveBillingRelease(true, { userId: legacy }, readRelease)).toEqual({
      kind: "legacy",
    });
    expect(await resolveBillingRelease(true, { userId: notEnrolled }, readRelease)).toEqual({
      kind: "legacy",
    });
    expect(
      await resolveBillingRelease(true, { email: "not-an-account@example.invalid" }, readRelease),
    ).toEqual({ kind: "unavailable" });
    await db.exec("UPDATE billing_v2_switch SET enabled = true");
    expect(
      await resolveBillingRelease(
        true,
        { email: `${fresh.toUpperCase()}@example.invalid` },
        readRelease,
      ),
    ).toMatchObject({
      kind: "v2",
      plan: "free",
      credits: null,
      remainingTrial: 5,
      initialCheckout: true,
    });
    const bid = randomUUID();
    await db.query(
      `
      INSERT INTO billing_v2_trial_jobs (batch_id,user_id,asset_ids,source_paths)
        VALUES($1,$2,$3,ARRAY['a','b','c'])
    `,
      [bid, fresh, [randomUUID(), randomUUID(), randomUUID()]],
    );
    await db.query(
      `
      INSERT INTO billing_v2_trial_outputs (batch_id,sequence,output_id) VALUES ($1,1,$2)
    `,
      [bid, randomUUID()],
    );
    expect(await resolveBillingRelease(true, { userId: fresh }, readRelease)).toMatchObject({
      credits: null,
      remainingTrial: 2,
    });
    await db.query("UPDATE billing_v2_trial_jobs SET state = 'settled' WHERE batch_id = $1", [bid]);
    expect(await resolveBillingRelease(true, { userId: fresh }, readRelease)).toMatchObject({
      credits: null,
      remainingTrial: 4,
    });
    await db.exec("SET ROLE authenticated");
    try {
      await expect(
        readRelease("read_billing_v2_release_member", { p_user_id: fresh, p_email: null }),
      ).rejects.toThrow(/permission denied/i);
    } finally {
      await db.exec("RESET ROLE");
    }
  });

  it("keeps historical renewals separate and disables dual-contract or ambiguous accounts", async () => {
    const ended = await owner();
    await db.query(
      "UPDATE profiles SET subscription_status='cancelled',subscription_expires_at=now() WHERE user_id = $1",
      [ended],
    );
    expect(await resolveBillingRelease(true, { userId: ended }, readRelease)).toEqual({
      kind: "legacy",
    });
    const dual = await owner(true);
    const now = Date.now();
    await db.query(
      `
      UPDATE billing_v2_accounts SET version=1, plan='full', provider='sandbox-test',
        recurring_contract_id=$1, period_start_ms=$2, period_end_ms=$3, credit_grant=2500,credit_balance=2498
        WHERE user_id=$4
    `,
      [randomUUID(), now - 1000, now + 86_400_000, dual],
    );
    expect(await resolveBillingRelease(true, { userId: dual }, readRelease)).toEqual({
      kind: "unavailable",
    });
  });

  function entry(userId: string, receiptMap = new Map<string, Receipt>()) {
    const credentials = randomUUID();
    function post(auth: string = credentials) {
      return new Request("https://xreels-test.invalid/admission", {
        method: "POST",
        headers: { Authorization: auth },
      });
    }
    const finalizeOwnUpload = vi.fn(
      async ({ userId, uploadId }: { userId: string; uploadId: string }) => {
        const receipt = receiptMap.get(uploadId);
        if (!receipt || receipt.actorId !== userId) return null;
        return {
          receipt,
          readBytes: async function* () {
            yield headerFixture.subarray(0, 8);
            yield headerFixture.subarray(8);
          },
        };
      },
    );
    const adapter = createBillingTrialAdmission({
      enabled: true,
      rpc,
      admissionIsEnabled: async () =>
        (
          await db.query<{ enabled: boolean }>(
            "SELECT trial_enabled AND trial_admission_enabled AS enabled FROM billing_v2_switch WHERE singleton",
          )
        ).rows[0]?.enabled === true,
      finalizeOwnUpload,
      authenticate: async (req) =>
        req.headers.get("authorization") === credentials ? userId : null,
    });
    function submit(uploads: readonly Receipt[], requestId = randomUUID()) {
      return adapter.submit(post(), {
        requestId,
        lang: "ru",
        assets: uploads.map((upload, i) => ({ uploadId: upload.uploadId, hook: `Хук ${i + 1}` })),
      });
    }
    async function staged() {
      const upload: Receipt = {
        actorId: userId,
        uploadId: randomUUID(),
        origin: "authenticated_direct_upload",
        objectId: randomUUID(),
        version: randomUUID(),
        sizeBytes: headerFixture.byteLength,
        inspection: "valid_mp4",
      };
      await db.query(
        "INSERT INTO storage.objects (id,version,bucket_id,name,metadata) VALUES ($1,$2,'reel-source-videos',$3,$4)",
        [
          upload.objectId,
          upload.version,
          path(userId, upload.uploadId),
          JSON.stringify({ size: upload.sizeBytes, mimetype: "video/mp4" }),
        ],
      );
      receiptMap.set(upload.uploadId, upload);
      return upload;
    }
    async function sealed() {
      const upload = await staged();
      expect(await adapter.seal(post(), { uploadId: upload.uploadId })).toBe("sealed");
      return upload;
    }
    return { post, submit, staged, sealed, adapter, finalizeOwnUpload, receiptMap };
  }
  async function claim() {
    return (
      await db.query<{ id: string; user_id: string }>("SELECT * FROM public.claim_reel_batch()")
    ).rows[0];
  }

  it("uses both database gates and no default service or worker action", async () => {
    await db.exec("DELETE FROM billing_v2_switch");
    const id = await owner();
    const f = entry(id);
    const upload = await f.staged();
    const deps = {
      rpc: vi.fn(),
      authenticate: vi.fn(),
      finalizeOwnUpload: vi.fn(),
      admissionIsEnabled: vi.fn(),
    };
    expect(
      await createBillingTrialAdmission(deps).seal(f.post(), { uploadId: upload.uploadId }),
    ).toBe("disabled");
    expect(deps.authenticate).not.toHaveBeenCalled();
    expect(deps.finalizeOwnUpload).not.toHaveBeenCalled();
    expect(deps.rpc).not.toHaveBeenCalled();
    expect(await f.adapter.seal(f.post(), { uploadId: upload.uploadId })).toBe("disabled");
    expect(f.finalizeOwnUpload).not.toHaveBeenCalled();
    expect(await f.submit([upload])).toBe("disabled");
    expect(await claim()).toBeUndefined();
  });

  it("seals only authenticated trusted ingress bytes and binds them to the frozen storage version", async () => {
    await enable();
    const f = entry(await owner());
    const upload = await f.staged();
    expect(await f.adapter.seal(f.post("invalid"), { uploadId: upload.uploadId })).toBe(
      "unauthenticated",
    );
    expect(await f.adapter.seal(f.post(), { uploadId: upload.uploadId, verified: true })).toBe(
      "invalid",
    );
    expect(f.finalizeOwnUpload).not.toHaveBeenCalled();
    expect(await f.adapter.seal(f.post(), { uploadId: randomUUID() })).toBe("unverified");
    f.receiptMap.set(upload.uploadId, { ...upload, sizeBytes: upload.sizeBytes - 1 });
    expect(await f.adapter.seal(f.post(), { uploadId: upload.uploadId })).toBe("unverified");
    f.receiptMap.set(upload.uploadId, { ...upload, objectId: randomUUID() });
    expect(await f.adapter.seal(f.post(), { uploadId: upload.uploadId })).toBe("unverified");
    f.receiptMap.set(upload.uploadId, upload);
    expect(await f.adapter.seal(f.post(), { uploadId: upload.uploadId })).toBe("sealed");
    expect(await f.adapter.seal(f.post(), { uploadId: upload.uploadId })).toBe("sealed");
    expect(
      (
        await db.query("SELECT sha256,size_bytes FROM billing_v2_trial_uploads WHERE id=$1", [
          upload.uploadId,
        ])
      ).rows,
    ).toEqual([
      {
        sha256: createHash("sha256").update(headerFixture).digest("hex"),
        size_bytes: upload.sizeBytes,
      },
    ]);
    // Simulates a privileged Platform overwrite. A new version never inherits the receipt.
    await db.query("UPDATE storage.objects SET version='altered' WHERE id=$1", [upload.objectId]);
    expect(await f.submit([upload])).toBe("unverified");
    expect(await claim()).toBeUndefined();
  });

  it("makes queue/reservation visible together to the unchanged claim and exact completion SQL", async () => {
    await enable();
    const id = await owner();
    const f = entry(id);
    const one = await f.sealed();
    const two = await f.sealed();
    expect(await claim()).toBeUndefined();
    const batch = randomUUID();
    expect(await f.submit([one, two], batch)).toBe("queued");
    expect(await f.submit([one, two], batch)).toBe("duplicate");
    expect(await f.submit([two, one], batch)).toBe("conflict");
    expect(await f.submit([one], randomUUID())).toBe("conflict");
    expect(await claim()).toEqual({ id: batch, user_id: id });
    expect(await claim()).toBeUndefined();
    const { rows } = await db.query(
      "SELECT object_path FROM reel_batch_assets WHERE batch_id=$1 ORDER BY created_at,id",
      [batch],
    );
    expect(rows).toEqual([
      { object_path: path(id, one.uploadId) },
      { object_path: path(id, two.uploadId) },
    ]);
    expect(
      (
        await db.query(
          "SELECT state,cardinality(asset_ids) AS n FROM billing_v2_trial_jobs WHERE batch_id=$1",
          [batch],
        )
      ).rows,
    ).toEqual([{ state: "reserved", n: 2 }]);
    const object_path = `${id}/${batch}/reel-2.mp4`;
    await db.query("INSERT INTO storage.objects (bucket_id,name) VALUES ('reel-ready-videos',$1)", [
      object_path,
    ]);
    const output = JSON.stringify([{ object_path, hook_text: "Хук 2", sequence: 2 }]);
    expect(
      (
        await db.query("SELECT public.complete_billing_v2_trial_reels($1,$2,$3::jsonb) AS data", [
          id,
          batch,
          output,
        ])
      ).rows,
    ).toEqual([{ data: "settled" }]);
    expect(
      (await db.query("SELECT sequence FROM billing_v2_trial_outputs WHERE batch_id=$1", [batch]))
        .rows,
    ).toEqual([{ sequence: 2 }]);
  });

  it("rejects foreign uploads, legacy accounts, and unapplied quota; never creates a claimable orphan", async () => {
    await enable();
    const user = await owner();
    const foreign = entry(await owner());
    const f = entry(user);
    const other = await foreign.sealed();
    expect(await f.submit([other])).toBe("unverified");
    const old = entry(await owner(true));
    expect(await old.submit([other])).toBe("legacy");
    const uploads: Receipt[] = [];
    for (let n = 0; n < 6; n += 1) uploads.push(await f.sealed());
    const a = randomUUID();
    const b = randomUUID();
    expect(
      (await Promise.all([f.submit(uploads.slice(0, 3), a), f.submit(uploads.slice(3), b)])).sort(),
    ).toEqual(["limit", "queued"]);
    const won = await claim();
    expect([a, b]).toContain(won?.id);
    expect(await claim()).toBeUndefined();
    expect(
      (await db.query("SELECT count(*)::int AS n FROM reel_batches WHERE user_id=$1", [user])).rows,
    ).toEqual([{ n: 1 }]);
    expect(
      (
        await db.query("SELECT count(*)::int AS n FROM billing_v2_trial_jobs WHERE user_id=$1", [
          user,
        ])
      ).rows,
    ).toEqual([{ n: 1 }]);
  });

  it("rolls back partially inserted rows and reservation if a manifest insert conflicts", async () => {
    await enable();
    const id = await owner();
    const f = entry(id);
    const one = await f.sealed();
    const two = await f.sealed();
    const conflict = randomUUID();
    const batch = randomUUID();
    await db.query(
      "INSERT INTO reel_batches(id,user_id,status,source_count) VALUES ($1,$2,'failed',1)",
      [conflict, id],
    );
    await db.query(
      `INSERT INTO reel_batch_assets
      (id,batch_id,object_path,content_type,created_at,file_name,file_size)
      VALUES ($1,$2,$3,'video/mp4',now(),'sealed.mp4',10)`,
      [randomUUID(), conflict, path(id, two.uploadId)],
    );
    expect(await f.submit([one, two], batch)).toBe("conflict");
    for (const table of ["reel_batches", "reel_batch_assets", "billing_v2_trial_jobs"]) {
      const field = table === "reel_batches" ? "id" : "batch_id";
      expect(
        (await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${field}=$1`, [batch])).rows,
      ).toEqual([{ n: 0 }]);
    }
    expect(await claim()).toBeUndefined();
  });

  it("blocks member changes under the sealed prefix without disturbing legacy storage access", async () => {
    await enable();
    const id = await owner();
    const f = entry(id);
    const own = await f.sealed();
    const p = path(id, own.uploadId);
    const legacyBatch = randomUUID();
    await db.query(
      "INSERT INTO reel_batches(id,user_id,status,source_count) VALUES ($1,$2,'failed',1)",
      [legacyBatch, id],
    );
    const browserAsset = (path: string) =>
      db.query(
        `INSERT INTO reel_batch_assets(id,batch_id,object_path,content_type,created_at,file_name,file_size)
       VALUES($1,$2,$3,'video/mp4',now(),'test.mp4',6)`,
        [randomUUID(), legacyBatch, path],
      );
    await db.exec("SET ROLE authenticated");
    try {
      expect(
        (await db.query("SELECT id FROM storage.objects WHERE name=$1", [p])).rows,
      ).toHaveLength(0);
      expect(
        (
          await db.query(
            "UPDATE storage.objects SET version='tampered' WHERE name=$1 RETURNING id",
            [p],
          )
        ).rows,
      ).toHaveLength(0);
      expect(
        (await db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING id", [p])).rows,
      ).toHaveLength(0);
      await expect(browserAsset(p)).rejects.toThrow();
      await browserAsset(`${id}/legacy-asset.mp4`);
      await expect(
        db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('reel-source-videos',$1)", [
          path(id, randomUUID()),
        ]),
      ).rejects.toThrow();
      expect(
        (
          await db.query(
            "INSERT INTO storage.objects(bucket_id,name) VALUES('reel-source-videos',$1) RETURNING name",
            [`${id}/ordinary.mp4`],
          )
        ).rows,
      ).toEqual([{ name: `${id}/ordinary.mp4` }]);
    } finally {
      await db.exec("RESET ROLE");
    }
    expect(await f.submit([own])).toBe("queued");
    expect(await claim()).toBeDefined();
  });
});
