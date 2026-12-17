/** Run against an isolated PGlite installation: PGLITE_MODULE=/abs/path/to/pglite/dist/index.js node scripts/test-verified-full-credit-grants.mjs */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.PGLITE_MODULE ?? "@electric-sql/pglite");
const db = new PGlite();
const id = (n) => `9cd11111-1111-4111-8111-${String(n).padStart(12, "0")}`;
const [root,user,product,offer,renew,otherUser,otherRoot,otherOffer,late] =
  Array.from({length:9}, (_,i) => id(i + 1));
try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY);
    INSERT INTO auth.users VALUES ('${user}'), ('${otherUser}');`);
  await db.exec(await readFile(new URL("../drizzle/migrations/0101_verified_full_credit_grants.sql", import.meta.url), "utf8"));
  const first = [root,root,user,product,offer,"first",499000,"RUB","2026-12-18T00:00:00Z","2027-01-17T00:00:00Z"];
  const rolled = [root,renew,user,product,offer,"renewal",499000,"RUB","2027-01-17T00:00:00Z","2027-02-16T00:00:00Z"];
  const record = async (args) => (await db.query("SELECT public.record_verified_full_credit_grant($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS result",args)).rows[0].result;
  assert.equal(await record(first), "closed");
  await db.exec(`UPDATE public.verified_full_credit_settings SET enabled=true, full_product_id='${product}', full_offer_id='${offer}';`);
  assert.equal(await record(first), "unbound");
  await db.exec(`SET ROLE service_role; INSERT INTO public.verified_full_contracts (root_contract_id,user_id,product_id,offer_id)
      VALUES ('${root}','${user}','${product}','${offer}'), ('${otherRoot}','${user}','${product}','${offer}');`);
  assert.equal(await record(rolled), "retry_first_missing");
  assert.equal(await record(first.with(6,169000)), "invalid");
  assert.equal(await record(first.with(7,"EUR")), "invalid");
  assert.equal(await record(first.with(4,otherOffer)), "closed");
  assert.equal(await record(first.with(2,otherUser)), "unbound");
  assert.equal(await record(first), "granted");
  assert.equal(await record(first), "duplicate");
  assert.equal(await record(first.with(9,"2027-01-18T00:00:00Z")), "conflict");
  assert.equal(await record([otherRoot,otherRoot,...first.slice(2)]), "conflict");
  assert.equal(await record(rolled), "granted");
  assert.equal(await record(rolled), "duplicate");
  assert.equal(await record(rolled.with(1,late)), "conflict");
  const {rows} = await db.query("SELECT credits FROM public.verified_full_credit_grants ORDER BY paid_period_start");
  assert.deepEqual(rows,[{credits:2500},{credits:2500}]);
  await assert.rejects(db.exec("DELETE FROM public.verified_full_credit_grants"), /permission denied/);
  await db.exec("RESET ROLE; SET ROLE authenticated");
  await assert.rejects(record(first), /permission denied/);
  console.log("Full credit accounting: 17 assertions passed; no checkout/network.");
} finally { await db.close(); }
