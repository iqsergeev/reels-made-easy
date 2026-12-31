import { afterEach, describe, expect, it, vi } from "vitest";
import { handleMcpRequest } from "@/lib/mcp.server";
import { oauthScopes } from "@/lib/mcp-scopes";
import { estimateVoiceover, builtinVoices } from "@/lib/voiceover";
import { __setVoiceoverDeps, type VoiceoverDeps } from "@/lib/voiceover.server";
import { OKI_VOICE_ID_ADAM } from "@/lib/oki-voices";
import { applyRussianStress } from "@/lib/russian-stress";

const scope = async (userId: string) => ({ supabase: {} as never, userId });
const post = (body: unknown) =>
  new Request("https://xreels.one/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer xr_test" },
    body: JSON.stringify(body),
  });
const call = (name: string, args: unknown = {}) =>
  post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
type Rpc = {
  result: {
    isError?: boolean;
    content: { text: string }[];
    tools?: { name: string; description: string }[];
  };
};
const body = async (res: Response) => (await res.json()) as Rpc;
const auth =
  (userId = "user-1", actionsEnabled = true) =>
  async () => ({
    ok: true as const,
    userId,
    scopes: oauthScopes(),
    actionsEnabled,
  });
const run = async (name: string, args: unknown = {}, userId = "user-1", actions = true) => {
  const res = await handleMcpRequest(call(name, args), { auth: auth(userId, actions), scope });
  const b = await body(res);
  return { isError: Boolean(b.result.isError), text: b.result.content[0]!.text };
};

const SAVED = "NikitaVoice0123";
const TEXT = "Привет! Это xReels, и сегодня мы говорим о контенте.";

function fakeDeps(over: Partial<VoiceoverDeps> & { balanceValue?: number; admin?: boolean } = {}) {
  const state = {
    balance: over.balanceValue ?? 100,
    debits: [] as { userId: string; amount: number }[],
    refunds: 0,
    synth: [] as string[],
  };
  const deps: VoiceoverDeps = {
    siteKey: () => "sk_site",
    userKey: async () => "sk_user",
    listVoices: async (key) => ({
      ok: true,
      items:
        key === "sk_user"
          ? [
              {
                id: SAVED,
                name: "Никита ElevenLabs",
                language: "ru",
                gender: "male",
                preview: "https://example.com/p.mp3",
                own: true,
              },
            ]
          : [],
      next: null,
    }),
    synthesize: async (_key, voiceId, text) => {
      state.synth.push(voiceId + "|" + text);
      return { ok: true, audio: new Uint8Array(2000) };
    },
    access: async () => null,
    balance: async () => state.balance,
    debit: async (userId, amount) => {
      if (state.balance < amount) return { ok: false, reason: "insufficient" };
      state.balance -= amount;
      state.debits.push({ userId, amount });
      return { ok: true, balance: state.balance };
    },
    refund: async (_u, amount) => {
      state.refunds += 1;
      state.balance += amount;
    },
    store: async (userId) => ({
      storagePath: "generated-content/" + userId + "/voiceover/f1.mp3",
      fileId: "f1",
      audioUrl: "https://storage.example/signed/f1.mp3",
    }),
    duration: async () => 4.26,
    ...over,
  };
  __setVoiceoverDeps(deps);
  return state;
}

afterEach(() => {
  __setVoiceoverDeps(null);
  vi.restoreAllMocks();
});

