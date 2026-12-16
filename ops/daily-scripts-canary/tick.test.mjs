import { describe, expect, it, vi } from "vitest";
import { tickDailyCanary } from "./tick.mjs";

const token = "daily-canary-synthetic-scheduler-key-not-a-secret";
const cfg = { XREELS_DAILY_TICK_CLIENT_ENABLED: "true", XREELS_DAILY_SCHEDULER_TOKEN: token };

describe("local scheduler caller", () => {
  it("is a no-op until explicitly enabled even when a token exists", async () => {
    const send = vi.fn();
    expect(
      await tickDailyCanary({ ...cfg, XREELS_DAILY_TICK_CLIENT_ENABLED: undefined }, send),
    ).toBe("disabled");
    expect(await tickDailyCanary({ ...cfg, XREELS_DAILY_SCHEDULER_TOKEN: "wrong" }, send)).toBe(
      "unavailable",
    );
    expect(send).not.toHaveBeenCalled();
  });
  it("passes only the scheduler credential to the fixed loopback tick once", async () => {
    const send = vi.fn(async () => new Response(null, { status: 503 }));
    expect(await tickDailyCanary({ ...cfg, URL: "https://not-used.invalid" }, send)).toBe(
      "unavailable",
    );
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(
      "http://127.0.0.1:3000/api/public/worker/daily-scripts",
      expect.objectContaining({
        method: "POST",
        redirect: "error",
        headers: { authorization: "Bearer " + token, accept: "application/json" },
      }),
    );
  });
});
