import { describe, expect, it } from "vitest";
import { addOneMonth } from "@/lib/renew-month";

describe("addOneMonth", () => {
  it("+1 календарный месяц", () => {
    expect(addOneMonth("2027-01-06T20:00:00.000Z")).toBe("2027-02-06T20:00:00.000Z");
  });
  it("конец месяца не перескакивает", () => {
    expect(addOneMonth("2027-01-31T09:00:00.000Z")).toBe("2027-02-28T09:00:00.000Z");
  });
});
