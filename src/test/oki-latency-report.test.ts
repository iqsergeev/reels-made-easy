import { afterEach, describe, expect, it, vi } from "vitest";
import {
  okiLatencyExtra,
  okiLatencyFinish,
  okiLatencyFlush,
  okiLatencyMark,
  okiLatencyServer,
  okiLatencyStartTurn,
  setOkiLatencySink,
  type OkiLatencyOutcome,
  type OkiLatencyReport,
} from "@/lib/oki-latency";
import { buildOkiLatencyPayload } from "@/lib/oki-latency-report";

type Sent = OkiLatencyReport & { outcome: OkiLatencyOutcome };

afterEach(() => setOkiLatencySink(null));

describe("тайминги реплики на сервер (1.423)", () => {
  it("реплика отправляется один раз: когда пошёл звук", () => {
    const sent: Sent[] = [];
    setOkiLatencySink((r) => sent.push(r));
    okiLatencyStartTurn(performance.now() - 100);
    okiLatencyMark("stt_sent");
    okiLatencyMark("stt_done");
    okiLatencyServer({ stt: 1800, quota: 12 });
    okiLatencyExtra("stt_attempts", 1);
    okiLatencyMark("playback_started");
    okiLatencyFinish();
    okiLatencyFinish();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.outcome).toBe("played");
    expect(sent[0]!.server).toEqual({ stt: 1800, quota: 12 });
    expect(sent[0]!.extra).toEqual({ stt_attempts: 1 });
    expect(sent[0]!.from_speech_end.stt_sent).toBeGreaterThanOrEqual(0);
  });

  it("звук не пошёл - отправка со статусом stuck, повторно не отправляется", () => {
    const sent: Sent[] = [];
    setOkiLatencySink((r) => sent.push(r));
    okiLatencyStartTurn();
    okiLatencyMark("stt_sent");
    okiLatencyFlush("stuck");
    okiLatencyFlush("played");
    expect(sent.map((s) => s.outcome)).toEqual(["stuck"]);
  });

  it("новая реплика отправляет прошлую, не дошедшую до звука, как abandoned", () => {
    const sent: Sent[] = [];
    setOkiLatencySink((r) => sent.push(r));
    okiLatencyStartTurn();
    okiLatencyMark("answer_sent");
    okiLatencyStartTurn();
    expect(sent.map((s) => s.outcome)).toEqual(["abandoned"]);
    // Пустая реплика (отброшенная до распознавания) не отправляется.
    okiLatencyStartTurn();
    expect(sent).toHaveLength(1);
  });

  it("сбой отправки голос не ломает", () => {
    setOkiLatencySink(() => {
      throw new Error("boom");
    });
    okiLatencyStartTurn();
    okiLatencyMark("stt_sent");
    expect(() => okiLatencyFlush("stuck")).not.toThrow();
  });

  it("в сервер идут только числа и безопасные имена этапов", () => {
    const payload = buildOkiLatencyPayload({
      turn: 3,
      outcome: "played",
      from_speech_end: { stt_done: 2100.6, "bad key": 5, text: "привет" as unknown as number, nan: Number.NaN } as OkiLatencyReport["from_speech_end"],
      server: { stt: 1800 },
      extra: { stt_attempts: 2 },
    });
    expect(payload).toEqual({
      turn: 3,
      outcome: "played",
      from_speech_end: { stt_done: 2101 },
      server: { stt: 1800 },
      extra: { stt_attempts: 2 },
    });
    expect(JSON.stringify(payload)).not.toMatch(/привет|bad key/);
  });

  it("серверная функция логирует stage client-timing и валидирует только числа", async () => {
    vi.resetModules();
    vi.doMock("@/integrations/supabase/auth-middleware", () => ({
      requireSupabaseAuth: { options: { server: async ({ next }: { next: (a: unknown) => unknown }) => next({ context: { userId: "abcdef12-0000" } }) } },
    }));
    const src = (await import("node:fs")).readFileSync("src/lib/oki-voice.functions.ts", "utf8");
    expect(src).toContain('stage: "client-timing"');
    expect(src).toContain("z.number().finite()");
    vi.doUnmock("@/integrations/supabase/auth-middleware");
  });
});
