import { describe, expect, it, vi } from "vitest";
import { buildHeygenVideoBody, checkHeygenKey, createHeygenVideo, getHeygenVideo, listHeygenAvatars, listHeygenVoices, uploadHeygenAsset } from "@/lib/heygen.server";
import { checkElevenKey, listElevenVoices, synthesizeSpeech } from "@/lib/elevenlabs.server";
import { cleanModuleKey, looksLikeModuleKey, maskModuleKey } from "@/lib/module-keys";
import { estimateSpeechSeconds, heygenVideoId, isHeygenTask } from "@/lib/avatar-video";
import { checkAvatarAccess } from "@/lib/avatar-video.server";
import { readFileSync } from "node:fs";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const KEY = "hg_test_key_0123456789abcdef";

describe("модуль HeyGen: свой ключ, мок API", () => {
  it("ключ проверяется профилем аккаунта и не уходит никуда, кроме заголовка", async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json(200, { data: { username: "x" } }));
    expect(await checkHeygenKey(KEY, f)).toEqual({ ok: true });
    expect(f.mock.calls[0]![0]).toBe("https://api.heygen.com/v3/users/me");
    expect((f.mock.calls[0]![1]!.headers as Record<string, string>)["x-api-key"]).toBe(KEY);
    expect(await checkHeygenKey(KEY, async () => json(401, {}))).toEqual({ ok: false, error: "invalid" });
  });

  it("аватары и голоса берутся у сервиса по запросу", async () => {
    const f = vi.fn(async (u: string) =>
      u.includes("/v3/avatars/looks")
        ? json(200, { data: [{ id: "look1", name: "Анна", preview_image_url: "https://x/a.jpg", status: "completed" }], has_more: true, next_token: "t2" })
        : json(200, { data: [{ voice_id: "v1", name: "Полина", language: "Russian", gender: "female", preview_audio_url: "https://x/p.mp3", mode: "instant", status: "active" }], has_more: false }),
    );
    const av = await listHeygenAvatars(KEY, { own: false }, f);
    expect(av).toEqual({ ok: true, items: [{ id: "look1", name: "Анна", image: "https://x/a.jpg", video: null, gender: null, own: false, voiceId: null }], next: "t2" });
    expect(f.mock.calls[0]![0]).toContain("ownership=public");
    const vo = await listHeygenVoices(KEY, { own: false, language: "Russian", gender: "female" }, f);
    expect(vo.ok && vo.items[0]!.name).toBe("Полина");
    expect(f.mock.calls[1]![0]).toContain("type=public");
    expect(f.mock.calls[1]![0]).toContain("language=Russian");
  });

  it("тело видео: аватар + текст + голос сервиса, фото + своя речь, субтитры", () => {
    const a = buildHeygenVideoBody({ source: { kind: "avatar", avatarId: "look1" }, script: "Привет", voice: { kind: "heygen", voiceId: "v1" }, aspect: "9:16", resolution: "1080p", captions: false });
    expect(a).toMatchObject({ type: "avatar", avatar_id: "look1", script: "Привет", voice_id: "v1", aspect_ratio: "9:16", resolution: "1080p" });
    expect(a["caption"]).toBeUndefined();
    const b = buildHeygenVideoBody({ source: { kind: "photo", assetId: "img1" }, script: "x", voice: { kind: "audio", assetId: "aud1" }, aspect: "1:1", resolution: "720p", captions: true });
    expect(b).toMatchObject({ type: "image", image_asset_id: "img1", audio_asset_id: "aud1", caption: { style: "default" } });
    expect(b["script"]).toBeUndefined();
  });

  it("запуск, статус и загрузка файла", async () => {
    expect(await createHeygenVideo(KEY, { source: { kind: "avatar", avatarId: "l" }, script: "x", voice: { kind: "heygen", voiceId: "v" }, aspect: "9:16", resolution: "1080p", captions: false }, "idem", async () => json(200, { data: { video_id: "vid1" } }))).toEqual({ ok: true, videoId: "vid1" });
    expect((await createHeygenVideo(KEY, { source: { kind: "avatar", avatarId: "l" }, script: "x", voice: { kind: "heygen", voiceId: "v" }, aspect: "9:16", resolution: "1080p", captions: false }, "idem", async () => json(402, { error: { code: "insufficient_credit" } }))).ok).toBe(false);
    expect(await getHeygenVideo(KEY, "vid1", async () => json(200, { data: { status: "processing" } }))).toEqual({ state: "pending" });
    expect(await getHeygenVideo(KEY, "vid1", async () => json(200, { data: { status: "completed", video_url: "https://x/v.mp4", duration: 5 } }))).toMatchObject({ state: "ready", url: "https://x/v.mp4" });
    expect(await uploadHeygenAsset(KEY, new Uint8Array([1, 2]), "audio/mpeg", "a.mp3", async () => json(200, { data: { asset_id: "as1", url: "u", mime_type: "audio/mpeg", size_bytes: 2 } }))).toEqual({ ok: true, assetId: "as1" });
  });
});

