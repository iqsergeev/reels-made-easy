import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createBillingTrialAdapter } from "@/lib/billing-v2-trial.server";

describe("disabled-by-default v2 trial adapter", () => {
  const subject = { userId: randomUUID(), batchId: randomUUID() };
  it("touches no storage when the independent application gate is off", async () => {
    const rpc = vi.fn();
    const trial = createBillingTrialAdapter({ rpc });
    expect(await trial.reserve({ ...subject, verifiedUploadAssetIds: [randomUUID()] })).toBe(
      "disabled",
    );
    expect(await trial.settle(subject)).toBe("disabled");
    expect(await trial.cancel(subject)).toBe("disabled");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed or duplicate evidence and callback-supplied result fields", async () => {
    const rpc = vi.fn();
    const trial = createBillingTrialAdapter({ enabled: true, rpc });
    const asset = randomUUID();
    expect(await trial.reserve({ ...subject, verifiedUploadAssetIds: [asset, asset] })).toBe(
      "invalid",
    );
    expect(await trial.reserve({ ...subject, verifiedUploadAssetIds: [] })).toBe("invalid");
    expect(await trial.settle({ ...subject, status: "ready", outputId: randomUUID() })).toBe(
      "invalid",
    );
    expect(await trial.cancel({ ...subject, completed: true })).toBe("invalid");
    expect(rpc).not.toHaveBeenCalled();
  });
});
