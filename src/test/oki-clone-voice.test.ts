import { describe, expect, it } from "vitest";
import { cloneConfigFrom, cloneSpeech, OKI_CLONE_TEXT_MAX, OKI_CLONE_TIMEOUT_MS } from "@/lib/oki-clone-voice.server";

const cfg = { url: "https://clone.example.test", token: "t".repeat(40), timeoutMs: 1000 };
const wav = new Uint8Array(2000);

describe("настройки клона голоса", () => {
  it("нужны https-адрес и токен от 16 символов", () => {
    expect(cloneConfigFrom("https://a.trycloudflare.com/", "x".repeat(20))).toEqual({
      url: "https://a.trycloudflare.com",
      token: "x".repeat(20),
      timeoutMs: OKI_CLONE_TIMEOUT_MS,
    });
    expect(cloneConfigFrom("http://example.com", "x".repeat(20))).toBeNull();
    expect(cloneConfigFrom("https://a.example", "short")).toBeNull();
    expect(cloneConfigFrom(undefined, undefined)).toBeNull();
  });
  it("таймаут из переменной в пределах 1-95 секунд", () => {
    expect(cloneConfigFrom("https://a.example", "x".repeat(20), "60000")?.timeoutMs).toBe(60000);
    expect(cloneConfigFrom("https://a.example", "x".repeat(20), "999999")?.timeoutMs).toBe(OKI_CLONE_TIMEOUT_MS);
    expect(cloneConfigFrom("https://a.example", "x".repeat(20), "abc")?.timeoutMs).toBe(OKI_CLONE_TIMEOUT_MS);
  });
});

describe("озвучка клоном", () => {
  it("шлёт текст с токеном и возвращает звук", async () => {
    let seen: { url: string; init?: RequestInit | undefined } | null = null;
    const res = await cloneSpeech(cfg, "Привет!", {
      fetchImpl: async (url, init) => {
        seen = { url, init };
        return new Response(wav, { status: 200, headers: { "Content-Type": "audio/wav" } });
      },
    });
    expect(res).not.toBeNull();
    expect(res).not.toBe("skip");
    expect((res as { type: string }).type).toBe("audio/wav");
    expect(seen!.url).toBe("https://clone.example.test/tts");
    expect((seen!.init!.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${cfg.token}`);
    expect(JSON.parse(String(seen!.init!.body))).toEqual({ text: "Привет!" });
  });
  it("длинный текст не отправляет", async () => {
    let called = false;
    const res = await cloneSpeech(cfg, "а".repeat(OKI_CLONE_TEXT_MAX + 1), {
      fetchImpl: async () => {
        called = true;
        return new Response(wav);
      },
    });
    expect(res).toBe("skip");
    expect(called).toBe(false);
  });
  it("ошибка, не звук или обрыв - null", async () => {
    expect(await cloneSpeech(cfg, "Да.", { fetchImpl: async () => new Response("x", { status: 503 }) })).toBeNull();
    expect(
      await cloneSpeech(cfg, "Да.", {
        fetchImpl: async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }),
      }),
    ).toBeNull();
    expect(await cloneSpeech(cfg, "Да.", { fetchImpl: async () => Promise.reject(new Error("down")) })).toBeNull();
  });
  it("не дождались - null по таймауту", async () => {
    const res = await cloneSpeech(cfg, "Да.", {
      timeoutMs: 20,
      fetchImpl: (_u, init) =>
        new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("abort")))),
    });
    expect(res).toBeNull();
  });
  it("413 от сервера - не сбой, а пропуск", async () => {
    expect(await cloneSpeech(cfg, "Да.", { fetchImpl: async () => new Response("{}", { status: 413 }) })).toBe("skip");
  });
});

import { isAllowedCloneTunnelUrl, loadCloneVoiceConfig, setReportedCloneUrl } from "@/lib/oki-clone-voice.server";

describe("смена адреса клона", () => {
  it("только https-туннели без пути и порта", () => {
    expect(isAllowedCloneTunnelUrl("https://abc123.app.lhr.life")).toBe(true);
    expect(isAllowedCloneTunnelUrl("https://some-words-here.trycloudflare.com/")).toBe(true);
    expect(isAllowedCloneTunnelUrl("https://evil.example.com")).toBe(false);
    expect(isAllowedCloneTunnelUrl("https://abc.app.lhr.life:8443")).toBe(false);
    expect(isAllowedCloneTunnelUrl("https://abc.app.lhr.life/x")).toBe(false);
    expect(isAllowedCloneTunnelUrl("http://abc.app.lhr.life")).toBe(false);
  });
  it("сообщённый адрес важнее адреса из окружения", () => {
    const prevUrl = process.env["OKI_TTS_URL"];
    const prevTok = process.env["OKI_TTS_TOKEN"];
    process.env["OKI_TTS_URL"] = "https://old.app.lhr.life";
    process.env["OKI_TTS_TOKEN"] = "x".repeat(32);
    expect(loadCloneVoiceConfig()?.url).toBe("https://old.app.lhr.life");
    setReportedCloneUrl("https://new.app.lhr.life");
    expect(loadCloneVoiceConfig()?.url).toBe("https://new.app.lhr.life");
    setReportedCloneUrl(null);
    if (prevUrl === undefined) delete process.env["OKI_TTS_URL"]; else process.env["OKI_TTS_URL"] = prevUrl;
    if (prevTok === undefined) delete process.env["OKI_TTS_TOKEN"]; else process.env["OKI_TTS_TOKEN"] = prevTok;
  });
});

