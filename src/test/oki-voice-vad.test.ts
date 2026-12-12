import { describe, expect, it } from "vitest";
import { createVadCalibration, vadSample, vadThreshold, VAD_MAX_THRESHOLD } from "@/lib/oki-voice-vad";

function run(levels: number[], stepMs = 16, gateUntil = 0) {
  const cal = createVadCalibration();
  levels.forEach((l, i) => vadSample(cal, l, i * stepMs, i * stepMs < gateUntil));
  return cal;
}

describe("адаптивный порог речи OKI", () => {
  it("до конца калибровки действует прежний порог 0,12", () => {
    const cal = run([0.01, 0.01, 0.01]);
    expect(vadThreshold(cal)).toBe(VAD_MAX_THRESHOLD);
  });

  it("тихий фон: порог опускается до 0,045 и ловит тихий голос Safari ~0,06", () => {
    const cal = run(Array(40).fill(0.01));
    expect(cal.done).toBe(true);
    expect(vadThreshold(cal)).toBeCloseTo(0.045, 3);
    expect(0.06 > vadThreshold(cal)).toBe(true);
  });

  it("шумный фон поднимает порог, но не выше 0,12", () => {
    const mid = run(Array(40).fill(0.035));
    expect(vadThreshold(mid)).toBeCloseTo(0.07, 3);
    const loud = run(Array(40).fill(0.2));
    expect(vadThreshold(loud)).toBe(0.12);
  });

  it("речь, начатая сразу, не поднимает фон", () => {
    const levels = Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? 0.01 : 0.3));
    const cal = run(levels);
    expect(vadThreshold(cal)).toBeLessThan(0.06);
  });

  it("замеры во время стартового звука не учитываются", () => {
    const cal = createVadCalibration();
    for (let t = 0; t <= 1200; t += 16) vadSample(cal, t < 450 ? 0 : 0.01, t, t < 450);
    expect(cal.done).toBe(true);
    expect(vadThreshold(cal)).toBeCloseTo(0.045, 3);
  });
});
