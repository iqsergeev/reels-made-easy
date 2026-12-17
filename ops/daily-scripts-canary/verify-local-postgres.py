#!/usr/bin/env python3
"""Exercise real PostgreSQL locks in a disposable, socket-only local database."""
import argparse
import concurrent.futures
import json
import os
from pathlib import Path
import selectors
import shutil
import subprocess
import sys
import tempfile
import time

REPO = Path(__file__).resolve().parents[2]
MIGRATIONS = (
    "0103_daily_scripts.sql",
    "0104_daily_script_scheduler.sql",
    "0106_daily_script_canary_budget.sql",
)
BINS = ("initdb", "pg_ctl", "psql")
ROLE = "SET ROLE service_role; "
COST = 2_510_000
A = "10000000-0000-4000-8000-000000000001"
B = "10000000-0000-4000-8000-000000000002"
C = "10000000-0000-4000-8000-000000000003"
PORT = "55432"
POLICY_LOCK = "SELECT 'locked' FROM public.daily_script_canary_policy WHERE singleton FOR UPDATE;"


def binaries():
    local = os.environ.get("XREELS_LOCAL_POSTGRES_BIN")
    if local:
        locations = [Path(local).expanduser().resolve()]
    else:
        found = [shutil.which(n) for n in BINS]
        if all(found):
            return dict(zip(BINS, found))
        locations = sorted(Path("/usr/lib/postgresql").glob("*/bin"), reverse=True)
    for folder in locations:
        candidates = {name: folder / name for name in BINS}
        if all(p.is_file() and os.access(p, os.X_OK) for p in candidates.values()):
            return {k: str(v) for k, v in candidates.items()}
    return None


def equal(actual, expected, fact):
    if actual != expected:
        raise RuntimeError(f"{fact}: got {actual!r}, want {expected!r}")


class Cluster:
    def __init__(self, names, temp):
        self.bins = names
        self.temp = Path(temp)
        self.socket = self.temp / "sock"
        self.data = self.temp / "data"
        self.log = self.temp / "postgres.log"
        self.socket.mkdir(mode=0o700)
        # Explicit + clean: never inherit PGHOST, PGSERVICE, PGPASSWORD or user config.
        self.env = {"PATH": os.defpath, "LC_ALL": "C", "HOME": str(self.temp)}

    def run(self, args, **kwargs):
        return subprocess.run(
            args, env=self.env, text=True, capture_output=True, timeout=30, check=True, **kwargs
        )

    def start(self):
        self.run([self.bins["initdb"], "-D", str(self.data), "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"])
        options = f"-h '' -p {PORT} -k {self.socket} -c unix_socket_permissions=0700"
        try:
            self.run([self.bins["pg_ctl"], "-D", str(self.data), "-l", str(self.log), "-o", options, "-w", "start"])
        except subprocess.CalledProcessError as error:
            details = self.log.read_text()[-4000:] if self.log.is_file() else error.stderr
            raise RuntimeError(f"Unable to start disposable PostgreSQL: {details}") from error

    def stop(self):
        if (self.data / "postmaster.pid").is_file():
            self.run([self.bins["pg_ctl"], "-D", str(self.data), "-w", "stop", "-m", "fast"])

    def args(self):
        return [
            self.bins["psql"], "-XqAtw", "-v", "ON_ERROR_STOP=1",
            "-h", str(self.socket), "-p", PORT, "-U", "postgres", "-d", "postgres",
        ]

    def sql(self, stmt, *, appname="xreels-daily-review", deny=False):
        result = subprocess.run(
            self.args() + ["-c", stmt],
            env={**self.env, "PGAPPNAME": appname, "PGOPTIONS": "-c statement_timeout=15000"},
            text=True, capture_output=True, timeout=20,
        )
        if deny:
            if result.returncode == 0 or "permission denied" not in result.stderr.lower():
                raise RuntimeError(f"Expected a permissions denial: {result.stderr.strip()}")
            return ""
        if result.returncode != 0:
            raise RuntimeError(f"Local PostgreSQL statement failed: {result.stderr.strip()}")
        return result.stdout.strip()

    def migrate(self):
        self.sql("""
          CREATE ROLE anon NOLOGIN;
          CREATE ROLE authenticated NOLOGIN;
          CREATE ROLE service_role NOLOGIN BYPASSRLS;
          CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
          CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
          AS $$ SELECT nullif(current_setting('fixture.uid',true),'')::uuid $$;
          GRANT USAGE ON SCHEMA auth TO authenticated;
        """)
        for file in MIGRATIONS:
            self.run(self.args() + ["-f", str(REPO / "drizzle" / "migrations" / file)])

    def race(self, left, right):
        """Prove both separate sessions actually wait on the same real lock."""
        blocker = subprocess.Popen(
            self.args(), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, env=self.env, text=True, bufsize=1,
        )
        try:
            blocker.stdin.write("BEGIN;\n" + POLICY_LOCK + "\n")
            blocker.stdin.flush()
            with selectors.DefaultSelector() as sel:
                sel.register(blocker.stdout, selectors.EVENT_READ)
                if not sel.select(timeout=10):
                    raise RuntimeError("Barrier did not acquire the PostgreSQL row lock")
                equal(blocker.stdout.readline().strip(), "locked", "barrier")
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                tasks = [
                    pool.submit(self.sql, left, appname="xreels-daily-race-a"),
                    pool.submit(self.sql, right, appname="xreels-daily-race-b"),
                ]
                try:
                    deadline = time.monotonic() + 10
                    while time.monotonic() < deadline:
                        found = self.sql("""
                          SELECT count(DISTINCT pid) FROM pg_stat_activity
                          WHERE application_name IN ('xreels-daily-race-a','xreels-daily-race-b')
                            AND wait_event_type='Lock'
                        """)
                        if found == "2":
                            print("Observed two distinct PostgreSQL sessions waiting for the policy row.",
                                  flush=True)
                            break
                        time.sleep(0.03)
                    else:
                        raise RuntimeError("Both contender sessions did not wait on a real lock")
                finally:
                    blocker.stdin.write("COMMIT;\n\\q\n")
                    blocker.stdin.flush()
                return [task.result(timeout=20) for task in tasks]
        finally:
            if blocker.poll() is None:
                blocker.terminate()
            blocker.communicate(timeout=10)


