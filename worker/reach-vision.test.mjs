import { describe, expect, it, vi } from "vitest";
import { normalizeLayer, normalizeLayers, recognizeReachHook } from "./reach-vision.mjs";

describe("reach hook recognition", () => {
  it("normalizes a manual text layer", () => {
    const layer = normalizeLayer({ content: "  на каком языке  ", x: 0.5, y: 0.2, font_size: "48" });
    expect(layer.content).toBe("на каком языке");
    expect(layer.align).toBe("center");
    expect(layer.region).toBe("hook");
    expect(layer.font_size).toBe(48);
    expect(normalizeLayer({ content: "  " })).toBeNull();
  });

  it("uses manual JSON and marks the template ready without calling vision", async () => {
    const fetchImpl = vi.fn();
    const result = await recognizeReachHook({
      manualLayers: [{ content: "Челентано пел!", x: 0.5, y: 0.25, start_sec: 0, end_sec: 4.43 }],
      manualHookType: "person",
      env: { REACH_VISION_URL: "https://example.invalid/vision", REACH_VISION_API_KEY: "secret" },
      fetchImpl,
    });
    expect(result).toMatchObject({ hook_type: "person", status: "ready", source: "manual" });
    expect(result.layers[0].content).toBe("Челентано пел!");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("leaves layers empty and needs_review when no key and no manual layers", async () => {
    const result = await recognizeReachHook({ manualLayers: [], env: {} });
    expect(result).toEqual({ hook_type: "unknown", layers: [], status: "needs_review", source: "none", person_start_sec: null });
  });

  it("calls a pluggable vision endpoint when configured and no manual layers", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ hook_type: "person", layers: [{ content: "Текст", x: 0.5, y: 0.1 }] }),
    });
    const result = await recognizeReachHook({
      env: { REACH_VISION_URL: "https://vision.example/v1", REACH_VISION_API_KEY: "vis_test_key_9f" },
      fetchImpl,
      frames: [{ name: "frame.png", media_type: "image/png" }],
    });
    expect(result.status).toBe("ready");
    expect(result.hook_type).toBe("person");
    expect(result.layers[0].content).toBe("Текст");
    expect(fetchImpl).toHaveBeenCalledOnce();
    const args = fetchImpl.mock.calls[0];
    expect(args[0]).toBe("https://vision.example/v1");
    expect(args[1].body).not.toContain("vis_test_key_9f"); // ключ не попадает в тело
    expect(args[1].headers.Authorization).toBe("Bearer vis_test_key_9f");
  });

  it("drops empty entries from a layer list", () => {
    expect(normalizeLayers([null, { content: "" }, { content: "Ок" }]).map((l) => l.content)).toEqual(["Ок"]);
  });
});
