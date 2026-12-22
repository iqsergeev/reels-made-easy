import { describe, expect, it } from "vitest";
import { prepareVideoSpeechPrompt } from "@/lib/video-speech-prep";
import { buildKieTask } from "@/lib/kie-client.server";

describe("prepareVideoSpeechPrompt", () => {
  it("combining acute -> uppercase vowel", () => {
    expect(prepareVideoSpeechPrompt("Он звони\u0301т, до\u0301брый и краси\u0301вее")).toBe("Он звонИт, дОбрый и красИвее");
  });
  it("+ before vowel, numbers untouched", () => {
    expect(prepareVideoSpeechPrompt("Он звон+ит, з+амок +очень, крас+ивее")).toBe("Он звонИт, зАмок Очень, красИвее");
    expect(prepareVideoSpeechPrompt("Контент 18+ и 5 + 5 это десять")).toBe("Контент 18+ и 5 + 5 это десять");
  });
  it("unambiguous ё", () => {
    expect(prepareVideoSpeechPrompt("Еще одна съемка, говори четко")).toBe("Ещё одна съёмка, говори чётко");
    expect(prepareVideoSpeechPrompt("Мой ролик своего бренда")).toBe("Мой ролик своего бренда");
  });
  it("brands phonetic, urls and mentions kept", () => {
    const out = prepareVideoSpeechPrompt("@Image1 говорит: в xReels и OKI всё просто, смотри https://xreels.one/app @Audio1 @Video1");
    expect(out).toBe("@Image1 говорит: в икс рилс и Оки всё просто, смотри https://xreels.one/app @Audio1 @Video1");
    expect(prepareVideoSpeechPrompt("Заходи на xreels.one сегодня")).toBe("Заходи на икс рилс сегодня");
  });
  it("english and audio-off untouched", () => {
    expect(prepareVideoSpeechPrompt("A man says xReels is great, cinematic dolly shot")).toBe("A man says xReels is great, cinematic dolly shot");
    expect(prepareVideoSpeechPrompt("Еще", { audioEnabled: false })).toBe("Еще");
  });
});

describe("buildKieTask speech prep", () => {
  const base = { aspect: "9:16", params: {}, refs: {} } as const;
  const promptOf = (r: ReturnType<typeof buildKieTask>) => (r.ok ? String((r.body.input as Record<string, unknown>)["prompt"]) : "");
  const ru = "Он говорит: еще звон+ит";
  it("applies to muse-video-2 and seedance-2-6 with sound", () => {
    expect(promptOf(buildKieTask({ ...base, model: "muse-video-2", prompt: ru }))).toContain("ещё звонИт");
    expect(promptOf(buildKieTask({ ...base, model: "seedance-2-6", prompt: ru, params: { sound: true } }))).toContain("ещё звонИт");
  });
  it("skips seedance without sound, image models and kling-avatar", () => {
    expect(promptOf(buildKieTask({ ...base, model: "seedance-2-6", prompt: ru, params: { sound: false } }))).toContain("еще звон+ит");
    const img = buildKieTask({ ...base, model: "nano-banana-pro", prompt: ru });
    expect(img.ok).toBe(true);
    expect(promptOf(img)).toBe(ru);
    const av = buildKieTask({ ...base, model: "kling-avatar", prompt: ru, refs: { speaker: ["https://x/a.jpg"], speech: ["https://x/a.mp3"] } });
    expect(av.ok).toBe(true);
    expect(promptOf(av)).toBe(ru);
  });
});
