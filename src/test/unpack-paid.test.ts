import { beforeEach, describe, expect, it, vi } from "vitest";

// Серверные функции без сети: handler вызываем напрямую.
vi.mock("@tanstack/react-start", () => {
  const builder = () => {
    const b = {
      middleware: () => b,
      inputValidator: () => b,
      handler: (h: unknown) => h,
    };
    return b;
  };
  return { createServerFn: builder };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

let paid = false;
const saveUnpackRow = vi.fn(async () => true);
const synthesizeUnpack = vi.fn();
const consume = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/unpack.server", () => ({
  loadUnpackPaid: async () => paid,
  saveUnpackRow: (...a: unknown[]) => saveUnpackRow(...(a as [])),
  synthesizeUnpack: (...a: unknown[]) => synthesizeUnpack(...(a as [])),
  loadUnpackRow: async () => ({
    available: true,
    answers: null,
    profile: null,
    completedAt: null,
    done: false,
  }),
  loadUnpackGate: async () => ({ available: true, express: true, done: false, paid }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  },
}));
vi.mock("@/lib/onboarding-chat.functions", () => ({ consumeOnboardingAiCall: () => consume() }));

import { analyzeUnpack, confirmUnpack, saveUnpackDraft } from "@/lib/unpack.functions";
import { EMPTY_UNPACK_ANSWERS } from "@/lib/unpack";

type H = (arg: {
  data?: unknown;
  context: { userId: string };
}) => Promise<{ ok?: boolean; code?: string; error?: string }>;
const answers = {
  ...EMPTY_UNPACK_ANSWERS,
  about: "риелтор в Казани",
  audience: "молодые семьи",
  pains: "боятся переплатить",
  desires: "своя квартира",
  difference: "веду лично",
};

beforeEach(() => {
  paid = false;
  saveUnpackRow.mockClear();
  synthesizeUnpack.mockClear();
  consume.mockClear();
});

describe("full knowledge base about you is paid: the server refuses free users", () => {
  it("analysis: free user gets «доступна с подпиской», no AI call, nothing saved", async () => {
    const res = await (analyzeUnpack as unknown as H)({
      data: { answers, lang: "ru" },
      context: { userId: "u1" },
    });
    expect(res.ok).toBe(false);
    expect(res.code).toBe("paid");
    expect(String(res.error)).toMatch(/Полная база знаний о тебе доступна с подпиской/);
    expect(String(res.error)).toMatch(/«Подписка»/);
    expect(consume).not.toHaveBeenCalled();
    expect(synthesizeUnpack).not.toHaveBeenCalled();
    expect(saveUnpackRow).not.toHaveBeenCalled();
  });

  it("confirm and draft are refused too", async () => {
    const c = await (confirmUnpack as unknown as H)({ context: { userId: "u1" } });
    expect(c.code).toBe("paid");
    const d = await (saveUnpackDraft as unknown as H)({
      data: { answers },
      context: { userId: "u1" },
    });
    expect(d.ok).toBe(false);
    expect(saveUnpackRow).not.toHaveBeenCalled();
  });

  it("with an active subscription the analysis goes through", async () => {
    paid = true;
    synthesizeUnpack.mockResolvedValueOnce(null);
    const res = await (analyzeUnpack as unknown as H)({
      data: { answers, lang: "ru" },
      context: { userId: "u1" },
    });
    expect(consume).toHaveBeenCalled();
    expect(synthesizeUnpack).toHaveBeenCalled();
    expect(res.code).toBe("failed");
  });
});
