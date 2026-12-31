import { describe, expect, it } from "vitest";
import { handleMcpRequest } from "@/lib/mcp.server";
import { oauthScopes } from "@/lib/mcp-scopes";
import {
  VOICE_CLONE_CREDITS,
  cleanVoiceName,
  cloneSpeechPrompt,
  isClonedVoiceId,
  isPublicHttpsUrl,
  newClonedVoiceId,
} from "@/lib/voice-clone";
import { isVoiceIdShape } from "@/lib/voiceover";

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
const auth = () => async () => ({
  ok: true as const,
  userId: "user-1",
  scopes: oauthScopes(),
  actionsEnabled: true,
});
const run = async (name: string, args: unknown = {}) => {
  const res = await handleMcpRequest(call(name, args), { auth: auth(), scope });
  const b = (await res.json()) as Rpc;
  return { isError: Boolean(b.result.isError), text: b.result.content[0]!.text };
};

describe("клонирование голоса через MCP", () => {
  it("tools/list показывает clone_voice и delete_voice без сторонних названий", async () => {
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), {
      auth: auth(),
      scope,
    });
    const tools = ((await res.json()) as Rpc).result.tools!;
    const names = tools.map((t) => t.name);
    expect(names).toContain("clone_voice");
    expect(names).toContain("delete_voice");
    const clone = tools.find((t) => t.name === "clone_voice")!;
    expect(clone.description).toContain("consent");
    expect(clone.description).toContain("dryRun");
    const text = tools
      .filter((t) => /voice/.test(t.name))
      .map((t) => t.name + t.description)
      .join(" ");
    expect(text).not.toMatch(
      /eleven|heygen|yandex|speechkit|ruaccent|grok|zernio|kie|minimax|fish|seed|bytedance|gemini/i,
    );
  });

  it("clone_voice без названия или без аудио объясняет, что передать", async () => {
    const a = await run("clone_voice", { audioUrl: "https://example.com/a.mp3", consent: true });
    expect(a.isError).toBe(true);
    expect(a.text).toContain("name");
    const b = await run("clone_voice", { name: "Никита", consent: true });
    expect(b.isError).toBe(true);
    expect(b.text).toContain("audioUrl");
  });

  it("clone_voice без подтверждения разрешения не создаёт голос", async () => {
    const r = await run("clone_voice", { name: "Никита", audioUrl: "https://example.com/a.mp3" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("разрешение");
    expect(r.text).toContain("consent: true");
  });

  it("clone_voice отклоняет непубличные ссылки", async () => {
    const r = await run("clone_voice", {
      name: "Никита",
      audioUrl: "https://127.0.0.1/a.mp3",
      consent: true,
    });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("https");
  });

  it("delete_voice без voiceId просит его передать", async () => {
    const r = await run("delete_voice", {});
    expect(r.isError).toBe(true);
    expect(r.text).toContain("voiceId");
  });

  it("voiceId своего голоса устойчивый и подходит под формат voiceId", () => {
    const id = newClonedVoiceId("A1B2C3D4E5F60718293A4B5C");
    expect(id).toBe("xv_a1b2c3d4e5f60718293a");
    expect(isClonedVoiceId(id)).toBe(true);
    expect(isVoiceIdShape(id)).toBe(true);
    expect(isClonedVoiceId("pNInz6obpgDQGcFmaJgB")).toBe(false);
  });

  it("название голоса чистится, задание на озвучку просит только речь голосом референса", () => {
    expect(cleanVoiceName("  Никита   ведущий ")).toBe("Никита ведущий");
    expect(cleanVoiceName("")).toBeNull();
    expect(cleanVoiceName("x".repeat(81))).toBeNull();
    const p = cloneSpeechPrompt('Привет, "друзья"!', "ru");
    expect(p).toContain("reference audio 1");
    expect(p).toContain("без музыки");
    expect(p).toContain('"Привет, друзья!"');
    expect(VOICE_CLONE_CREDITS).toBe(10);
  });

  it("ссылка на референс только публичная https", () => {
    expect(isPublicHttpsUrl("https://xreels.one/storage/v1/object/sign/a.mp3")).toBe(true);
    expect(isPublicHttpsUrl("http://xreels.one/a.mp3")).toBe(false);
    expect(isPublicHttpsUrl("https://localhost/a.mp3")).toBe(false);
    expect(isPublicHttpsUrl("https://10.0.0.5/a.mp3")).toBe(false);
    expect(isPublicHttpsUrl("https://192.168.1.2/a.mp3")).toBe(false);
  });
});
