import { describe, expect, it, vi } from "vitest";
import { OKI_STT_ATTEMPT_TIMEOUTS_MS, OKI_STT_TOTAL_CAP_MS, transcribeWithRetry, type SttResult } from "@/lib/oki-stt-retry";

describe("распознавание речи на клиенте (1.423)", () => {
  it("первая попытка ждёт 8 с, вторая 14 с, итого не больше 22 с", () => {
    expect(OKI_STT_ATTEMPT_TIMEOUTS_MS).toEqual([8_000, 14_000]);
    expect(OKI_STT_TOTAL_CAP_MS).toBe(22_000);
  });

  it("успех с первого раза - один вызов", async () => {
    const call = vi.fn(async (): Promise<SttResult> => ({ ok: true, text: "привет" }));
    const res = await transcribeWithRetry(call);
    expect(res).toEqual({ ok: true, text: "привет" });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("сетевая ошибка - один повтор, и он проходит", async () => {
    const call = vi
      .fn<(s: AbortSignal, attempt: number) => Promise<SttResult>>()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ ok: true, text: "привет" });
    const onRetry = vi.fn();
    const res = await transcribeWithRetry(call, { onRetry });
    expect(res.ok).toBe(true);
    expect(call).toHaveBeenCalledTimes(2);
    expect(call.mock.calls.map((c) => c[1])).toEqual([1, 2]);
    expect(onRetry).toHaveBeenCalledWith({ attempt: 1, reason: "network" });
  });

  it("нет ответа 8 с - запрос обрывается и повторяется один раз, не больше", async () => {
    vi.useFakeTimers();
    const aborted: number[] = [];
    const call = vi.fn(
      (signal: AbortSignal, attempt: number) =>
        new Promise<SttResult>((_, reject) =>
          signal.addEventListener("abort", () => {
            aborted.push(attempt);
            reject(new Error("abort"));
          }),
        ),
    );
    const onRetry = vi.fn();
    const p = transcribeWithRetry(call, { onRetry });
    await vi.advanceTimersByTimeAsync(7_900);
    expect(call).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(call).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledWith({ attempt: 1, reason: "timeout" });
    await vi.advanceTimersByTimeAsync(14_100);
    const res = await p;
    vi.useRealTimers();
    expect(res).toEqual({ ok: false, error: "unavailable" });
    expect(call).toHaveBeenCalledTimes(2);
    expect(aborted).toEqual([1, 2]);
  });

  it("вторая попытка успевает, если ответ пришёл на 10-й секунде", async () => {
    vi.useFakeTimers();
    const call = vi.fn(
      (signal: AbortSignal, attempt: number) =>
        new Promise<SttResult>((resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("abort")));
          if (attempt === 2) setTimeout(() => resolve({ ok: true, text: "привет" }), 2_000);
        }),
    );
    const p = transcribeWithRetry(call);
    await vi.advanceTimersByTimeAsync(8_100 + 2_100);
    const res = await p;
    vi.useRealTimers();
    expect(res).toEqual({ ok: true, text: "привет" });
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