describe("озвучка по сохранённому voice ID через MCP", () => {
  it("tools/list показывает list_voices, estimate_voiceover и generate_voiceover без сторонних названий", async () => {
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), {
      auth: auth(),
      scope,
    });
    const tools = (await body(res)).result.tools!;
    const names = tools.map((t) => t.name);
    for (const n of ["list_voices", "estimate_voiceover", "generate_voiceover"])
      expect(names).toContain(n);
    const text = tools
      .filter((t) => /voice/.test(t.name))
      .map((t) => t.name + t.description)
      .join(" ");
    expect(text).not.toMatch(/eleven|heygen|yandex|speechkit|ruaccent|grok|zernio/i);
  });

  it("list_voices отдаёт встроенные и сохранённые голоса, названия без сторонних сервисов", async () => {
    fakeDeps();
    const r = await run("list_voices");
    expect(r.isError).toBe(false);
    const data = JSON.parse(r.text);
    const ids = data.voices.map((v: { voiceId: string }) => v.voiceId);
    expect(ids).toContain(OKI_VOICE_ID_ADAM);
    expect(ids).toContain(SAVED);
    expect(data.voices.find((v: { voiceId: string }) => v.voiceId === SAVED).name).toBe("Никита");
    expect(r.text).not.toMatch(/eleven|heygen|yandex|ruaccent/i);
  });

  it("estimate_voiceover и dryRun показывают стоимость и баланс без списания и без синтеза", async () => {
    const st = fakeDeps({ balanceValue: 50 });
    const est = estimateVoiceover(TEXT);
    const a = await run("estimate_voiceover", { text: TEXT, voiceId: SAVED });
    expect(a.isError).toBe(false);
    const da = JSON.parse(a.text);
    expect(da.estimatedCredits).toBe(est.estimatedCredits);
    expect(da.balance).toBe(50);
    expect(da.enoughCredits).toBe(true);
    const b = await run("generate_voiceover", { text: TEXT, voiceId: SAVED, dryRun: true });
    expect(JSON.parse(b.text).estimatedCredits).toBe(est.estimatedCredits);
    const c = await run("generate_voiceover", { text: TEXT, voiceId: SAVED, estimateOnly: true });
    expect(JSON.parse(c.text).dryRun).toBe(true);
    expect(st.debits).toEqual([]);
    expect(st.synth).toEqual([]);
    expect(st.balance).toBe(50);
  });

  it("стоимость: 4 кредита за каждые начатые 30 секунд, минимум 1", () => {
    expect(estimateVoiceover("Да").estimatedCredits).toBe(1);
    expect(estimateVoiceover("а".repeat(339)).estimatedCredits).toBe(4);
    expect(estimateVoiceover("а".repeat(360)).estimatedCredits).toBe(5);
    expect(builtinVoices().length).toBeGreaterThan(0);
  });

  it("generate_voiceover списывает кредиты, возвращает audioUrl и исходный текст без ударений", async () => {
    const st = fakeDeps({ balanceValue: 50 });
    const r = await run("generate_voiceover", { text: TEXT, voiceId: SAVED });
    expect(r.isError).toBe(false);
    const d = JSON.parse(r.text);
    const cost = estimateVoiceover(TEXT).estimatedCredits;
    expect(d.audioUrl).toBe("https://storage.example/signed/f1.mp3");
    expect(d.voiceId).toBe(SAVED);
    expect(d.creditsCharged).toBe(cost);
    expect(d.balanceAfter).toBe(50 - cost);
    expect(d.durationSec).toBe(4.3);
    expect(d.text).toBe(TEXT);
    expect(d.text).not.toContain("\u0301");
    expect(st.debits).toEqual([{ userId: "user-1", amount: cost }]);
    expect(st.synth).toEqual([SAVED + "|" + TEXT]);
  });

  it("русский текст уходит в синтез с ударениями", async () => {
    const stressed = await applyRussianStress(TEXT, { format: "unicode", serviceUrl: "" });
    expect(stressed).toContain("\u0301");
    const sent: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)).text);
      return new Response(new Uint8Array(500), { status: 200 });
    });
    const { synthesizeSpeech } = await import("@/lib/elevenlabs.server");
    const out = await synthesizeSpeech("sk_x", SAVED, TEXT);
    expect(out.ok).toBe(true);
    expect(sent[0]).toBe(stressed);
    fetchSpy.mockRestore();
  });

  it("кредиты списываются и у админа", async () => {
    const st = fakeDeps({ balanceValue: 50, admin: true });
    const r = await run("generate_voiceover", { text: TEXT, voiceId: SAVED }, "admin-1");
    expect(r.isError).toBe(false);
    expect(st.debits).toEqual([
      { userId: "admin-1", amount: estimateVoiceover(TEXT).estimatedCredits },
    ]);
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync("src/lib/voiceover.server.ts", "utf8"),
    );
    expect(src).not.toMatch(/isAdmin|is_admin/);
  });

  it("нехватка кредитов - отказ без синтеза и списания", async () => {
    const st = fakeDeps({ balanceValue: 0 });
    const r = await run("generate_voiceover", { text: TEXT, voiceId: SAVED });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("Кредитов не хватает");
    expect(st.synth).toEqual([]);
    expect(st.debits).toEqual([]);
  });

  it("нет voiceId или чужой voiceId - понятная ошибка без списания", async () => {
    const st = fakeDeps();
    const a = await run("generate_voiceover", { text: TEXT });
    expect(a.isError).toBe(true);
    expect(a.text).toContain("voiceId");
    const b = await run("generate_voiceover", { text: TEXT, voiceId: "UnknownVoice999" });
    expect(b.isError).toBe(true);
    expect(b.text).toContain("list_voices");
    const c = await run("estimate_voiceover", { text: TEXT, voiceId: "../../etc" });
    expect(c.isError).toBe(true);
    expect(st.debits).toEqual([]);
  });

  it("сбой синтеза возвращает кредиты", async () => {
    const st = fakeDeps({
      balanceValue: 50,
      synthesize: async () => ({ ok: false, error: "provider" }),
    });
    const r = await run("generate_voiceover", { text: TEXT, voiceId: SAVED });
    expect(r.isError).toBe(true);
    expect(st.refunds).toBe(1);
    expect(st.balance).toBe(50);
    expect(r.text).not.toMatch(/eleven/i);
  });

  it("без переключателя «Действия» generate_voiceover закрыт, а estimate_voiceover работает", async () => {
    const st = fakeDeps();
    const a = await run("generate_voiceover", { text: TEXT, voiceId: SAVED }, "user-1", false);
    expect(a.isError).toBe(true);
    const b = await run("estimate_voiceover", { text: TEXT, voiceId: SAVED }, "user-1", false);
    expect(b.isError).toBe(false);
    expect(st.debits).toEqual([]);
  });

  it("расчёт стоимости работает без подписки, а сам запуск без подписки отклоняется", async () => {
    const st = fakeDeps({ access: async () => "subscription" });
    const a = await run("estimate_voiceover", { text: TEXT, voiceId: SAVED });
    expect(a.isError).toBe(false);
    expect(JSON.parse(a.text).estimatedCredits).toBe(estimateVoiceover(TEXT).estimatedCredits);
    const b = await run("generate_voiceover", { text: TEXT, voiceId: SAVED, dryRun: true });
    expect(b.isError).toBe(false);
    const c = await run("generate_voiceover", { text: TEXT, voiceId: SAVED });
    expect(c.isError).toBe(true);
    expect(c.text).toContain("подписке");
    expect(st.debits).toEqual([]);
    expect(st.synth).toEqual([]);
  });

  it("без ключа озвучки на сервере расчёт стоимости встроенного голоса всё равно работает", async () => {
    const st = fakeDeps({ siteKey: () => null, userKey: async () => null, balanceValue: 80 });
    const a = await run("estimate_voiceover", { text: TEXT, voiceId: OKI_VOICE_ID_ADAM });
    expect(a.isError).toBe(false);
    expect(JSON.parse(a.text).estimatedCredits).toBe(estimateVoiceover(TEXT).estimatedCredits);
    expect(st.debits).toEqual([]);
  });

  it("без ключа озвучки на сервере встроенный голос озвучивается ключом модуля голосов пользователя", async () => {
    const used: string[] = [];
    const st = fakeDeps({
      siteKey: () => null,
      balanceValue: 80,
      synthesize: async (key, voiceId) => {
        used.push(key + "|" + voiceId);
        return { ok: true, audio: new Uint8Array(2000) };
      },
    });
    const a = await run("generate_voiceover", { text: TEXT, voiceId: OKI_VOICE_ID_ADAM });
    expect(a.isError).toBe(false);
    expect(used).toEqual(["sk_user|" + OKI_VOICE_ID_ADAM]);
    expect(st.debits.length).toBe(1);
  });
});