describe("модуль ElevenLabs: свой ключ, мок API", () => {
  it("проверка ключа, голоса и озвучка", async () => {
    expect(await checkElevenKey(KEY, async () => json(200, { voices: [] }))).toEqual({ ok: true });
    expect(await checkElevenKey(KEY, async () => json(401, {}))).toEqual({ ok: false, error: "invalid" });
    const v = await listElevenVoices(KEY, { query: "anna" }, async () => json(200, { voices: [{ voice_id: "e1", name: "Anna", category: "cloned", labels: { gender: "female" }, preview_url: "https://x/e.mp3" }], has_more: false }));
    expect(v).toEqual({ ok: true, items: [{ id: "e1", name: "Anna", language: null, gender: "female", preview: "https://x/e.mp3", own: true }], next: null });
    const f = vi.fn(async () => new Response(new Uint8Array([9, 9, 9]), { status: 200 }));
    const s = await synthesizeSpeech(KEY, "e1", "Привет", f);
    expect(s.ok && s.audio.length).toBe(3);
    expect(String((f.mock.calls[0] as unknown[])[0])).toContain("/v1/text-to-speech/e1");
  });
});

describe("правила", () => {
  it("ключ: чистка, форма, маска", () => {
    expect(cleanModuleKey('  "abc"  ')).toBe("abc");
    expect(looksLikeModuleKey("short")).toBe(false);
    expect(looksLikeModuleKey(KEY)).toBe(true);
    expect(maskModuleKey("cdef")).toBe("••••cdef");
  });
  it("длительность по тексту как в образце", () => {
    expect(estimateSpeechSeconds("a".repeat(59))).toBe(5);
    expect(estimateSpeechSeconds("a".repeat(180))).toBe(16);
    expect(isHeygenTask("heygen:abc")).toBe(true);
    expect(heygenVideoId("heygen:abc")).toBe("abc");
    expect(isHeygenTask("task_123")).toBe(false);
  });
  it("генерация только подписке и админу", async () => {
    expect(await checkAvatarAccess("u", { isAdmin: async () => false, isPaid: async () => false })).toBe("subscription");
    expect(await checkAvatarAccess("u", { isAdmin: async () => true, isPaid: async () => false })).toBeNull();
    expect(await checkAvatarAccess("u", { isAdmin: async () => false, isPaid: async () => true })).toBeNull();
    expect(await checkAvatarAccess("u", { isAdmin: async () => false, isPaid: async () => true, onlyBackings: async () => true })).toBe("subscription");
  });
  it("общего ключа сайта нет, ключи не логируются, аватар не вернулся в панель генерации", () => {
    for (const f of ["src/lib/heygen.server.ts", "src/lib/elevenlabs.server.ts", "src/lib/module-keys.server.ts", "src/lib/modules.functions.ts"]) {
      const src = readFileSync(f, "utf8");
      expect(src).not.toMatch(/process\.env\[?["']?(HEYGEN|ELEVEN)/);
      expect(src).not.toMatch(/console\.(log|error)\([^)]*\bkey\b\)/);
    }
    expect(readFileSync("src/components/cabinet/ContentGenerationPanel.tsx", "utf8")).not.toContain("AvatarStudio");
  });
});
