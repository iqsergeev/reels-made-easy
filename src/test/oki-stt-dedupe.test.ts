import { describe, expect, it, vi } from "vitest";
import { createSttDedupe, createSttRunner, parseSttRequestId, type SttRunnerDeps } from "@/lib/oki-stt-dedupe";
import { transcribeWithRetry, type SttResult } from "@/lib/oki-stt-retry";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function makeDeps(over: Partial<SttRunnerDeps> = {}) {
  const consume = vi.fn(async () => ({ ok: true }) as { ok: true });
  const transcribe = vi.fn(async () => ({ ok: true, text: "привет" }) as { ok: true; text: string });
  const log = vi.fn();
  const deps: SttRunnerDeps = {
    available: async () => true,
    consume,
    transcribe,
    log,
    dedupe: createSttDedupe(),
    ...over,
  };
  return { deps, consume, transcribe, log };
}
const BYTES = new Uint8Array(2048);

describe("номер запроса распознавания", () => {
  it("принимает короткие безопасные значения и отбрасывает остальное", () => {
    expect(parseSttRequestId("3f1c9b2e-7d4a-4b8e-9c10-aa55cc66dd77")).toBeTruthy();
    expect(parseSttRequestId("short")).toBeUndefined();
    expect(parseSttRequestId("bad id with spaces!!")).toBeUndefined();
    expect(parseSttRequestId("x".repeat(65))).toBeUndefined();
    expect(parseSttRequestId(null)).toBeUndefined();
  });
});

describe("защита от двойного распознавания и двойного списания (1.423)", () => {
  it("повтор с тем же номером после успеха отдаёт готовый ответ: лимит и распознавание - один раз", async () => {
    const { deps, consume, transcribe, log } = makeDeps();
    const runner = createSttRunner(deps);
    const a = await runner.run("u1", "req-aaaaaaaa", BYTES, "audio/webm");
    const b = await runner.run("u1", "req-aaaaaaaa", BYTES, "audio/webm");
    expect(a).toEqual(b);
    expect(a.ok && a.text).toBe("привет");
    expect(consume).toHaveBeenCalledTimes(1);
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith({ stage: "stt-dedupe", reuse: "done" });
  });

  it("повтор, пока первое распознавание ещё идёт, подхватывает его, а не запускает второе", async () => {
    const gate = deferred<{ ok: true; text: string }>();
    const { deps, consume, log } = makeDeps({ transcribe: vi.fn(() => gate.promise) });
    const runner = createSttRunner(deps);
    const first = runner.run("u1", "req-bbbbbbbb", BYTES, "audio/webm");
    const retry = runner.run("u1", "req-bbbbbbbb", BYTES, "audio/webm");
    await Promise.resolve();
    gate.resolve({ ok: true, text: "ответ" });
    const [a, b] = await Promise.all([first, retry]);
    expect(a).toEqual(b);
    expect(consume).toHaveBeenCalledTimes(1);
    expect(deps.transcribe).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith({ stage: "stt-dedupe", reuse: "inflight" });
  });

  it("после сбоя распознавания повтор запускает его снова, но лимит повторно не списывает", async () => {
    const { deps, consume } = makeDeps({
      transcribe: vi
        .fn<SttRunnerDeps["transcribe"]>()
        .mockResolvedValueOnce({ ok: false, error: "unavailable" })
        .mockResolvedValueOnce({ ok: true, text: "привет" }),
    });
    const runner = createSttRunner(deps);
    const a = await runner.run("u1", "req-cccccccc", BYTES, "audio/webm");
    expect(a).toEqual({ ok: false, error: "unavailable" });
    const b = await runner.run("u1", "req-cccccccc", BYTES, "audio/webm");
    expect(b.ok).toBe(true);
    expect(consume).toHaveBeenCalledTimes(1);
    expect(deps.transcribe).toHaveBeenCalledTimes(2);
  });

  it("лимит исчерпан - распознавания нет, повтор снова проверяет лимит и не обходит его", async () => {
    const consume = vi.fn(async () => ({ ok: false, reason: "limit" }) as { ok: false; reason: "limit" });
    const { deps } = makeDeps({ consume });
    const runner = createSttRunner(deps);
    expect(await runner.run("u1", "req-dddddddd", BYTES, "audio/webm")).toEqual({ ok: false, error: "limit" });
    expect(await runner.run("u1", "req-dddddddd", BYTES, "audio/webm")).toEqual({ ok: false, error: "limit" });
    expect(deps.transcribe).not.toHaveBeenCalled();
  });

  it("разные пользователи и разные номера не мешают друг другу; без номера - без защиты", async () => {
    const { deps, consume } = makeDeps();
    const runner = createSttRunner(deps);
    await runner.run("u1", "req-eeeeeeee", BYTES, "audio/webm");
    await runner.run("u2", "req-eeeeeeee", BYTES, "audio/webm");
    await runner.run("u1", "req-ffffffff", BYTES, "audio/webm");
    expect(consume).toHaveBeenCalledTimes(3);
    await runner.run("u1", undefined, BYTES, "audio/webm");
    await runner.run("u1", undefined, BYTES, "audio/webm");
    expect(consume).toHaveBeenCalledTimes(5);
  });

  it("сервис голоса недоступен - «unavailable», лимит не трогается", async () => {
    const { deps, consume } = makeDeps({ available: async () => false });
    const runner = createSttRunner(deps);
    expect(await runner.run("u1", "req-gggggggg", BYTES, "audio/webm")).toEqual({ ok: false, error: "unavailable" });
    expect(consume).not.toHaveBeenCalled();
  });

  it("старые записи вычищаются по времени и по размеру", async () => {
    let t = 0;
    const dedupe = createSttDedupe({ ttlMs: 1000, max: 3, now: () => t });
    const ok = async () => ({ ok: true, text: "x", timing: {} }) as const;
    for (let i = 0; i < 5; i++) await dedupe.run("k" + i, ok);
    await dedupe.run("k5", ok);
    expect(dedupe.size()).toBeLessThanOrEqual(4);
    t = 5000;
    await dedupe.run("k6", ok);
    expect(dedupe.size()).toBe(1);
  });
});

describe("таймаут клиента + сервер: обрыв на 8 с не удваивает работу и ответ один", () => {
  it("первая попытка обрывается, вторая подхватывает идущее распознавание; лимит один раз, ответ один", async () => {
    vi.useFakeTimers();
    const gate = deferred<{ ok: true; text: string }>();
    const { deps, consume } = makeDeps({ transcribe: vi.fn(() => gate.promise) });
    const runner = createSttRunner(deps);
    const answered: string[] = [];
    const call = (signal: AbortSignal): Promise<SttResult> =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("abort")));
        void runner.run("u1", "req-hhhhhhhh", BYTES, "audio/webm").then((r) => resolve(r.ok ? { ok: true, text: r.text } : r));
      });
    const p = transcribeWithRetry(call).then((r) => {
      if (r.ok) answered.push(r.text);
      return r;
    });
    await vi.advanceTimersByTimeAsync(8_100);
    gate.resolve({ ok: true, text: "готово" });
    await vi.advanceTimersByTimeAsync(10);
    const res = await p;
    vi.useRealTimers();
    expect(res).toEqual({ ok: true, text: "готово" });
    expect(answered).toEqual(["готово"]);
    expect(consume).toHaveBeenCalledTimes(1);
    expect(deps.transcribe).toHaveBeenCalledTimes(1);
  });
});
