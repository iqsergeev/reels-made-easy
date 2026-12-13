import { afterEach, describe, expect, it, vi } from "vitest";
import { createMicAnalyser, primeMicAnalyserContext, resetPrimedMicContext } from "@/lib/oki-voice-analyser";

type Ctx = {
  state: string;
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  createMediaStreamSource: () => { connect: () => void };
  createAnalyser: () => { fftSize: number; smoothingTimeConstant: number };
};

function fakeContext(initial: string): { Ctor: new () => Ctx; made: Ctx[] } {
  const made: Ctx[] = [];
  class FakeCtx implements Ctx {
    state = initial;
    resume = vi.fn(async () => {
      this.state = "running";
    });
    close = vi.fn(async () => undefined);
    createMediaStreamSource = () => ({ connect: () => undefined });
    createAnalyser = () => ({ fftSize: 0, smoothingTimeConstant: 0 });
    constructor() {
      made.push(this);
    }
  }
  return { Ctor: FakeCtx, made };
}

afterEach(() => {
  resetPrimedMicContext();
  vi.unstubAllGlobals();
});

describe("звуковой контекст анализатора микрофона (1.421)", () => {
  it("в нажатии создаётся и будится, анализатор берёт именно его", () => {
    const { Ctor, made } = fakeContext("suspended");
    vi.stubGlobal("AudioContext", Ctor);
    primeMicAnalyserContext();
    expect(made).toHaveLength(1);
    expect(made[0]!.resume).toHaveBeenCalledTimes(1);
    const a = createMicAnalyser({} as MediaStream);
    expect(a).not.toBeNull();
    expect(made).toHaveLength(1);
    expect(a!.ctxState()).toBe("running");
  });

  it("без подготовки контекст создаётся и всё равно будится", () => {
    const { Ctor, made } = fakeContext("suspended");
    vi.stubGlobal("AudioContext", Ctor);
    const a = createMicAnalyser({} as MediaStream);
    expect(a).not.toBeNull();
    expect(made).toHaveLength(1);
    expect(made[0]!.resume).toHaveBeenCalled();
  });

  it("повторное нажатие не плодит контексты", () => {
    const { Ctor, made } = fakeContext("running");
    vi.stubGlobal("AudioContext", Ctor);
    primeMicAnalyserContext();
    primeMicAnalyserContext();
    expect(made).toHaveLength(1);
  });
});
