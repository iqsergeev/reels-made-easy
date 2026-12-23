import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTENT_MODELS } from "@/lib/content-models";
import { KIE_MODEL_IDS, buildKieTask, createKieTask, getKieTask, kieErrorOf } from "@/lib/kie-client.server";
import * as genServer from "@/lib/content-generation.server";
import { checkGenerationAccess, moscowDayStart } from "@/lib/content-generation.server";

const base = { prompt: "кот на подоконнике", aspect: "4:5", params: { size: "1K", count: 1 }, refs: {} };

describe("генерация «Мой контент»: сборка запроса к провайдеру (без сети)", () => {
  it("у каждой доступной модели есть id провайдера, недоступные - «Подключим позже»", () => {
    for (const m of CONTENT_MODELS) expect(Boolean(KIE_MODEL_IDS[m.id])).toBe(!m.later);
    expect(buildKieTask({ ...base, model: "heygen-avatar" })).toEqual({ ok: false, error: "unavailable" });
  });

  it("картинки: модель, соотношение, размер, референсы", () => {
    const r = buildKieTask({ ...base, model: "nano-banana-pro", params: { size: "2K" }, refs: { refs: ["https://x/a.jpg"] } });
    expect(r).toEqual({ ok: true, body: { model: "nano-banana-pro", input: { prompt: "кот на подоконнике", aspect_ratio: "4:5", resolution: "2K", output_format: "jpg", image_input: ["https://x/a.jpg"] } } });
    const lite = buildKieTask({ ...base, model: "nano-banana-2-lite" });
    expect(lite.ok && lite.body).toEqual({ model: "nano-banana-2-lite", input: { prompt: "кот на подоконнике", aspect_ratio: "4:5" } });
    const gpt = buildKieTask({ ...base, model: "gpt-image-2", params: { size: "2K" } });
    expect(gpt.ok && gpt.body).toEqual({ model: "gpt-image-2-text-to-image", input: { prompt: "кот на подоконнике", aspect_ratio: "4:5", resolution: "1K" } });
    const gptRef = buildKieTask({ ...base, model: "gpt-image-2", refs: { refs: ["https://x/a.jpg"] } });
    expect(gptRef.ok && gptRef.body.model).toBe("gpt-image-2-image-to-image");
  });

  it("видео: длительность в пределах, разрешение по модели, звук", () => {
    const r = buildKieTask({ ...base, model: "seedance-2-mini", aspect: "9:16", params: { duration: 99, quality: "1080p", sound: false } });
    expect(r.ok && r.body).toEqual({ model: "bytedance/seedance-2-mini", input: { prompt: "кот на подоконнике", duration: 15, aspect_ratio: "9:16", resolution: "720p", generate_audio: false } });
    const pro = buildKieTask({ ...base, model: "seedance-2-pro", aspect: "1:1", params: { duration: 4, quality: "4K", sound: true } });
    expect(pro.ok && pro.body.input).toMatchObject({ resolution: "4k", aspect_ratio: "1:1", duration: 4 });
    const omni = buildKieTask({ ...base, model: "google-omni-flash", aspect: "1:1", params: { duration: 5 }, refs: { firstFrame: ["https://x/f.jpg"], imageRefs: ["https://x/r.jpg"] } });
    expect(omni.ok && omni.body).toEqual({ model: "google/gemini-omni-flash-1-2", input: { prompt: "кот на подоконнике", duration: 5, aspect_ratio: "9:16", resolution: "720p", first_frame_url: "https://x/f.jpg" } });
    const s25 = buildKieTask({ ...base, model: "seedance-2-5", aspect: "9:16", params: { duration: 5 }, refs: { firstFrame: ["https://x/f.jpg"], imageRefs: ["https://x/r.jpg"] } });
    expect(s25.ok && s25.body.input["reference_image_urls"]).toBeUndefined();
    const s26Frames = buildKieTask({
      ...base,
      model: "seedance-2-6",
      aspect: "21:9",
      params: { duration: 30, quality: "4K", sound: true },
      refs: { firstFrame: ["https://x/f.jpg"], lastFrame: ["https://x/l.jpg"], imageRefs: ["https://x/r.jpg"] },
    });
    expect(s26Frames).toEqual({
      ok: true,
      body: {
        model: "bytedance/seedance-2-6",
        input: {
          prompt: "кот на подоконнике",
          duration: 30,
          aspect_ratio: "21:9",
          resolution: "4k",
          generate_audio: true,
          first_frame_url: "https://x/f.jpg",
          last_frame_url: "https://x/l.jpg",
        },
      },
    });
    const s26Refs = buildKieTask({
      ...base,
      model: "seedance-2-6",
      aspect: "9:16",
      params: { duration: 2, quality: "1080p", sound: false },
      refs: {
        lastFrame: ["https://x/orphan.jpg"],
        imageRefs: Array.from({ length: 35 }, (_, i) => `https://x/i${i}.jpg`),
        videoRefs: Array.from({ length: 12 }, (_, i) => `https://x/v${i}.mp4`),
        audioRefs: Array.from({ length: 12 }, (_, i) => `https://x/a${i}.mp3`),
      },
    });
    expect(s26Refs.ok && s26Refs.body.model).toBe("bytedance/seedance-2-6");
    expect(s26Refs.ok && s26Refs.body.input).toMatchObject({
      duration: 4,
      aspect_ratio: "9:16",
      resolution: "1080p",
      generate_audio: true,
    });
    expect(s26Refs.ok && s26Refs.body.input["last_frame_url"]).toBeUndefined();
    expect(s26Refs.ok && (s26Refs.body.input["reference_image_urls"] as string[]).length).toBe(30);
    expect(s26Refs.ok && (s26Refs.body.input["reference_video_urls"] as string[]).length).toBe(10);
    expect(s26Refs.ok && (s26Refs.body.input["reference_audio_urls"] as string[]).length).toBe(10);
  });

  it("HappyWan и HappyWan Prime: UPPERCASE resolution, 2-45 с, audio, кадры vs референсы", () => {
    const hw = buildKieTask({
      ...base,
      model: "happywan",
      aspect: "9:16",
      params: { duration: 30, quality: "720p", sound: true },
      refs: { firstFrame: ["https://x/f.jpg"], lastFrame: ["https://x/l.jpg"], imageRefs: ["https://x/r.jpg"] },
    });
    expect(hw).toEqual({
      ok: true,
      body: {
        model: "happywan/video",
        input: {
          prompt: "кот на подоконнике",
          duration: 30,
          aspect_ratio: "9:16",
          resolution: "720P",
          audio: true,
          first_frame_url: "https://x/f.jpg",
          last_frame_url: "https://x/l.jpg",
        },
      },
    });
    const hwRefs = buildKieTask({
      ...base,
      model: "happywan",
      aspect: "16:9",
      params: { duration: 99, quality: "480p", sound: false },
      refs: { imageRefs: ["https://x/r1.jpg"], videoRefs: ["https://x/v1.mp4"], audioRefs: ["https://x/a1.mp3"] },
    });
    expect(hwRefs).toEqual({
      ok: true,
      body: {
        model: "happywan/video",
        input: {
          prompt: "Use Audio1 for the voice and audio. кот на подоконнике",
          duration: 45,
          aspect_ratio: "16:9",
          resolution: "480P",
          audio: true,
          reference_image_urls: ["https://x/r1.jpg"],
          reference_video_urls: ["https://x/v1.mp4"],
          reference_audio_urls: ["https://x/a1.mp3"],
        },
      },
    });
    const hwPrime = buildKieTask({
      ...base,
      model: "happywan-prime",
      aspect: "1:1",
      params: { duration: 1, quality: "4K", sound: true },
      refs: { lastFrame: ["https://x/l.jpg"] },
    });
    expect(hwPrime).toEqual({
      ok: true,
      body: {
        model: "happywan/video-prime",
        input: {
          prompt: "кот на подоконнике",
          duration: 2,
          aspect_ratio: "1:1",
          resolution: "4K",
          audio: true,
          last_frame_url: "https://x/l.jpg",
        },
      },
    });
  });

  it("Muse Video 2.0: ratio, 4-30 с, 720p, референсы, previous_video, валидация промпта и таймаут", async () => {
    const t2v = buildKieTask({
      ...base,
      model: "muse-video-2",
      aspect: "9:16",
      params: { duration: 10, quality: "1080p", sound: false },
    });
    expect(t2v).toEqual({
      ok: true,
      body: {
        model: "muse/video-2-0",
        input: {
          prompt: "кот на подоконнике",
          ratio: "9:16",
          duration: 10,
          resolution: "720p",
        },
      },
    });
    // Не передаём запрещённые поля (422 у провайдера)
    expect(t2v.ok && "aspect_ratio" in t2v.body.input).toBe(false);
    expect(t2v.ok && "images" in t2v.body.input).toBe(false);
    expect(t2v.ok && "watermark" in t2v.body.input).toBe(false);
    expect(t2v.ok && "generate_audio" in t2v.body.input).toBe(false);

    const multimodal = buildKieTask({
      ...base,
      model: "muse-video-2",
      aspect: "21:9",
      params: { duration: 99, previous_video: "https://x/prev.mp4" },
      refs: {
        firstFrame: ["https://x/f.jpg"],
        imageRefs: ["https://x/f.jpg", "https://x/r2.jpg"],
        videoRefs: ["https://x/v1.mp4"],
        audioRefs: ["https://x/a1.mp3"],
      },
    });
    expect(multimodal).toEqual({
      ok: true,
      body: {
        model: "muse/video-2-0",
        input: {
          prompt: "Use @Image1 as the first frame. Use @Audio1 for the voice and audio. кот на подоконнике",
          ratio: "21:9",
          duration: 30,
          resolution: "720p",
          reference_images: ["https://x/f.jpg", "https://x/r2.jpg"],
          reference_videos: ["https://x/v1.mp4"],
          reference_audios: ["https://x/a1.mp3"],
          previous_video: "https://x/prev.mp4",
        },
      },
    });

    const minDur = buildKieTask({ ...base, model: "muse-video-2", aspect: "bad", params: { duration: 1 } });
    expect(minDur.ok && minDur.body.input).toMatchObject({ ratio: "9:16", duration: 4, resolution: "720p" });

    expect(buildKieTask({ ...base, model: "muse-video-2", prompt: "   " })).toEqual({ ok: false, error: "unavailable" });
    expect(kieErrorOf(433)).toBe("busy");

    vi.stubEnv("KIE_API_KEY", "test-key");
    const timeoutRes = await createKieTask(
      { model: "muse/video-2-0", input: { prompt: "test", ratio: "9:16", duration: 6, resolution: "720p" } },
      () => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
    );
    expect(timeoutRes).toMatchObject({ ok: false, error: "provider" });
  });

  it("аватар: без портрета и аудио не запускаем", () => {
    expect(buildKieTask({ ...base, model: "kling-avatar" })).toEqual({ ok: false, error: "refs" });
    const r = buildKieTask({ ...base, model: "kling-avatar", refs: { speaker: ["https://x/p.jpg"], speech: ["https://x/s.mp3"] } });
    expect(r.ok && r.body).toEqual({ model: "kling/ai-avatar-standard", input: { image_url: "https://x/p.jpg", audio_url: "https://x/s.mp3", prompt: "кот на подоконнике" } });
  });
});

