import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { MAX_NETWORK_RETRIES, sameOriginUploadUrl } from "./resumable-upload";

describe("адрес загрузки на том же origin", () => {
  it("внешний Location переписывается на origin кабинета", () => {
    expect(sameOriginUploadUrl("https://api.example.co/storage/v1/upload/resumable/abc?x=1", "https://xreels.one")).toBe("https://xreels.one/storage/v1/upload/resumable/abc?x=1");
    expect(sameOriginUploadUrl("/storage/v1/upload/resumable/abc", "https://xreels.one")).toBe("https://xreels.one/storage/v1/upload/resumable/abc");
    expect(sameOriginUploadUrl("https://xreels.one/storage/v1/x", "https://xreels.one")).toBe("https://xreels.one/storage/v1/x");
  });
  it("повторы без ответа сервера ограничены", () => {
    expect(MAX_NETWORK_RETRIES).toBeLessThanOrEqual(2);
  });
});
