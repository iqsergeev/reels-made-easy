import { describe, expect, it, vi } from "vitest";
import { recordVerifiedProductionPurchase } from "@/lib/verified-purchase.server";

const contractId = "32a8f412-2b99-408e-9682-2995971c26fc";
const userId = "00000000-0000-4000-8000-000000000001";
const offerId = "00000000-0000-4000-8000-000000000169";

function db(opts: { profile?: { user_id: string } | null; existing?: boolean; upsertError?: boolean }) {
  const upsert = vi.fn().mockResolvedValue({ error: opts.upsertError ? { message: "fail" } : null });
  return {
    upsert,
    client: {
      from(table: string) {
        const q: Record<string, unknown> = {};
        const chain = () => q;
        q["select"] = chain;
        q["eq"] = chain;
        q["maybeSingle"] = async () => {
          if (table === "profiles") return { data: opts.profile ?? null, error: null };
          return { data: opts.existing ? { contract_id: contractId } : null, error: null };
        };
        q["upsert"] = upsert;
        return q;
      },
    } as never,
  };
}

describe("recordVerifiedProductionPurchase", () => {
  it("writes the verified offer for the profile that holds the contract", async () => {
    const s = db({ profile: { user_id: userId } });
    expect(await recordVerifiedProductionPurchase(s.client, {
      email: "buyer@example.com",
      contractId,
      offerId,
    })).toBe("applied");
    expect(s.upsert).toHaveBeenCalledWith(
      { contract_id: contractId, user_id: userId, provider: "lava", offer_id: offerId },
      { onConflict: "contract_id", ignoreDuplicates: true },
    );
  });

  it("treats a repeated contract as already recorded", async () => {
    const s = db({ profile: null, existing: true });
    expect(await recordVerifiedProductionPurchase(s.client, {
      email: "buyer@example.com",
      contractId,
      offerId,
    })).toBe("duplicate_or_older");
    expect(s.upsert).not.toHaveBeenCalled();
  });
});
