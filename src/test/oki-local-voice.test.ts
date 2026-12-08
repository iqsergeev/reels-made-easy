import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  createBreaker,
  localSpeakerFor,
  normalizeLocalVoiceUrl,
  OKI_LOCAL_SPEAKERS,
  parseOkiVoiceProvider,
} from "@/lib/oki-local-voice";
import { localConfigFrom, localSpeech, localTranscribe } from "@/lib/oki-local-voice.server";
import { OKI_VOICES } from "@/lib/oki-voices";

const cfg = { url: "https://voice.example.test", token: "t".repeat(40) };

describe("переключатель провайдера голоса", () => {
  it("local и eleven явно, всё прочее - auto", () => {
    expect(parseOkiVoiceProvider("local")).toBe("local");
    expect(parseOkiVoiceProvider(" ELEVEN ")).toBe("eleven");
    expect(parseOkiVoiceProvider("auto")).toBe("auto");
    expect(parseOkiVoiceProvider("")).toBe("auto");
    expect(parseOkiVoiceProvider(undefined)).toBe("auto");
    expect(parseOkiVoiceProvider("что-то")).toBe("auto");
  });
});

describe("голоса OKI на своём сервере", () => {
  it("у каждого из 6 голосов свой диктор", () => {
    expect(OKI_VOICES).toHaveLength(6);
    const speakers = OKI_VOICES.map((v) => OKI_LOCAL_SPEAKERS[v.id]);
    for (const s of speakers) expect(s).toMatch(/^ru_[a-z]+$/);
    expect(new Set(speakers).size).toBe(6);
  });
  it("чужой голос - диктор голоса по умолчанию", () => {
    expect(localSpeakerFor("nope")).toBe(OKI_LOCAL_SPEAKERS[OKI_VOICES[0]!.id]);
  });
});

describe("адрес и токен сервера", () => {
  it("только https (http - лишь localhost), без слэша на конце", () => {
    expect(normalizeLocalVoiceUrl("https://a.example/")).toBe("https://a.example");
    expect(normalizeLocalVoiceUrl("http://a.example")).toBeNull();
    expect(normalizeLocalVoiceUrl("http://127.0.0.1:8090")).toBe("http://127.0.0.1:8090");
    expect(normalizeLocalVoiceUrl("мусор")).toBeNull();
    expect(normalizeLocalVoiceUrl("")).toBeNull();
  });
  it("короткий токен не принимается", () => {
    expect(localConfigFrom("https://a.example", "short")).toBeNull();
    expect(localConfigFrom("https://a.example", "x".repeat(32))).toEqual({ url: "https://a.example", token: "x".repeat(32) });
  });
});

describe("предохранитель", () => {
  it("после 3 сбоев подряд пропускает свой сервер минуту, успех сбрасывает счёт", () => {
    const b = createBreaker(3, 60_000);
    b.fail(0);
    b.fail(0);
    b.ok();
    b.fail(0);
    b.fail(0);
    expect(b.allow(0)).toBe(true);
    b.fail(1000);
    expect(b.allow(2000)).toBe(false);
    expect(b.allow(61_000)).toBe(true);
  });
});

describe("запросы к своему серверу", () => {
  it("озвучка: токен в заголовке, поток mp3 отдаётся", async () => {
    let auth = "";
    const res = await localSpeech(cfg, "Привет", "ru_eduard", {
      fetchImpl: async (url, init) => {
        expect(url).toBe("https://voice.example.test/tts");
        auth = new Headers(init?.headers).get("Authorization") ?? "";
        return new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "audio/mpeg" } });
      },
    });
    expect(auth).toBe(`Bearer ${cfg.token}`);
    expect(res).not.toBeNull();
  });
  it("озвучка: ошибка, 503 или таймаут первого байта - null (уходим на запасной)", async () => {
    expect(await localSpeech(cfg, "x", "ru_eduard", { fetchImpl: async () => new Response("busy", { status: 503 }) })).toBeNull();
    expect(await localSpeech(cfg, "x", "ru_eduard", { fetchImpl: async () => { throw new Error("down"); } })).toBeNull();
    const slow = await localSpeech(cfg, "x", "ru_eduard", {
      timeoutMs: 20,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    });
    expect(slow).toBeNull();
  });
  it("распознавание: текст или null", async () => {
    const ok = await localTranscribe(cfg, new Uint8Array([1]), "audio/webm", {
      fetchImpl: async () => Response.json({ text: "  привет   мир " }),
    });
    expect(ok).toBe("привет мир");
    const bad = await localTranscribe(cfg, new Uint8Array([1]), "audio/webm", {
      fetchImpl: async () => Response.json({ error: "x" }, { status: 400 }),
    });
    expect(bad).toBeNull();
  });
});

describe("подключение в коде", () => {
  const server = readFileSync("src/lib/oki-voice.server.ts", "utf8");
  it("ключ облачного голоса не тронут, остаток символов проверяется только на облачном пути", () => {
    expect(server).toContain('readServerSecret("ELEVENLABS_API_KEY")');
    const local = server.indexOf("localSpeech(");
    const peek = server.indexOf("peekCharsLeft();", local);
    expect(local).toBeGreaterThan(0);
    expect(peek).toBeGreaterThan(local);
  });
  it("маршрут озвучки отвечает 503 только если нет ни своего сервера, ни облачного", () => {
    const route = readFileSync("src/routes/api/oki-speech.ts", "utf8");
    expect(route).toContain("isOkiVoiceAvailable()");
  });
  it("миграция: доступ к адресу и токену только у service_role", () => {
    const sql = readFileSync("drizzle/migrations/0077_oki_local_voice.sql", "utf8");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.oki_local_voice_config\(\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.oki_local_voice_config\(\) TO service_role/);
    expect(sql).not.toMatch(/create_secret/);
  });
});

describe("самообновление адреса туннеля", () => {
  it("принимает только https-туннели без пути и порта", async () => {
    const { isAllowedTunnelUrl, sameToken } = await import("@/lib/oki-local-voice");
    expect(isAllowedTunnelUrl("https://abc-def-1.trycloudflare.com")).toBe(true);
    expect(isAllowedTunnelUrl("https://abc-def-1.trycloudflare.com/")).toBe(true);
    expect(isAllowedTunnelUrl("https://1-2-3-4.sslip.io")).toBe(true);
    expect(isAllowedTunnelUrl("http://abc.trycloudflare.com")).toBe(false);
    expect(isAllowedTunnelUrl("https://evil.example.com")).toBe(false);
    expect(isAllowedTunnelUrl("https://abc.trycloudflare.com.evil.com")).toBe(false);
    expect(isAllowedTunnelUrl("https://abc.trycloudflare.com/x")).toBe(false);
    expect(isAllowedTunnelUrl("https://abc.trycloudflare.com:8443")).toBe(false);
    expect(sameToken("a".repeat(20), "a".repeat(20))).toBe(true);
    expect(sameToken("a".repeat(20), "b".repeat(20))).toBe(false);
    expect(sameToken("", "")).toBe(false);
  });
  it("маршрут проверяет токен и сам сервер, пишет адрес только через service_role", () => {
    const route = readFileSync("src/routes/api/public/oki-voice-url.ts", "utf8");
    expect(route).toContain("sameToken(got, token)");
    expect(route).toContain("/speakers");
    expect(route).toContain("saveLocalVoiceUrl(clean)");
    const sql = readFileSync("drizzle/migrations/0078_oki_local_voice_url.sql", "utf8");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.oki_local_voice_set_url\(text\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.oki_local_voice_set_url\(text\) TO service_role/);
  });
});
