/** Optional once-per-invocation caller. No recurring timer is installed by the app. */
export async function tickDailyCanary(env = process.env, transport = fetch) {
  if (env.XREELS_DAILY_TICK_CLIENT_ENABLED !== "true") return "disabled";
  const token = env.XREELS_DAILY_SCHEDULER_TOKEN;
  if (!token || !/^[A-Za-z0-9_-]{32,160}$/u.test(token)) return "unavailable";
  try {
    const response = await transport("http://127.0.0.1:3000/api/public/worker/daily-scripts", {
      method: "POST",
      headers: { authorization: "Bearer " + token, accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(55_000),
    });
    await response.body?.cancel();
    return response.ok ? "ok" : "unavailable";
  } catch {
    return "unavailable";
  }
}

if (import.meta.main) {
  const result = await tickDailyCanary();
  if (result === "unavailable") {
    console.error("daily canary tick unavailable");
    process.exitCode = 1;
  }
}
