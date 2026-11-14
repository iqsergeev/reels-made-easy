import { describe, expect, it } from "vitest";
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  type AuthError,
  type Session,
  type User,
} from "@supabase/supabase-js";
import { resolveAuthGate, type AuthGateClient } from "@/lib/auth-gate";

const session = { access_token: "a.b.c", refresh_token: "r" } as unknown as Session;
const user = { id: "u1", email: "iqsergeev@gmail.com" } as unknown as User;

function client(opts: {
  session?: Session | null;
  sessionError?: AuthError | null;
  user?: User | null;
  userError?: AuthError | null;
  throws?: "session" | "user";
}): AuthGateClient & { calls: { getUser: number } } {
  const calls = { getUser: 0 };
  return {
    calls,
    auth: {
      getSession: async () => {
        if (opts.throws === "session") throw new Error("boom");
        return { data: { session: opts.session ?? null }, error: opts.sessionError ?? null };
      },
      getUser: async () => {
        calls.getUser += 1;
        if (opts.throws === "user") throw new Error("boom");
        return { data: { user: opts.user ?? null }, error: opts.userError ?? null };
      },
    },
  };
}

describe("auth gate: who is sent to the login screen", () => {
  it("lets a signed-in user in", async () => {
    expect(await resolveAuthGate(client({ session, user }))).toBe("in");
  });

  it("sends to login when there is no session at all", async () => {
    const c = client({ session: null });
    expect(await resolveAuthGate(c)).toBe("out");
    expect(c.calls.getUser).toBe(0);
  });

  it("does NOT sign out on a network failure of getUser", async () => {
    const userError = new AuthRetryableFetchError("Failed to fetch", 0);
    expect(await resolveAuthGate(client({ session, user: null, userError }))).toBe("in");
  });

  it("does NOT sign out on 5xx / 429 from Supabase Auth", async () => {
    for (const status of [500, 502, 429]) {
      const userError = new AuthApiError("temporary", status, undefined);
      expect(await resolveAuthGate(client({ session, user: null, userError }))).toBe("in");
    }
  });

  it("does NOT sign out when getUser throws unexpectedly", async () => {
    expect(await resolveAuthGate(client({ session, throws: "user" }))).toBe("in");
  });

  it("signs out when the session is gone on the server", async () => {
    const missing = new AuthSessionMissingError();
    expect(await resolveAuthGate(client({ session, user: null, userError: missing }))).toBe("out");
    for (const status of [401, 403]) {
      const userError = new AuthApiError("session_not_found", status, "session_not_found");
      expect(await resolveAuthGate(client({ session, user: null, userError }))).toBe("out");
    }
  });

  it("keeps the user in when the token refresh fails only because of the network", async () => {
    const sessionError = new AuthRetryableFetchError("Failed to fetch", 0);
    expect(await resolveAuthGate(client({ session: null, sessionError }))).toBe("in");
  });

  it("signs out when the refresh token is revoked or already used", async () => {
    const sessionError = new AuthApiError(
      "Invalid Refresh Token: Already Used",
      400,
      "refresh_token_already_used",
    );
    expect(await resolveAuthGate(client({ session: null, sessionError }))).toBe("out");
  });
});
