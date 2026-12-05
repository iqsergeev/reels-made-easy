import { describe, expect, it } from "vitest";
import { parseAdminTab } from "@/lib/admin-panel";

describe("админ-панель", () => {
  it("читает вкладку из адреса и по умолчанию открывает сценарные ролики", () => {
    expect(parseAdminTab(undefined)).toBe("scenario");
    expect(parseAdminTab("scenario")).toBe("scenario");
    expect(parseAdminTab("agents")).toBe("agents");
    expect(parseAdminTab("tools")).toBe("tools");
    expect(parseAdminTab("other")).toBe("scenario");
  });
});
