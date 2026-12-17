import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ProductionEditor, ProductionKindsGrid } from "@/components/cabinet/ProductionStart";
import {
  dailyScriptSources,
  getDailyScriptFeed,
  setDailyScriptSettings,
} from "@/lib/daily-script-feed.functions";
import { readDailyScope } from "@/lib/daily-script-feed";
import { readDailyFeed, stagedDailyScriptGate } from "@/lib/daily-script-feed.server";
import type { DailyModelRequest } from "@/lib/daily-script-model.server";
import { createDailyScriptWorkerForDb } from "@/lib/daily-script-worker.server";
import { LangProvider } from "@/lib/i18n";
import { libraryDayKey } from "@/lib/library-groups";

vi.mock("@/lib/daily-script-feed.functions", () => ({
  dailyScriptSources: vi.fn(),
  getDailyScriptFeed: vi.fn(),
  setDailyScriptSettings: vi.fn(),
}));
vi.mock("@/lib/daily-text-library-copy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/daily-text-library-copy")>()),
  DAILY_TEXT_LIBRARY_ENABLED: true,
}));

type Pg = {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, args?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
};
type RecordRow = Record<string, unknown>;

// Adapter implements only the local SELECT and named RPCs that the real
// Supabase client uses in this flow. No network, billing adapter or live keys.
function localQueries(pg: Pg) {
  function from(table: string) {
    if (
      ![
        "social_accounts",
        "profiles",
        "author_profiles",
        "account_analyses",
        "daily_script_settings",
        "daily_script_batches",
      ].includes(table)
    )
      throw new Error("Unapproved fixture table");
    const conditions: string[] = [];
    const parameters: unknown[] = [];
    let columns = "";
    let ordering = "";
    function name(value: string) {
      if (!/^[a-z_]+$/u.test(value)) throw new Error("Unapproved fixture column");
      return value;
    }
    const load = (limit: number) =>
      pg.query<RecordRow>(
        "SELECT " +
          columns +
          " FROM public." +
          table +
          (conditions.length ? " WHERE " + conditions.join(" AND ") : "") +
          ordering +
          " LIMIT " +
          limit,
        parameters,
      );
    const chain = {
      select(fields: string) {
        columns = fields
          .split(",")
          .map((f) => (name(f) === "local_day" ? "local_day::text AS local_day" : f))
          .join(",");
        return chain;
      },
      eq(column: string, value: unknown) {
        parameters.push(value);
        conditions.push(name(column) + " = $" + parameters.length);
        return chain;
      },
      not(column: string, predicate: string, value: unknown) {
        if (predicate !== "is" || value !== null) throw new Error("Unapproved fixture filter");
        conditions.push(name(column) + " IS NOT NULL");
        return chain;
      },
      order(column: string, { ascending }: { ascending: boolean }) {
        ordering = " ORDER BY " + name(column) + (ascending ? " ASC" : " DESC");
        return chain;
      },
      async limit(n: number) {
        if (n !== 7) throw new Error("Unexpected feed horizon");
        return { data: (await load(n)).rows };
      },
      async maybeSingle() {
        const { rows } = await load(2);
        return rows.length > 1 ? { error: "Non unique" } : { data: rows[0] ?? null };
      },
    };
    return chain;
  }
  async function rpc(fn: string, args: RecordRow) {
    const sig = {
      claim_daily_script_jobs: "",
      begin_daily_script_job: "$1,$2",
      hold_daily_script_job: "$1,$2",
      finish_daily_script_job: "$1,$2,$3::jsonb",
    } as const;
    if (!Object.hasOwn(sig, fn)) throw new Error("Unapproved fixture RPC");
    const params = fn === "claim_daily_script_jobs" ? [] : [args["p_id"], args["p_token"]];
    if (fn === "finish_daily_script_job") params.push(JSON.stringify(args["p_scripts"]));
    const signature = sig[fn as keyof typeof sig];
    const { rows } = await pg.query<RecordRow>(
      "SELECT public." + fn + "(" + signature + ") AS result",
      params,
    );
    return { data: rows[0]?.["result"], error: null };
  }
  return { from, rpc } as unknown as SupabaseClient;
}

function ProductionEntry() {
  const [picked, setPicked] = useState(false);
  return (
    <LangProvider initialLang="ru" initialSource="saved">
      {picked ? (
        <ProductionEditor
          kind="teleprompter"
          onBack={() => setPicked(false)}
          onCreated={() => {}}
          onOpenChat={() => {}}
        />
      ) : (
        <ProductionKindsGrid onPick={(kind) => setPicked(kind === "teleprompter")} />
      )}
    </LangProvider>
  );
}

const pgModule = process.env["XREELS_PGLITE_MODULE"];
const schedulerToken = "synthetic-daily-integration-test-token-only";
const accountId = "coffee";
const accountScope = "instagram:" + accountId;
const stories = [
  { title: "Настраиваем помол", hook: "Помол меняет вкус.", beats: ["Попробуй средний помол."] },
  {
    title: "Сравниваем фильтры",
    hook: "Одинаковый кофе звучит по-разному.",
    beats: ["Сравни фильтры дома."],
  },
  {
    title: "Меняем температуру",
    hook: "Слишком горячая вода мешает.",
    beats: ["Остуди воду на пару градусов."],
  },
];
const tick = () =>
  new Request("https://xreels-stage.invalid/daily-scheduler", {
    method: "POST",
    headers: { authorization: "Bearer " + schedulerToken },
  });

