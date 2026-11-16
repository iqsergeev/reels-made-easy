import { describe, expect, it } from "vitest";
import { DETECT_HEIGHT, DETECT_WIDTH, MODEL_SIZE, PAD_X, decodeYunet, faceFrameArgs, frameToTensorData } from "./face-detect.mjs";

function emptyOutputs() {
  const out = {};
  for (const stride of [8, 16, 32]) {
    const cells = (MODEL_SIZE / stride) ** 2;
    out[`cls_${stride}`] = new Float32Array(cells);
    out[`obj_${stride}`] = new Float32Array(cells);
    out[`bbox_${stride}`] = new Float32Array(cells * 4);
  }
  return out;
}

describe("YuNet decoding", () => {
  it("decodes a box and maps it from the 640 square back to the 1080×1920 frame", () => {
    const out = emptyOutputs();
    const stride = 32;
    const cols = MODEL_SIZE / stride;
    const row = 6;
    const col = 10;
    const i = row * cols + col;
    out.cls_32[i] = 0.95;
    out.obj_32[i] = 0.95;
    // центр (10.5, 6.5)·32 = (336, 208), размер e^1·32 ≈ 87 в квадрате модели
    out.bbox_32.set([0.5, 0.5, 1, 1], i * 4);
    const [box, ...rest] = decodeYunet(out);
    expect(rest).toHaveLength(0);
    const size = Math.exp(1) * stride;
    expect(box.x).toBe(Math.round((336 - size / 2 - PAD_X) * 3));
    expect(box.y).toBe(Math.round((208 - size / 2) * 3));
    expect(box.w).toBe(Math.round(size * 3));
    expect(box.score).toBeCloseTo(0.95, 2);
  });

  it("drops low scores and suppresses overlapping duplicates", () => {
    const out = emptyOutputs();
    out.cls_16[100] = 0.9; out.obj_16[100] = 0.9; out.bbox_16.set([0, 0, 1.5, 1.5], 400);
    out.cls_16[101] = 0.85; out.obj_16[101] = 0.85; out.bbox_16.set([-0.2, 0, 1.5, 1.5], 404);
    out.cls_16[700] = 0.5; out.obj_16[700] = 0.5; out.bbox_16.set([0, 0, 1, 1], 2800);
    expect(decodeYunet(out)).toHaveLength(1);
  });

  it("puts the frame in the middle of the model square as planar BGR", () => {
    const raw = new Uint8Array(DETECT_WIDTH * DETECT_HEIGHT * 3);
    raw.set([10, 20, 30], 0);
    const data = frameToTensorData(raw);
    const plane = MODEL_SIZE * MODEL_SIZE;
    expect(data[PAD_X]).toBe(10);
    expect(data[plane + PAD_X]).toBe(20);
    expect(data[plane * 2 + PAD_X]).toBe(30);
    expect(data[0]).toBe(0);
  });

  it("builds ffmpeg 5.1 compatible frame extraction args", () => {
    const args = faceFrameArgs("in.mp4", [1, 2]);
    expect(args.filter((a) => a === "-ss")).toHaveLength(2);
    expect(args.join(" ")).toContain("vstack=inputs=2");
    expect(args.join(" ")).toContain(`scale=${DETECT_WIDTH}:${DETECT_HEIGHT}`);
    expect(faceFrameArgs("in.jpg", [0], { image: true })).not.toContain("-ss");
  });
});
