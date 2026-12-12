import { describe, expect, it, vi } from "vitest";
import { OKI_STT_CLIENT_TIMEOUT_MS, transcribeWithRetry, type SttResult } from "@/lib/oki-stt-retry";

describe("распознавание речи на клиенте (1.421)", () => {
  it("ждёт 25 с", () => {
    expect(OKI_STT_CLIENT_TIMEOUT_MS).toBe(25_000);
  });

  it("успех с первого раза - один вызов", async () => {
    const call = vi.fn(async (): Promise<SttResult> => ({ ok: true, text: "привет" }));
    const res = await transcribeWithRetry(call);
    expect(res).toEqual({ ok: true, text: "привет" });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("сетевая ошибка - один повтор, и он проходит", async () => {
    const call = vi
      .fn<(s: AbortSignal) => Promise<SttResult>>()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ ok: true, text: "привет" });
    const onRetry = vi.fn();
    const res = await transcribeWithRetry(call, { onRetry });
    expect(res.ok).toBe(true);
    expect(call).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledWith({ attempt: 1, reason: "network" });
  });

  it("таймаут - прерывает запрос и повторяет один раз, не больше", async () => {
    vi.useFakeTimers();
    const call = vi.fn((signal: AbortSignal) => new Promise<SttResult>((_, reject) => signal.addEventListener("abort", () => reject(new Error("abort")))));
    const onRetry = vi.fn();
    const p = transcribeWithRetry(call, { timeoutMs: 1000, onRetry });
    await vi.advanceTimersByTimeAsync(1100);
    await vi.advanceTimersByTimeAsync(1100);
    const res = await p;
    vi.useRealTimers();
    expect(res).toEqual({ ok: false, error: "unavailable" });
    expect(call).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledWith({ attempt: 1, reason: "timeout" });
  });

  it("«недоступно» от сервера повторяется один раз, пустая речь и лимит - нет", async () => {
    const unavailable = vi.fn(async (): Promise<SttResult> => ({ ok: false, error: "unavailable" }));
    expect((await transcribeWithRetry(unavailable)).ok).toBe(false);
    expect(unavailable).toHaveBeenCalledTimes(2);
    const limit = vi.fn(async (): Promise<SttResult> => ({ ok: false, error: "limit" }));
    expect(await transcribeWithRetry(limit)).toEqual({ ok: false, error: "limit" });
    expect(limit).toHaveBeenCalledTimes(1);
  });

  it("после отбоя повтор не делается", async () => {
    const call = vi.fn(async (): Promise<SttResult> => ({ ok: false, error: "unavailable" }));
    await transcribeWithRetry(call, { isCancelled: () => true });
    expect(call).toHaveBeenCalledTimes(1);
  });
});
