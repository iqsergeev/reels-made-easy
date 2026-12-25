import {describe,expect,it} from "vitest";
import {validPlanDate,readyDate} from "../lib/ready-upload";

describe("ready video scheduling",()=>{
  it("uses Moscow time independently of browser timezone",()=>{
    expect(readyDate("2026-12-27","09:00")).toBe("2026-12-27T06:00:00.000Z");
    expect(readyDate("2026-12-27","18:00")).toBe("2026-12-27T15:00:00.000Z");
  });
  it("rejects expired, malformed, sub-minute and distant times",()=>{
    const now=Date.parse("2026-12-25T05:00:00Z");
    for(const t of ["invalid","2026-12-25T05:00:00Z","2026-12-27T06:00:01Z","2027-12-27T06:00:00Z"]) expect(validPlanDate(t,now)).toBe(false);
    expect(validPlanDate(readyDate("2026-12-27","09:00"),now)).toBe(true);
  });
});
