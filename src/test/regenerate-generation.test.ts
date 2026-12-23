import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { regenerationInput } from "@/lib/content.functions";

describe("«Сгенерировать заново»", () => {
  it("переносит промпт, модель, формат, параметры и референсы в том же порядке", () => {
    const input = regenerationInput({
      model: "happywan",
      prompt: "Кот на крыше",
      aspect: "16:9",
      params: {
        duration: 10,
        quality: "720p",
        sound: true,
        ref_imageRefs: ["https://x/3.jpg", "https://x/1.jpg", "https://x/2.jpg"],
        _credits_charged: 120,
        _credits_refunded: true,
      },
    });
    expect(input).not.toBeNull();
    expect(input!.prompt).toBe("Кот на крыше");
    expect(input!.aspect).toBe("16:9");
    expect(input!.params).toEqual({
      duration: 10,
      quality: "720p",
      sound: true,
      ref_imageRefs: ["https://x/3.jpg", "https://x/1.jpg", "https://x/2.jpg"],
    });
  });

  it("не пропускает неизвестную модель", () => {
    expect(regenerationInput({ model: "nope", prompt: "x", aspect: "9:16", params: {} })).toBeNull();
  });
});
