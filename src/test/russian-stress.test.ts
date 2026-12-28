import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyRussianStress,
  applyRussianStressDictionaryOnly,
  applyStressDictionary,
  plusToAcute,
  resetRussianStressCache,
  stripStressMarks,
} from "@/lib/russian-stress";
import { prepareVideoSpeechPrompt } from "@/lib/video-speech-prep";

const A = "\u0301";

afterEach(() => {
  resetRussianStressCache();
  vi.unstubAllEnvs();
});

const service = (accented: (text: string) => string) =>
  vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { text: string };
    return new Response(JSON.stringify({ text: accented(body.text) }), { status: 200 });
  });

describe("словарь брендов и омографов", () => {
  it("бренды по-русски с ударением", () => {
    expect(plusToAcute(applyStressDictionary("В xReels и OKI новый рилс"))).toBe(
      `В икс-ри${A}лс и О${A}ки новый ри${A}лс`,
    );
    expect(plusToAcute(applyStressDictionary("Заходи на xreels.one и смотри иксрилс"))).toBe(
      `Заходи на икс-ри${A}лс и смотри икс-ри${A}лс`,
    );
    expect(plusToAcute(applyStressDictionary("ОКИ помогает"))).toBe(`О${A}ки помогает`);
  });
  it("частые слова и омографы", () => {
    const out = plusToAcute(
      applyStressDictionary("Контент и маркетинг: он звонит, включит договор и каталог"),
    );
    expect(out).toBe(
      `Конте${A}нт и ма${A}ркетинг: он звони${A}т, включи${A}т догово${A}р и катало${A}г`,
    );
  });
  it("не ставит двойное ударение на уже размеченное слово", () => {
    expect(applyStressDictionary("звон+ит")).toBe("звон+ит");
    expect(applyStressDictionary(`звони${A}т`)).toBe("звон+ит");
    expect(applyStressDictionary("конт+ент")).toBe("конт+ент");
  });
});

describe("форматы движков", () => {
  it("unicode: U+0301 после ударной гласной", async () => {
    const out = await applyRussianStress("xReels и OKI", { format: "unicode", serviceUrl: null });
    expect(out).toBe(`икс-ри${A}лс и О${A}ки`);
    expect(out).not.toContain("+");
  });
  it("yandex: + перед ударной гласной", async () => {
    const out = await applyRussianStress("xReels и OKI, контент", {
      format: "yandex",
      serviceUrl: null,
    });
    expect(out).toBe("икс-р+илс и +Оки, конт+ент");
    expect(out).not.toContain(A);
  });
});

describe("сервис ударений", () => {
  it("берёт разметку сервиса и поверх кладёт словарь", async () => {
    const f = service((s) =>
      s.replace("молоко", "молок+о").replace("звонит", "зв+онит").replace("двери", "двер+и"),
    );
    const out = await applyRussianStress("Он звонит, на двери молоко", {
      serviceUrl: "http://stress.test",
      fetchImpl: f,
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0]![0])).toBe("http://stress.test/accent");
    expect(out).toBe(`Он звони${A}т, на двери${A} молоко${A}`);
  });
  it("сохраняет SSML-теги, ссылки и упоминания", async () => {
    const f = service((s) => s.replace(/молоко/g, "молок+о"));
    const src =
      '<speak>Пей <break time="300ms"/> молоко</speak> тут https://xreels.one/app и @Image1 молоко';
    const out = await applyRussianStress(src, { serviceUrl: "http://stress.test", fetchImpl: f });
    expect(out).toContain('<break time="300ms"/>');
    expect(out).toContain("https://xreels.one/app");
    expect(out).toContain("@Image1");
    expect(out).toContain(`молоко${A}`);
    for (const call of f.mock.calls)
      expect(String((JSON.parse(String(call[1]?.body)) as { text: string }).text)).not.toContain(
        "<",
      );
  });
  it("fallback на словарь, если сервис недоступен", async () => {
    const f = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    const out = await applyRussianStress("В xReels он звонит про молоко", {
      serviceUrl: "http://stress.test",
      fetchImpl: f,
    });
    expect(out).toBe(`В икс-ри${A}лс он звони${A}т про молоко`);
  });
  it("fallback при ошибке сервиса и при испорченном ответе", async () => {
    const bad = vi.fn(async () => new Response("oops", { status: 500 }));
    expect(
      await applyRussianStress("Он звонит", { serviceUrl: "http://stress.test", fetchImpl: bad }),
    ).toBe(`Он звони${A}т`);
    const wrong = service(() => "совсем другой текст");
    expect(
      await applyRussianStress("Он звонит", { serviceUrl: "http://stress.test", fetchImpl: wrong }),
    ).toBe(`Он звони${A}т`);
  });
  it("fallback по таймауту", async () => {
    const slow = vi.fn(
      (_u: string, init?: RequestInit) =>
        new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener("abort", () => rej(new Error("aborted")));
        }),
    );
    const t0 = Date.now();
    const out = await applyRussianStress("Он звонит", {
      serviceUrl: "http://stress.test",
      fetchImpl: slow,
      timeoutMs: 50,
    });
    expect(out).toBe(`Он звони${A}т`);
    expect(Date.now() - t0).toBeLessThan(1500);
  });
  it("ручная разметка в исходнике сохраняется", async () => {
    const f = service((s) => s.replace("замок", "зам+ок").replace("стоит", "сто+ит"));
    const out = await applyRussianStress("Старинный зам+ок стоит", {
      serviceUrl: "http://stress.test",
      fetchImpl: f,
    });
    expect(out).toBe(`Старинный замо${A}к стои${A}т`);
  });
});

describe("не-русский текст и чистые субтитры", () => {
  it("текст без кириллицы не меняется и сервис не вызывается", async () => {
    const f = service((s) => s);
    const src = "A man says xReels and OKI are great";
    expect(await applyRussianStress(src, { serviceUrl: "http://stress.test", fetchImpl: f })).toBe(
      src,
    );
    expect(f).not.toHaveBeenCalled();
    expect(applyRussianStressDictionaryOnly(src)).toBe(src);
  });
  it("латиница рядом с русским текстом не портится, кроме брендов", async () => {
    const out = await applyRussianStress("Сними Reels в CapCut для Instagram про xReels", {
      serviceUrl: null,
    });
    expect(out).toContain("CapCut");
    expect(out).toContain("Instagram");
    expect(out).toContain(`ри${A}лс`);
    expect(out).toContain(`икс-ри${A}лс`);
  });
  it("числа и пунктуация сохраняются", async () => {
    expect(await applyRussianStress("Скидка 18+ и 5 + 5, да?", { serviceUrl: null })).toBe(
      "Скидка 18+ и 5 + 5, да?",
    );
  });
  it("stripStressMarks возвращает чистый текст для субтитров", async () => {
    const src = "В xReels и OKI он звонит";
    const stressed = await applyRussianStress(src, { serviceUrl: null });
    expect(stressed).not.toBe(src);
    expect(stripStressMarks(stressed)).toBe("В икс-рилс и Оки он звонит");
    expect(stripStressMarks("икс-р+илс, +оки, 18+")).toBe("икс-рилс, оки, 18+");
    // Исходная строка не мутирует.
    expect(src).toBe("В xReels и OKI он звонит");
  });
});

describe("видео со встроенной речью", () => {
  it("словарь даёт ударную гласную заглавной", () => {
    expect(prepareVideoSpeechPrompt("В xReels и OKI он звонит")).toBe("В икс-рИлс и Оки он звонИт");
  });
});