describe.skipIf(!pgModule)(
  "Daily text library: exact scoped memory, isolated scheduler and user entry",
  () => {
    let pg: Pg;
    let db: SupabaseClient;
    beforeAll(async () => {
      const { PGlite } = (await import(/* @vite-ignore */ pgModule!)) as { PGlite: new () => Pg };
      pg = new PGlite();
      await pg.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('fixture.uid')::uuid $$;
      CREATE TABLE social_accounts(user_id uuid, platform text, zernio_account_id text, username text);
      CREATE TABLE profiles(user_id uuid, zernio_account_id text, instagram_username text);
      CREATE TABLE author_profiles(user_id uuid, status text, confirmed_at timestamptz, profile jsonb, memory_portrait text, memory_portrait_at timestamptz);
      CREATE TABLE account_analyses(user_id uuid, account_key text, status text, analyzed_at timestamptz, brand_profile text);
      CREATE TABLE fixture_credits(user_id uuid PRIMARY KEY, balance integer);
    `);
      for (const id of ["0103_daily_scripts", "0104_daily_script_scheduler"])
        await pg.exec(await readFile("drizzle/migrations/" + id + ".sql", "utf8"));
      db = localQueries(pg);
    }, 30_000);
    afterAll(() => pg?.close());
    afterEach(async () => {
      cleanup();
      vi.clearAllMocks();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      if (pg)
        await pg.exec(
          "TRUNCATE auth.users, social_accounts, profiles, author_profiles, account_analyses, fixture_credits, daily_script_worker_policy CASCADE",
        );
    });
    async function scope(count: number) {
      const userId = randomUUID();
      const another = randomUUID();
      await pg.query("INSERT INTO auth.users VALUES($1),($2)", [userId, another]);
      await pg.query("INSERT INTO fixture_credits VALUES($1, 17)", [userId]);
      await pg.query(
        "INSERT INTO social_accounts VALUES($1,'instagram',$2,'coffee_studio'),($1,'instagram','other','other'),($3,'instagram',$2,'other_coffee')",
        [userId, accountId, another],
      );
      await pg.query(
        `
      INSERT INTO account_analyses VALUES
        ($1,$2,'completed',now(),'Домашний кофе'),
        ($1,'instagram:other','completed',now(),'Чужая рыбалка'),
        ($3,$2,'completed',now(),'Чужая керамика')
    `,
        [userId, accountScope, another],
      );
      await pg.query(
        "INSERT INTO author_profiles VALUES($1,'confirmed',now(),'{\"about\":\"Общая распаковка\"}',NULL,NULL)",
        [userId],
      );
      await pg.query(
        `INSERT INTO daily_script_settings
      (user_id,account_key,enabled,daily_count,time_zone,lang,selected_topics)
      VALUES($1,$2,true,$3,'UTC','ru',ARRAY['Домашний кофе'])`,
        [userId, accountScope, count],
      );
      await pg.exec("INSERT INTO daily_script_worker_policy VALUES (true,true,0,24,1,30,3,10,3)");
      return userId;
    }
    const admit = async () => "allowed" as const;
    const config = {
      enabled: true,
      schedulerToken,
      authorize: admit,
    };
    const sandboxModel = { surface: "responses" as const, model: "sandbox/local-test" };

    it.each([1, 2, 3])(
      "generates %i scripts once from the selected account and opens the real speech reader",
      async (count) => {
        const userId = await scope(count);
        const dispatch = vi.fn(async (_req: DailyModelRequest, _id: string) =>
          JSON.stringify({ scripts: stories.slice(0, count) }),
        );
        const blockedFetch = vi.fn(() => Promise.reject(new Error("No external IO in this test")));
        vi.stubGlobal("fetch", blockedFetch);
        const run = createDailyScriptWorkerForDb(db, {
          ...config,
          provider: { mode: "sandbox", model: sandboxModel, dispatch },
        });
        const check = () => readDailyFeed(db, { userId, accountId }, stagedDailyScriptGate);
        await expect(check()).resolves.toMatchObject({ availability: "paused", days: [] });
        expect(await (await run(tick())).json()).toMatchObject({ ready: 1 });
        expect(await (await run(tick())).json()).toMatchObject({ ready: 0 });
        expect(dispatch).toHaveBeenCalledOnce();
        const request = dispatch.mock.calls[0]![0];
        const prompt = JSON.parse(request.input);
        expect(prompt).toMatchObject({
          author: { format: "script", source: "analysis", facts: { topic: "Домашний кофе" } },
          requestedTopics: ["Домашний кофе"],
        });
        expect(prompt.angles).toHaveLength(count);
        expect(request.input).not.toMatch(/рыбалка|керамика|Общая распаковка/);
        const result = await check();
        expect(result?.days[0]).toMatchObject({ day: libraryDayKey(Date.now(), "UTC") });
        expect(result?.days[0]?.scripts).toHaveLength(count);
        expect(result?.days[0]?.scripts[count - 1]?.script).toBe(
          [stories[count - 1]!.hook, ...stories[count - 1]!.beats].join("\n"),
        );

        vi.mocked(dailyScriptSources).mockResolvedValue([
          { id: accountId, username: "coffee_studio" },
        ]);
        vi.mocked(getDailyScriptFeed).mockImplementation((request) =>
          readDailyFeed(
            db,
            { userId, accountId: readDailyScope.parse(request?.data).accountId },
            stagedDailyScriptGate,
          ),
        );
        render(<ProductionEntry />);
        fireEvent.click(screen.getByTestId("production-kind-teleprompter"));
        const select = await screen.findByRole("combobox", { name: "Источник подборки" });
        fireEvent.change(select, { target: { value: "ig:" + accountId } });
        const story = stories[count - 1]!;
        await screen.findByText(story.title);
        const cards = within(screen.getByTestId("daily-today")).getAllByTestId("open-teleprompter");
        expect(cards).toHaveLength(count);
        expect(cards[count - 1]).toHaveTextContent("Разбор @coffee_studio");
        fireEvent.click(cards[count - 1]!);
        expect(await screen.findByTestId("speech-current")).toHaveTextContent(story.hook);
        const reader = within(screen.getByRole("dialog", { name: "Телесуфлёр" }));
        fireEvent.click(reader.getByRole("button", { name: "Дальше" }));
        expect(reader.getByTestId("speech-current")).toHaveTextContent(story.beats[0]!);
        expect(reader.queryByLabelText("Предпросмотр с фронтальной камеры")).toBeNull();
        expect(setDailyScriptSettings).not.toHaveBeenCalled();
        expect(dispatch).toHaveBeenCalledOnce();
        expect(blockedFetch).not.toHaveBeenCalled();
        expect(
          (await pg.query("SELECT balance FROM fixture_credits WHERE user_id=$1", [userId])).rows,
        ).toEqual([{ balance: 17 }]);
      },
    );

    it.each(["expired", "future", "disconnected"] as const)(
      "blocks %s selected Instagram context without falling back to another source",
      async (kind) => {
        const userId = await scope(2);
        if (kind === "disconnected") {
          await pg.query(
            "DELETE FROM social_accounts WHERE user_id = $1 AND zernio_account_id = $2",
            [userId, accountId],
          );
        } else {
          await pg.query(
            "UPDATE account_analyses SET analyzed_at = $3 WHERE user_id = $1 AND account_key = $2",
            [
              userId,
              accountScope,
              new Date(Date.now() + (kind === "expired" ? -31 : 1) * 86_400_000).toISOString(),
            ],
          );
        }
        vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
        const gate = vi.fn(async () => null);
        const result = await readDailyFeed(db, { userId, accountId }, gate);
        expect(result).toMatchObject({ availability: "needs_profile", days: [] });
        expect(gate).not.toHaveBeenCalled();
        const dispatch = vi.fn();
        const run = createDailyScriptWorkerForDb(db, {
          ...config,
          provider: { mode: "sandbox", model: sandboxModel, dispatch },
        });
        expect(await (await run(tick())).json()).toMatchObject({ ready: 0, skipped: 1 });
        expect(dispatch).not.toHaveBeenCalled();
        expect(
          (await pg.query("SELECT COUNT(*)::int AS n FROM daily_script_batches")).rows,
        ).toEqual([{ n: 0 }]);
      },
    );

    it("does not claim work without its own provider and never delivers or retries after an ambiguous provider failure", async () => {
      const userId = await scope(2);
      const noProvider = createDailyScriptWorkerForDb(db, config);
      expect(await (await noProvider(tick())).json()).toEqual({ state: "disabled" });
      expect((await pg.query("SELECT count(*)::int AS n FROM daily_script_jobs")).rows).toEqual([
        { n: 0 },
      ]);
      const dispatch = vi.fn(async () => {
        throw new Error("synthetic transport unavailable");
      });
      const run = createDailyScriptWorkerForDb(db, {
        ...config,
        provider: { mode: "sandbox", model: sandboxModel, dispatch },
      });
      expect(await (await run(tick())).json()).toMatchObject({ ready: 0, needsReview: 1 });
      expect(await (await run(tick())).json()).toMatchObject({ ready: 0, needsReview: 0 });
      expect(dispatch).toHaveBeenCalledOnce();
      vi.stubEnv("XREELS_DAILY_SCRIPTS", "true");
      const result = await readDailyFeed(db, { userId, accountId }, stagedDailyScriptGate);
      expect(result).toMatchObject({ availability: "paused", days: [] });
      expect(
        (await pg.query("SELECT balance FROM fixture_credits WHERE user_id=$1", [userId])).rows,
      ).toEqual([{ balance: 17 }]);
    });
  },
);
