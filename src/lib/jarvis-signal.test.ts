import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: () => channel, subscribe: () => channel, send: () => Promise.resolve("ok") };
  return { supabase: { channel: vi.fn(() => channel), removeChannel: vi.fn(() => Promise.resolve("ok")) } };
});

import {
  __resetJarvisForTests,
  effectiveJarvisPhase,
  emitJarvis,
  isJarvisBroadcasting,
  JARVIS_PROCESSING_MS,
  JARVIS_STALE_MS,
  jarvisTopic,
  normalizeJarvisSignal,
  setJarvisBroadcaster,
  subscribeJarvis,
} from "@/lib/jarvis-signal";

afterEach(() => __resetJarvisForTests());

describe("jarvis signal", () => {
  it("normalizes payloads and rejects junk", () => {
    expect(normalizeJarvisSignal(null)).toBeNull();
    expect(normalizeJarvisSignal({ phase: "shout" })).toBeNull();
    const s = normalizeJarvisSignal({ phase: "listening", level: 7, text: "  a   b ", source: "x", at: 5 });
    expect(s).toEqual({ phase: "listening", level: 1, text: "a b", source: "chat", at: 5 });
    expect(normalizeJarvisSignal({ phase: "idle", text: "x".repeat(400) })!.text).toHaveLength(160);
    expect(jarvisTopic("u1")).toBe("jarvis-u1");
  });

  it("processing and stale listening fade to idle", () => {
    expect(effectiveJarvisPhase(null, 0)).toBe("idle");
    const p = normalizeJarvisSignal({ phase: "processing", at: 1000 })!;
    expect(effectiveJarvisPhase(p, 1000 + JARVIS_PROCESSING_MS - 1)).toBe("processing");
    expect(effectiveJarvisPhase(p, 1000 + JARVIS_PROCESSING_MS + 1)).toBe("idle");
    const l = normalizeJarvisSignal({ phase: "listening", at: 1000 })!;
    expect(effectiveJarvisPhase(l, 1000 + JARVIS_STALE_MS + 1)).toBe("idle");
  });

  it("chat emits nothing for non-admins, delivers locally for the admin", () => {
    const got: string[] = [];
    const off = subscribeJarvis(null, (s) => got.push(s.phase));
    expect(isJarvisBroadcasting()).toBe(false);
    emitJarvis({ phase: "listening" });
    expect(got).toEqual([]);
    emitJarvis({ phase: "listening" }, { force: true });
    expect(got).toEqual(["listening"]);
    setJarvisBroadcaster("u1");
    expect(isJarvisBroadcasting()).toBe(true);
    emitJarvis({ phase: "processing" });
    expect(got).toEqual(["listening", "processing"]);
    off();
    emitJarvis({ phase: "idle" });
    expect(got).toHaveLength(2);
  });
});
