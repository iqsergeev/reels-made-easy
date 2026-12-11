import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { correctOkiTranscript, isUsableUtterance } from "@/lib/oki-voice";
import { cancelOkiVoice, getOkiVoiceEpoch, speakOkiText, trackOkiAbort } from "@/lib/oki-voice-client";

describe("обрывки речи не реплики", () => {
  it("«А?», «Ак.», «э», пустое - отбрасываются", () => {
    for (const t of ["А?", "Ак.", "э", "Эм...", "", "  ", "м", "а а"]) expect(isUsableUtterance(t), t).toBe(false);
  });
  it("настоящие короткие и обычные реплики проходят", () => {
    for (const t of ["Да", "нет", "Стоп.", "Ок", "А тебя как зовут?", "Покажи календарь", "Оки, привет"]) expect(isUsableUtterance(t), t).toBe(true);
  });
});

describe("поправки слов распознавания", () => {
  it("имя помощника и название сервиса", () => {
    expect(correctOkiTranscript("Аки, расскажи, как собрать ролик")).toBe("Оки, расскажи, как собрать ролик");
    expect(correctOkiTranscript("О'кей, покажи календарь")).toBe("Оки, покажи календарь");
    expect(correctOkiTranscript("Привет, окей. Давай придумаем хок")).toBe("Привет, Оки. Давай придумаем хук");
    expect(correctOkiTranscript("Кит, привет")).toBe("Оки, привет");
    expect(correctOkiTranscript("Выложи видео Fix Rills завтра")).toBe("Выложи видео xReels завтра");
    expect(correctOkiTranscript("это Wixrills")).toBe("это xReels");
    expect(correctOkiTranscript("Викс Рилс")).toBe("xReels");
  });
  it("обычные слова не трогает", () => {
    expect(correctOkiTranscript("Я видел кита, это окей")).toBe("Я видел кита, это окей");
    expect(correctOkiTranscript("Хоккей и хокей")).toBe("Хоккей и хокей");
    expect(correctOkiTranscript("идеи для рилсов")).toBe("идеи для рилсов");
    expect(correctOkiTranscript("идеи для релсов")).toBe("идеи для рилсов");
    expect(correctOkiTranscript("Подключи автопастин")).toBe("Подключи автопостинг");
  });
});

describe("отбой разговора", () => {
  it("обрывает запросы в полёте и поднимает номер разговора", () => {
    const a = trackOkiAbort();
    const b = trackOkiAbort();
    const before = getOkiVoiceEpoch();
    cancelOkiVoice();
    expect(a.signal.aborted).toBe(true);
    expect(b.signal.aborted).toBe(true);
    expect(getOkiVoiceEpoch()).toBe(before + 1);
  });
  it("озвучка, начатая до отбоя, после отбоя не стартует и не ходит на сервер", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const stale = getOkiVoiceEpoch();
    cancelOkiVoice();
    const res = await speakOkiText("Привет, это длинный ответ OKI.", undefined, { epoch: stale });
    expect(res.ok).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("подключение в коде", () => {
  const bar = readFileSync("src/components/cabinet/OkiVoiceBar.tsx", "utf8");
  it("кнопка отбоя гасит звук сразу, до анимации ухода панели", () => {
    const start = bar.indexOf("const requestHangup");
    const req = bar.slice(start, bar.indexOf("\n  };", start));
    expect(req.indexOf("cancelOkiVoice()")).toBeGreaterThan(-1);
    expect(req.indexOf("cancelOkiVoice()")).toBeLessThan(req.indexOf("setLeaving(true)"));
  });
  it("кружок загрузки на кнопке микрофона убран, кнопка - переключатель с aria-pressed", () => {
    expect(bar).not.toContain("LoaderCircle");
    expect(bar).not.toContain("animate-spin");
    expect(bar).toContain("pressed={muted}");
  });
  it("лента чата не получает отступ под панель, подсказка замирает при открытой панели", () => {
    const chat = readFileSync("src/components/cabinet/AssistantChat.tsx", "utf8");
    expect(chat).not.toContain("oki-voice-panel-space");
    expect(chat).toContain("!text && !okiVoiceOpen");
    expect(bar).not.toContain("oki-voice-panel-space");
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/data-oki-voice-open="true"\] \[data-testid="cabinet-main"\] \*/);
  });
  it("предохранители распознавания: пауза 1,1 с и минимум звучания 0,4 с", () => {
    expect(bar).toContain("const SILENCE_MS = 1100");
    expect(bar).toContain("const MIN_VOICED_MS = 400");
  });
});

describe("голос по умолчанию", () => {
  it("Adam (по умолчанию) - диктор ru_igor, и ни один диктор не повторяется", async () => {
    const { localSpeakerFor, OKI_LOCAL_SPEAKERS } = await import("@/lib/oki-local-voice");
    const { OKI_DEFAULT_VOICE_ID } = await import("@/lib/oki-voices");
    expect(localSpeakerFor(OKI_DEFAULT_VOICE_ID)).toBe("ru_igor");
    expect(localSpeakerFor(null)).toBe("ru_igor");
    const all = Object.values(OKI_LOCAL_SPEAKERS);
    expect(new Set(all).size).toBe(all.length);
  });
});