describe("каталог голосов и синтез через серверный модуль озвучки", () => {
  it("list_voices отдаёт стабильный каталог с voiceId, полом и описанием", async () => {
    fakeDeps({ userKey: async () => null, siteKey: () => "configured" });
    const r = await run("list_voices");
    const data = JSON.parse(r.text) as {
      voices: {
        voiceId: string;
        name: string;
        gender: string | null;
        description?: string | null;
      }[];
    };
    expect(data.voices.length).toBeGreaterThanOrEqual(20);
    const adam = data.voices.find((v) => v.voiceId === OKI_VOICE_ID_ADAM);
    expect(adam?.name).toBe("Энергичный");
    expect(adam?.gender).toBe("male");
    expect(adam?.description).toBeTruthy();
    expect(r.text).not.toMatch(/eleven|kie\.ai|ruaccent/i);
  });

  it("принимает название голоса вместо voiceId и возвращает стабильный voiceId", async () => {
    const state = fakeDeps();
    const r = await run("estimate_voiceover", { text: TEXT, voiceId: "Liam" });
    expect(r.isError).toBe(false);
    const data = JSON.parse(r.text) as {
      voiceId: string;
      estimatedCredits: number;
      balance: number;
    };
    expect(data.voiceId).toBe("TX3LPaxmHKxFdv7VOQHJ");
    expect(data.estimatedCredits).toBeGreaterThan(0);
    expect(data.balance).toBe(100);
    expect(state.debits).toHaveLength(0);
  });

  it("отличает MP3 от HTML-страницы", async () => {
    const { looksLikeMp3 } = await import("@/lib/kie-voiceover.server");
    const id3 = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0]);
    const frame = new Uint8Array([0xff, 0xfb, 0x90, 0x00]);
    const html = new TextEncoder().encode("<!DOCTYPE html><html>");
    expect(looksLikeMp3(id3)).toBe(true);
    expect(looksLikeMp3(frame)).toBe(true);
    expect(looksLikeMp3(html)).toBe(false);
  });
});
