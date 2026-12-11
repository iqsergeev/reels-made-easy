import { beforeEach, describe, expect, it, vi } from "vitest";

const signOutMock = vi.fn(async (_opts?: unknown) => ({ error: null }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signOut: (opts?: unknown) => signOutMock(opts), getUser: vi.fn() } },
}));

import { signOut } from "@/lib/auth";

describe("выход из аккаунта", () => {
  beforeEach(() => signOutMock.mockClear());

  it("обычный «Выйти» закрывает сессию только на этом устройстве", async () => {
    await signOut();
    expect(signOutMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
  });
});
