import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

type Postgres = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
// Только отдельный in-memory PostgreSQL. Не подключается к Supabase.
const modulePath = process.env["XREELS_PGLITE_MODULE"];
describe.skipIf(!modulePath)("Резерв дневных сценариев и RLS", () => {
  let db: Postgres;
  beforeAll(async () => {
    const { PGlite } = (await import(/* @vite-ignore */ modulePath!)) as {
      PGlite: new () => Postgres;
    };
    db = new PGlite();
    await db.exec(
      "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('app.fixture_owner')::uuid $$; GRANT USAGE ON SCHEMA auth TO authenticated;",
    );
    const migration = await readFile("drizzle/migrations/0103_daily_scripts.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
  }, 30000);
  afterAll(async () => {
    await db?.close();
  });
  async function fixture() {
    const uid = randomUUID();
    await db.exec("RESET ROLE");
    await db.query("INSERT INTO auth.users VALUES ($1)", [uid]);
    await db.exec("SET ROLE service_role");
    await db.query(
      "INSERT INTO daily_script_settings(user_id,account_key,daily_count,time_zone,lang) VALUES ($1,'author',1,'UTC','ru')",
      [uid],
    );
    return uid;
  }
  const enabled = (uid: string, on = true) =>
    db.query("UPDATE daily_script_settings SET enabled=$2 WHERE user_id=$1", [uid, on]);
  const claim = (uid: string, delta = 0) =>
    db.query(
      "INSERT INTO daily_script_batches(user_id,account_key,local_day,daily_count,time_zone,lang) VALUES ($1,'author',(now() AT TIME ZONE 'UTC')::date + $2::int,1,'UTC','ru')",
      [uid, delta],
    );
  const finish = (uid: string) =>
    db.query("UPDATE daily_script_batches SET scripts=$2::jsonb WHERE user_id=$1", [
      uid,
      JSON.stringify([{ title: "Утро", hook: "Кофе?", script: "Кофе?\nПроверь обжарку." }]),
    ]);
  it("выключено по умолчанию, нельзя повторять день или записывать после отказа", async () => {
    const uid = await fixture();
    await expect(claim(uid)).rejects.toThrow("Inactive");
    await enabled(uid);
    await expect(claim(uid, -1)).rejects.toThrow("Inactive");
    await claim(uid);
    await expect(claim(uid)).rejects.toMatchObject({ code: "23505" });
    await enabled(uid, false);
    await expect(finish(uid)).rejects.toThrow("Inactive");
  });
  it("человек видит только свои готовые записи и не может менять настройки или подменять выдачу", async () => {
    const uid = await fixture();
    await enabled(uid);
    await claim(uid);
    await finish(uid);
    await expect(finish(uid)).rejects.toThrow("Invalid daily script transition");
    const another = await fixture();
    await enabled(another);
    await claim(another);
    await db.exec("SET ROLE authenticated");
    const as = async (owner: string) => {
      await db.query("SELECT set_config('app.fixture_owner',$1,false)", [owner]);
      return (await db.query("SELECT user_id FROM daily_script_batches")).rows;
    };
    expect(await as(another)).toEqual([]);
    expect(await as(uid)).toEqual([{ user_id: uid }]);
    await expect(db.exec("UPDATE daily_script_settings SET enabled=true")).rejects.toMatchObject({
      code: "42501",
    });
    await expect(claim(uid)).rejects.toMatchObject({ code: "42501" });
    await db.exec("SET ROLE anon");
    await expect(db.exec("SELECT * FROM daily_script_batches")).rejects.toMatchObject({
      code: "42501",
    });
  });
});
