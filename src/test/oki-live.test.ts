import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { issueOkiLiveToken, okiLiveUrl, signOkiLiveToken, OKI_LIVE_SESSION_MAX_S } from "@/lib/oki-live.server";
import { base64ToFloat32, pcm16ToBase64 } from "@/lib/oki-live-client";

const SECRET = "x".repeat(48);

function decode(tok: string) {
  const [v, p, s] = tok.split(".");
  const want = createHmac("sha256", SECRET).update(v + "." + p).digest("base64url");
  return { ok: want === s, payload: JSON.parse(Buffer.from(p!, "base64url").toString()) };
}

describe("oki live token", () => {
  it("signs v1 token the relay can verify", () => {
    const tok = issueOkiLiveToken(SECRET, "user-1", 1_800_000_000_000);
    const d = decode(tok);
    expect(d.ok).toBe(true);
    expect(d.payload.u).toBe("user-1");
    expect(d.payload.paid).toBe(true);
    expect(d.payload.max).toBe(OKI_LIVE_SESSION_MAX_S);
    expect(d.payload.exp - d.payload.iat).toBe(60);
  });
  it("tampered payload fails", () => {
    const tok = signOkiLiveToken(SECRET, { u: "a", sid: "s", iat: 1, exp: 2, max: 300, paid: true });
    const [v, , s] = tok.split(".");
    const forged = v + "." + Buffer.from(JSON.stringify({ u: "b" })).toString("base64url") + "." + s;
    expect(decode(forged).ok).toBe(false);
  });
  it("uses the site host for wss", () => {
    expect(okiLiveUrl("https://xreels.fun/_serverFn/x", "t")).toBe("wss://xreels.fun/api/oki-live/ws?t=t");
    expect(okiLiveUrl("http://localhost:3000/x", "t")).toBe("wss://xreels.fun/api/oki-live/ws?t=t");
  });
  it("pcm helpers round trip", () => {
    const pcm = new Int16Array([0, 16384, -16384, 32767]);
    const f = base64ToFloat32(pcm16ToBase64(pcm.buffer));
    expect(Array.from(f).map((x) => Math.round(x * 100) / 100)).toEqual([0, 0.5, -0.5, 1]);
  });
});