describe("подставной провайдер", () => {
  afterEach(() => vi.unstubAllEnvs());
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

  it("без ключа сеть не трогаем", async () => {
    vi.stubEnv("KIE_API_KEY", "");
    const f = vi.fn();
    expect(await createKieTask({ model: "nano-banana-2", input: {} }, f)).toMatchObject({ ok: false, error: "not_configured" });
    expect(f).not.toHaveBeenCalled();
  });

  it("создание задачи и разбор статуса", async () => {
    vi.stubEnv("KIE_API_KEY", "test-key");
    const f = vi.fn(() => json({ code: 200, msg: "success", data: { taskId: "t1" } }));
    expect(await createKieTask({ model: "nano-banana-2", input: { prompt: "a" } }, f)).toEqual({ ok: true, taskId: "t1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.kie.ai/api/v1/jobs/createTask");
    expect(JSON.parse(String(init.body))).toEqual({ model: "nano-banana-2", input: { prompt: "a" } });
    expect(await createKieTask({ model: "x", input: {} }, () => json({ code: 402, msg: "Credits insufficient" }))).toEqual({ ok: false, error: "no_credits", message: "402 Credits insufficient" });
    expect(await getKieTask("t1", () => json({ code: 200, data: { state: "generating" } }))).toEqual({ state: "pending" });
    expect(await getKieTask("t1", () => json({ code: 200, data: { state: "success", resultJson: '{"resultUrls":["https://f/1.jpg"]}' } }))).toEqual({ state: "success", urls: ["https://f/1.jpg"] });
    expect(await getKieTask("t1", () => json({ code: 200, data: { state: "fail", failCode: "500", failMsg: "bad" } }))).toEqual({ state: "fail", message: "500 bad" });
    expect(kieErrorOf(401)).toBe("auth");
  });
});

describe("защита от трат", () => {
  const deps = (o: { paid?: boolean; admin?: boolean; configured?: boolean }) => ({
    isPaid: async () => o.paid ?? false,
    isAdmin: async () => o.admin ?? false,
    isConfigured: () => o.configured ?? true,
  });
  it("только подписка или админ, без ключа - не настроено", async () => {
    expect(await checkGenerationAccess("u", deps({}))).toBe("subscription");
    expect(await checkGenerationAccess("u", deps({ paid: true }))).toBeNull();
    expect(await checkGenerationAccess("u", deps({ admin: true }))).toBeNull();
    expect(await checkGenerationAccess("u", deps({ paid: true, configured: false }))).toBe("not_configured");
  });
  it("суточного потолка генераций нет, начало суток по Москве", () => {
    expect("GENERATION_DAILY_CAP" in genServer).toBe(false);
    expect("capAllows" in genServer).toBe(false);
    expect(moscowDayStart(Date.parse("2026-12-11T22:30:00Z"))).toBe("2026-12-11T21:00:00.000Z");
    expect(moscowDayStart(Date.parse("2026-12-11T20:30:00Z"))).toBe("2026-12-10T21:00:00.000Z");
  });

  it("Seedance 2.0 Mini/Fast/Pro: первый кадр и референсы взаимоисключающие; Seedance 2.5 до 30/10/10; GPT Image 2 до 16", () => {
    for (const id of ["seedance-2-mini", "seedance-2-fast", "seedance-2-pro"] as const) {
      const r = buildKieTask({
        ...base,
        model: id,
        aspect: "9:16",
        params: { duration: 6, quality: "720p", sound: true },
        refs: { firstFrame: ["https://x/f.jpg"], imageRefs: ["https://x/r.jpg"], audioRefs: ["https://x/a.mp3"] },
      });
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.body.input["first_frame_url"]).toBe("https://x/f.jpg");
        expect(r.body.input["reference_image_urls"]).toBeUndefined();
        expect(r.body.input["reference_audio_urls"]).toBeUndefined();
      }
    }
    const s25 = buildKieTask({
      ...base,
      model: "seedance-2-5",
      aspect: "9:16",
      params: { duration: 10, quality: "1080p", sound: true },
      refs: {
        imageRefs: Array.from({ length: 35 }, (_, i) => `https://x/i${i}.jpg`),
        videoRefs: Array.from({ length: 12 }, (_, i) => `https://x/v${i}.mp4`),
        audioRefs: Array.from({ length: 12 }, (_, i) => `https://x/a${i}.mp3`),
      },
    });
    expect(s25.ok && (s25.body.input["reference_image_urls"] as string[]).length).toBe(30);
    expect(s25.ok && (s25.body.input["reference_video_urls"] as string[]).length).toBe(10);
    expect(s25.ok && (s25.body.input["reference_audio_urls"] as string[]).length).toBe(10);

    const gpt16 = buildKieTask({
      ...base,
      model: "gpt-image-2",
      refs: { refs: Array.from({ length: 20 }, (_, i) => `https://x/r${i}.png`) },
    });
    expect(gpt16.ok && (gpt16.body.input["input_urls"] as string[]).length).toBe(16);
  });

  it("аудио-референсы: принудительно включаем звук и добавляем тег @Audio1 / Audio1, если его нет в промпте", () => {
    const museNoTag = buildKieTask({
      ...base,
      model: "muse-video-2",
      prompt: "герой рассказывает про продукт",
      refs: { audioRefs: ["https://x/v.mp3"] },
    });
    expect(museNoTag.ok && museNoTag.body.input["prompt"]).toBe("Use @Audio1 for the voice and audio. герой рассказывает про продукт");

    const museWithTag = buildKieTask({
      ...base,
      model: "muse-video-2",
      prompt: "Герой говорит голосом @Audio1",
      refs: { audioRefs: ["https://x/v.mp3"] },
    });
    expect(museWithTag.ok && museWithTag.body.input["prompt"]).toBe("Герой говорит голосом @Audio1");

    const sdSilentFlag = buildKieTask({
      ...base,
      model: "seedance-2-6",
      prompt: "говорящая голова",
      params: { duration: 10, quality: "720p", sound: false },
      refs: { imageRefs: ["https://x/p.jpg"], audioRefs: ["https://x/v.mp3"] },
    });
    expect(sdSilentFlag.ok && sdSilentFlag.body.input).toMatchObject({
      generate_audio: true,
      reference_audio_urls: ["https://x/v.mp3"],
      prompt: "Use @Audio1 for the voice and audio. говорящая голова",
    });

    const hwSilentFlag = buildKieTask({
      ...base,
      model: "happywan",
      prompt: "говорящая голова",
      params: { duration: 10, quality: "720p", sound: false },
      refs: { audioRefs: ["https://x/v.mp3"] },
    });
    expect(hwSilentFlag.ok && hwSilentFlag.body.input).toMatchObject({
      audio: true,
      reference_audio_urls: ["https://x/v.mp3"],
      prompt: "Use Audio1 for the voice and audio. говорящая голова",
    });
  });
});
