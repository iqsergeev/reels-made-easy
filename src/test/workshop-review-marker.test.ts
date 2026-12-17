import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { parseTextStyle, serializeTextStyle } from "@/lib/text-style";
import { hasNativeWorkshopReview, NATIVE_REVIEW_COLUMN, NATIVE_REVIEW_MARKER, withNativeWorkshopReview } from "@/lib/workshop-review-marker";

describe("native workshop review marker", () => {
  it("round trips existing style fields without letting the renderer see the policy marker", () => {
    const style = { background: "semi", align: "right", position: "bottom" } as const;
    const marked = withNativeWorkshopReview(style);
    expect(marked).toEqual({ ...style, workshop_review: "native-v1" });
    expect(hasNativeWorkshopReview(marked)).toBe(true);
    expect(parseTextStyle(marked)).toEqual(style);
    expect(serializeTextStyle(marked, "simple")).toEqual(style);
    expect(hasNativeWorkshopReview(style)).toBe(false);
    expect(hasNativeWorkshopReview(null)).toBe(false);
  });

  it("encodes native and legacy guards on the actual Supabase PATCH request without calling a server", async () => {
    const seen: Array<{ url: URL; method?: string }> = [];
    const client = createClient("https://review-fixture.invalid", "sb_publishable_review_marker_fixture", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (async (url, init) => {
        seen.push({ url: new URL(String(url)), ...(init?.method ? { method: init.method } : {}) });
        return new Response("[]", { headers: { "Content-Type": "application/json" } });
      }) as typeof fetch },
    });
    const chain = () => client.from("workshop_drafts").update({ status: "building" }).eq("user_id", "owner-fixture");
    await chain().is(NATIVE_REVIEW_COLUMN, null);
    await chain().eq(NATIVE_REVIEW_COLUMN, NATIVE_REVIEW_MARKER).eq("updated_at", "2026-12-17T10:00:00Z");
    expect(seen.map(({ method }) => method)).toEqual(["PATCH", "PATCH"]);
    expect(seen[0]?.url.searchParams.get(NATIVE_REVIEW_COLUMN)).toBe("is.null");
    expect(seen[1]?.url.searchParams.get(NATIVE_REVIEW_COLUMN)).toBe("eq.native-v1");
    expect(seen[1]?.url.searchParams.get("user_id")).toBe("eq.owner-fixture");
    expect(seen[1]?.url.searchParams.get("updated_at")).toBe("eq.2026-12-17T10:00:00Z");
  });
});