def exercise(pg):
    equal(pg.sql("SELECT current_setting('listen_addresses') = '' AND inet_server_addr() IS NULL"),
          "t", "private Unix socket only")
    print("Disposable PostgreSQL " + pg.sql("SHOW server_version"), flush=True)
    pg.migrate()
    equal(pg.sql(ROLE + "SELECT public.claim_daily_script_canary_jobs() IS NULL"), "t", "default-off")
    pg.sql(f"""
      INSERT INTO auth.users VALUES ('{A}'),('{B}'),('{C}');
      INSERT INTO daily_script_worker_policy VALUES (true,true,0,24,2,90,3,100,10);
      INSERT INTO daily_script_canary_policy VALUES(true,true,now()+interval '1 hour',{COST},{COST});
      INSERT INTO daily_script_canary_users VALUES
        ('{A}',true,now()+interval '1 hour'),('{B}',true,now()+interval '1 hour');
      INSERT INTO daily_script_settings(user_id,account_key,enabled,daily_count,time_zone,lang) VALUES
        ('{A}','author',true,1,'UTC','ru'),('{B}','author',true,1,'UTC','ru'),('{C}','author',true,1,'UTC','ru');
    """)
    equal(pg.sql(ROLE + f"SELECT public.get_daily_script_canary_access('{A}')"), "t", "service role admission")
    equal(pg.sql(ROLE + f"SELECT public.get_daily_script_canary_access('{C}')"), "f", "outsider")
    for rpc in [
        "claim_daily_script_canary_jobs()", "reserve_daily_script_canary_job(NULL,NULL)",
        "finish_daily_script_canary_job(NULL,NULL,NULL)", "get_daily_script_canary_access(NULL)",
    ]:
        pg.sql("SET ROLE authenticated; SELECT public." + rpc, deny=True)
    for old in [
        "claim_daily_script_jobs()", "begin_daily_script_job(NULL,NULL)", "finish_daily_script_job(NULL,NULL,NULL)",
    ]:
        pg.sql(ROLE + "SELECT public." + old, deny=True)
    pg.sql(ROLE + "UPDATE public.daily_script_batches SET scripts=NULL", deny=True)

    claim = ROLE + "SELECT public.claim_daily_script_canary_jobs()"
    returned = [json.loads(value) for value in pg.race(claim, claim)]
    equal(sorted(map(len, returned)), [0, 2], "one claim winner")
    jobs = next(value for value in returned if value)
    equal({job["user_id"] for job in jobs}, {A, B}, "only opted-in canaries claimed")
    equal(len({job["id"] for job in jobs}), 2, "unique leases")

    prefix = ROLE + "SELECT public.reserve_daily_script_canary_job("
    args = [f"'{job['id']}','{job['lease_token']}'" for job in jobs]
    decisions = pg.race(*(prefix + value + ")" for value in args))
    equal(sorted(decisions), ["begun", "limit"], "global budget admission")
    equal(pg.sql("SELECT coalesce(sum(reserved_microusd),0) FROM public.daily_script_spend_reservations"), str(COST), "one reserve")
    equal(pg.sql("SELECT count(*) FROM public.daily_script_batches"), "1", "one started batch")
    winner = decisions.index("begun")
    payload = """'[{"title":"Test","hook":"Hook","script":"Hook\\nBeat"}]'::jsonb"""
    finish = ROLE + f"SELECT public.finish_daily_script_canary_job({args[winner]}, {payload})"
    equal(sorted(pg.race(finish, finish)), ["duplicate", "ready"], "single delivery")
    user, non_owner = jobs[winner]["user_id"], jobs[1-winner]["user_id"]
    for viewer, count in [(user, "1"), (non_owner, "0"), (C, "0")]:
        equal(pg.sql(f"SET ROLE authenticated; SET fixture.uid='{viewer}'; SELECT count(*) FROM public.daily_script_batches"), count, "RLS delivery")
    pg.sql(f"DELETE FROM auth.users WHERE id='{user}'")
    equal(pg.sql("SELECT coalesce(sum(reserved_microusd),0) FROM public.daily_script_spend_reservations"), str(COST), "no restored budget after deletion")
    print("PASS: real PostgreSQL, separate contenders waited on real locks; one claim, one reserve, one delivery; grants/RLS/retention checked.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Only check binaries; do not start a PostgreSQL process")
    opts = parser.parse_args()
    names = binaries()
    if not names or os.geteuid() == 0:
        print("SKIP: local initdb, pg_ctl, psql and a non-root account are required; nothing started.")
        return 77
    if opts.check:
        print("Ready: local PostgreSQL executables exist; no database was started.")
        return 0
    # Short, private Unix socket path. Nothing listens on TCP, even locally.
    with tempfile.TemporaryDirectory(prefix="xrdpg-", dir="/tmp") as temp:
        cluster = Cluster(names, temp)
        try:
            cluster.start()
            exercise(cluster)
        finally:
            cluster.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
