import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("разбор ролика по ссылке доступен клиенту, не только владельцу", () => {
  const src = readFileSync("src/lib/reel-link-prompt.functions.ts", "utf8");

  it("сервер пускает по подписке, без отдельной проверки администратора", () => {
    expect(src).toContain("checkGenerationAccess(context.userId)");
    expect(src).not.toContain("is_admin");
    expect(src).not.toContain("isAdmin");
  });
});
