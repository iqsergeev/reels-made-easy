import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EXPRESS_TOPICS, emptyProfile, firstQuickQuestion } from "@/lib/author-unpack";
import type { AuthorUnpackState } from "@/lib/author-unpack.functions";
import { LangProvider } from "@/lib/i18n";
import { forceOkiVoiceAvailable, resetOkiVoiceAvailability } from "@/components/cabinet/OkiVoiceControls";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

const getAuthorUnpack = vi.fn();
const startAuthorUnpack = vi.fn();
const answerAuthorUnpack = vi.fn();
const buildAuthorProfile = vi.fn();
const confirmAuthorProfile = vi.fn();
const generateAuthorScenarios = vi.fn();
const startDeepUnpack = vi.fn();
const restartAuthorUnpack = vi.fn();
const continueToFullUnpack = vi.fn();
const generateAuthorKit = vi.fn();

vi.mock("@/lib/author-unpack.functions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/author-unpack.functions")>();
  return {
    ...actual,
    getAuthorUnpack: (...a: unknown[]) => getAuthorUnpack(...a),
    startAuthorUnpack: (...a: unknown[]) => startAuthorUnpack(...a),
    answerAuthorUnpack: (...a: unknown[]) => answerAuthorUnpack(...a),
    buildAuthorProfile: (...a: unknown[]) => buildAuthorProfile(...a),
    confirmAuthorProfile: (...a: unknown[]) => confirmAuthorProfile(...a),
    generateAuthorScenarios: (...a: unknown[]) => generateAuthorScenarios(...a),
    startDeepUnpack: (...a: unknown[]) => startDeepUnpack(...a),
    restartAuthorUnpack: (...a: unknown[]) => restartAuthorUnpack(...a),
    continueToFullUnpack: (...a: unknown[]) => continueToFullUnpack(...a),
    generateAuthorKit: (...a: unknown[]) => generateAuthorKit(...a),
  };
});

vi.mock("@/components/cabinet/UnpackExtraSettings", () => ({
  UnpackExtraSettings: () => <div data-testid="unpack-extra-stub" />,
}));
vi.mock("@/components/cabinet/VoiceDictationButton", () => ({
  VoiceDictationButton: () => <button type="button" data-testid="unpack-mic" aria-label="Голос" />,
  cancelVoiceDictation: () => {},
}));
vi.mock("@/components/cabinet/OkiSalesCard", () => ({ OkiSalesCard: () => null }));
vi.mock("@/components/cabinet/OkiFeedbackCard", () => ({ OkiFeedbackCard: () => null }));

vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: false })),
  transcribeOkiSpeech: vi.fn(),
}));

import { AuthorUnpack } from "@/components/cabinet/AuthorUnpack";

function idle(over: Partial<AuthorUnpackState> = {}): AuthorUnpackState {
  return {
    ok: true,
    available: true,
    started: false,
    stage: "quick",
    mode: "full",
    draft: false,
    expressLimit: 6,
    canFull: true,
    status: "interview",
    current: null,
    progress: { done: 0, total: 7 },
    history: [],
    profile: null,
    confirmed: false,
    needsProfile: false,
    deepLeft: 0,
    scenarios: [],
    firstScenario: 0,
    scenariosAt: null,
    kit: null,
    backings: null,
    ...over,
  };
}

const firstQ = firstQuickQuestion("ru");

function startedState(): AuthorUnpackState {
  return idle({
    started: true,
    current: { topic: "who", text: firstQ, followup: false },
  });
}

afterEach(() => {
  cleanup();
  resetOkiVoiceAvailability();
  vi.clearAllMocks();
});

async function chooseFull() {
  fireEvent.click(await screen.findByTestId("unpack-mode-full"));
}

function renderPage() {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AuthorUnpack />
    </LangProvider>,
  );
}

describe("база знаний о тебе: старт интервью (1.243)", () => {
  it("сразу после приветствия показывает первый вопрос и поле ввода, даже если старт ещё идёт", async () => {
    getAuthorUnpack.mockResolvedValue(idle());
    startAuthorUnpack.mockReturnValue(new Promise(() => {}));
    renderPage();
    await chooseFull();

    expect(await screen.findByTestId("oki-hello")).toBeTruthy();
    expect(screen.getByTestId("oki-hello").textContent).toContain("Начнём - ответь на первый вопрос ниже");
    expect(screen.getByTestId("oki-hello").textContent).not.toContain("Давай за 5 минут познакомимся");
    expect(screen.getByTestId("unpack-why").textContent).toBe(
      "Порядок такой: сначала база знаний о тебе - я собираю твой профиль, потом подложки в «Производстве». На подложках пишутся тексты и собираются ролики под тебя и твоих клиентов, а не общие шаблоны.",
    );
    expect(screen.getByTestId("unpack-why").textContent).not.toMatch(/\d|—/);
    expect(await screen.findByTestId("oki-question")).toHaveTextContent(firstQ);
    expect(screen.getByTestId("unpack-question-label")).toHaveTextContent("Вопрос 1 из 7");
    const input = screen.getByTestId("unpack-input") as HTMLTextAreaElement;
    expect(input.placeholder).toBe("Напиши ответ…");
    expect(screen.getByTestId("unpack-mic")).toBeTruthy();
    // Пустое поле: вместо «Отправить» круглая кнопка волны OKI; «Отправить» - когда есть текст.
    expect(screen.queryByTestId("unpack-send")).toBeNull();
    fireEvent.change(input, { target: { value: "Я тренер" } });
    expect(screen.getByTestId("unpack-send")).toBeTruthy();
    expect(screen.getByTestId("unpack-composer").className).not.toContain("sticky");
    expect(screen.getByTestId("author-unpack").className).toContain("flex-col");
    expect(screen.getByTestId("unpack-composer").className).toContain("safe-area-inset-bottom");
    expect(screen.queryByTestId("unpack-start")).toBeNull();
    expect(screen.getByTestId("unpack-progress")).toHaveTextContent("1/7");
    expect(screen.getByTestId("unpack-progress").textContent).not.toContain("Вопрос");
    expect(screen.getByTestId("unpack-q1-hint").textContent).toContain("Например");
    expect(screen.getAllByTestId("unpack-chip")).toHaveLength(3);
    expect(screen.getAllByTestId("unpack-step-locked")).toHaveLength(1);
    expect(screen.getByTestId("unpack-steps-locked-hint")).toHaveTextContent(
      "Профиль откроется после интервью",
    );
    expect(screen.getByTestId("author-unpack").textContent).not.toMatch(/—/);
  });

  it("чипы подставляют текст в поле ответа", async () => {
    getAuthorUnpack.mockResolvedValue(idle());
    startAuthorUnpack.mockResolvedValue(startedState());
    renderPage();
    await chooseFull();
    const chip = await screen.findByText("Я только начинаю");
    fireEvent.click(chip);
    expect((screen.getByTestId("unpack-input") as HTMLTextAreaElement).value).toBe("Я только начинаю");
  });

  it("у вернувшегося человека продолжает с его вопроса", async () => {
    getAuthorUnpack.mockResolvedValue(
      idle({
        started: true,
        progress: { done: 2, total: 7 },
        history: [
          { topic: "who", question: "Кто ты?", answer: "Тренер", followup: false },
          { topic: "offer", question: "Что продаёшь?", answer: "Ведение", followup: false },
        ],
        current: {
          topic: "client",
          text: "Кто твой клиент?",
          followup: false,
        },
      }),
    );
    startAuthorUnpack.mockResolvedValue(idle({ started: true }));
    renderPage();
    expect(await screen.findByTestId("oki-hello")).toHaveTextContent("Продолжим с вопроса 3");
    expect(screen.getByTestId("oki-question")).toHaveTextContent("Кто твой клиент?");
    expect(screen.getByTestId("unpack-question-label")).toHaveTextContent("Вопрос 3 из 7");
    expect(screen.getByTestId("unpack-input")).toBeTruthy();
    expect(screen.queryByTestId("unpack-q1-hint")).toBeNull();
  });

  it("при пустой уже начатой строке не зависает на приветствии и показывает запасной первый вопрос", async () => {
    getAuthorUnpack.mockResolvedValue(idle({ started: true, current: null }));
    startAuthorUnpack.mockReturnValue(new Promise(() => {}));
    renderPage();
    await chooseFull();
    expect(await screen.findByTestId("oki-question")).toHaveTextContent(firstQ);
    expect(screen.getByTestId("unpack-input")).toBeTruthy();
    expect(screen.queryByTestId("unpack-start")).toBeNull();
  });

  it("при ошибке загрузки показывает сообщение и даёт попробовать снова", async () => {
    getAuthorUnpack.mockRejectedValueOnce(new Error("network"));
    renderPage();
    expect(await screen.findByTestId("unpack-error")).toHaveTextContent("Не получилось загрузить интервью");
    expect(screen.getByTestId("unpack-retry")).toHaveTextContent("Попробовать снова");
    expect(screen.queryByTestId("unpack-input")).toBeNull();

    getAuthorUnpack.mockResolvedValueOnce(idle());
    startAuthorUnpack.mockResolvedValue(startedState());
    fireEvent.click(screen.getByTestId("unpack-retry"));
    await chooseFull();
    expect(await screen.findByTestId("unpack-input")).toBeTruthy();
    expect(await screen.findByTestId("oki-question")).toHaveTextContent(firstQ);
  });

  it("нижняя панель компактная: прогресс одной строкой, голос иконками в поле", async () => {
    forceOkiVoiceAvailable(true);
    getAuthorUnpack.mockResolvedValue(idle());
    startAuthorUnpack.mockReturnValue(new Promise(() => {}));
    renderPage();
    await chooseFull();
    await screen.findByTestId("unpack-input");
    expect(screen.getByTestId("unpack-progress")).toHaveTextContent("1/7");
    expect(screen.getByTestId("unpack-progress").textContent).not.toContain("Вопрос");
    expect(screen.getByTestId("unpack-question-label")).toHaveTextContent("Вопрос 1 из 7");
    expect(screen.getByTestId("unpack-skip")).toHaveTextContent("Пропустить");
    expect(screen.getByTestId("unpack-progress-bar")).toBeTruthy();
    expect(screen.queryByTestId("oki-autoplay")).toBeNull();
    expect(screen.queryByTestId("oki-speak")).toBeNull();
    expect(screen.getByTestId("oki-talk").tagName).toBe("BUTTON");
    expect(screen.getByTestId("oki-talk").getAttribute("aria-label")).toBe("Включить голосового помощника OKI");
    expect(screen.getByTestId("unpack-composer").textContent).not.toMatch(/—/);
  });
});

describe("база знаний о тебе: экспресс-режим (1.273)", () => {
  const expressQ = EXPRESS_TOPICS[0]!.q;

  it("на старте показывает выбор «Быстро, ~5 мин» и «Подробно», пока нет ответов", async () => {
    getAuthorUnpack.mockResolvedValue(idle());
    renderPage();
    expect(await screen.findByTestId("unpack-mode-choice")).toBeTruthy();
    expect(screen.getByTestId("unpack-mode-express")).toHaveTextContent("Быстро, ~5 мин");
    expect(screen.getByTestId("unpack-mode-full")).toHaveTextContent("Подробно");
    expect(screen.queryByTestId("unpack-input")).toBeNull();
    expect(startAuthorUnpack).not.toHaveBeenCalled();
    expect(screen.getByTestId("author-unpack").textContent).not.toMatch(/—/);
  });

  it("«Быстро» запускает экспресс: 6 вопросов, поле ответа внизу", async () => {
    getAuthorUnpack.mockResolvedValue(idle());
    startAuthorUnpack.mockResolvedValue(
      idle({
        started: true,
        mode: "express",
        progress: { done: 0, total: 6 },
        current: { topic: "who", text: expressQ, followup: false },
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByTestId("unpack-mode-express"));
    expect(await screen.findByTestId("oki-question")).toHaveTextContent(expressQ);
    expect(startAuthorUnpack).toHaveBeenCalledWith({ data: { lang: "ru", mode: "express" } });
    expect(screen.getByTestId("unpack-question-label")).toHaveTextContent("Вопрос 1 из 6");
    expect(screen.getByTestId("unpack-progress")).toHaveTextContent("1/6");
    expect(screen.getByTestId("oki-hello").textContent).toContain("6 коротких вопросов");
    expect(screen.getByTestId("unpack-composer").className).toContain("safe-area-inset-bottom");
    expect(screen.queryByTestId("unpack-mode-choice")).toBeNull();
  });

  it("у человека с ответами выбора нет, продолжается как раньше", async () => {
    getAuthorUnpack.mockResolvedValue(
      idle({
        started: true,
        history: [{ topic: "who", question: "Кто ты?", answer: "Тренер", followup: false }],
        current: { topic: "offer", text: "Что продаёшь?", followup: false },
      }),
    );
    renderPage();
    expect(await screen.findByTestId("oki-question")).toHaveTextContent("Что продаёшь?");
    expect(screen.queryByTestId("unpack-mode-choice")).toBeNull();
  });

  it("после экспресса показывает пометку «черновик» и ведёт к полной базы знаний о тебе", async () => {
    const profile = emptyProfile();
    profile.about = { text: "Тренер", src: [1] };
    profile.draft = true;
    getAuthorUnpack.mockResolvedValue(
      idle({
        started: true,
        status: "confirmed",
        mode: "full",
        draft: true,
        confirmed: true,
        profile,
        history: [{ topic: "who", question: "Кто ты?", answer: "Тренер", followup: false }],
        scenarios: [],
      }),
    );
    continueToFullUnpack.mockResolvedValue(
      idle({
        started: true,
        draft: true,
        history: [{ topic: "who", question: "Кто ты?", answer: "Тренер", followup: false }],
        progress: { done: 5, total: 7 },
        current: { topic: "now_after", text: "Как выглядит день клиента?", followup: false },
      }),
    );
    renderPage();
    expect(await screen.findByTestId("unpack-draft-note")).toHaveTextContent(
      "Это черновик - без полной привязки к твоей нише.",
    );
    expect(screen.getByTestId("unpack-draft-badge")).toHaveTextContent("Черновик");
    expect(screen.queryByTestId("unpack-deep")).toBeNull();
    expect(screen.getByTestId("author-unpack").textContent).not.toMatch(/—/);
    fireEvent.click(screen.getByTestId("unpack-full"));
    expect(await screen.findByTestId("oki-question")).toHaveTextContent("Как выглядит день клиента?");
    expect(continueToFullUnpack).toHaveBeenCalledWith({ data: { lang: "ru" } });
    expect(screen.getByTestId("oki-hello")).toHaveTextContent("Продолжим с вопроса 6");
    expect(screen.queryByTestId("unpack-draft-note")).toBeNull();
  });

  it("на бесплатном тарифе экспресс - 5 вопросов, а для полной базы знаний о тебе вместо кнопки карточка подписки", async () => {
    getAuthorUnpack.mockResolvedValue(idle({ expressLimit: 5, canFull: false }));
    startAuthorUnpack.mockResolvedValue(
      idle({
        started: true,
        mode: "express",
        expressLimit: 5,
        canFull: false,
        progress: { done: 0, total: 5 },
        current: { topic: "who", text: expressQ, followup: false },
      }),
    );
    renderPage();
    expect(await screen.findByTestId("unpack-mode-express")).toHaveTextContent("5 коротких вопросов");
    fireEvent.click(screen.getByTestId("unpack-mode-express"));
    expect(await screen.findByTestId("unpack-question-label")).toHaveTextContent("Вопрос 1 из 5");
    expect(screen.getByTestId("oki-hello").textContent).toContain("5 коротких вопросов");

    cleanup();
    const profile = emptyProfile();
    profile.about = { text: "Тренер", src: [1] };
    profile.draft = true;
    getAuthorUnpack.mockResolvedValue(
      idle({
        started: true,
        status: "confirmed",
        draft: true,
        expressLimit: 5,
        canFull: false,
        confirmed: true,
        profile,
        history: [{ topic: "who", question: "Кто ты?", answer: "Тренер", followup: false }],
      }),
    );
    renderPage();
    expect(await screen.findByTestId("unpack-draft-note")).toHaveTextContent("Это черновик");
    expect(screen.getByTestId("plan-limit-card")).toBeTruthy();
    expect(screen.queryByTestId("unpack-full")).toBeNull();
    expect(screen.getByTestId("author-unpack").textContent).not.toMatch(/—/);
  });

  it("после экспресса показывает набор (хуки, текст на подложку, призыв) и не показывает сценарии", async () => {
    const profile = emptyProfile();
    profile.about = { text: "Тренер", src: [1] };
    profile.draft = true;
    const kit = {
      hooks: [
        { title: "Почему ты не худеешь", desc: "Про привычки" },
        { title: "Три ошибки новичка", desc: "Про старт" },
        { title: "Что я ем на завтрак", desc: "Про питание" },
      ],
      stories: [
        {
          paragraphs: [
            "Я тренер и каждый день вижу одно и то же: люди бросают на второй неделе, потому что ждут чуда от зала.",
            "Но дело не в зале, а в привычках.",
            "Я покажу, как начать с малого и не бросить, даже если времени почти нет и сил тоже...",
          ],
        },
      ],
      cta: ["Пиши мне в директ слово СТАРТ, и я пришлю план на неделю."],
      generatedAt: "2026-12-07T00:00:00Z",
    };
    getAuthorUnpack.mockResolvedValue(
      idle({
        started: true,
        status: "confirmed",
        draft: true,
        canFull: false,
        confirmed: true,
        profile,
        kit,
        history: [{ topic: "who", question: "Кто ты?", answer: "Тренер", followup: false }],
        scenarios: [
          {
            type: "story",
            title: "Старый сценарий",
          } as never,
        ],
      }),
    );
    renderPage();
    expect(await screen.findByTestId("unpack-kit")).toBeTruthy();
    // Списков и кнопок «Скопировать» нет: хуки, текст и призыв сами идут в ролики.
    expect(screen.getByTestId("unpack-kit-line").textContent).toContain("сами подставятся");
    expect(screen.queryByTestId("unpack-kit-hooks")).toBeNull();
    expect(screen.queryByTestId("unpack-kit-stories")).toBeNull();
    expect(screen.queryByTestId("unpack-kit-cta")).toBeNull();
    expect(screen.getByTestId("author-unpack").textContent).not.toContain("Почему ты не худеешь");
    expect(screen.queryByText("Скопировать")).toBeNull();
    // Шаги: только «Интервью» и «Профиль».
    expect(screen.getByTestId("author-unpack").querySelectorAll("ol > li")).toHaveLength(2);
    expect(screen.getByTestId("author-unpack").textContent).not.toContain("Сценарии");
    expect(screen.queryByTestId("unpack-scenarios")).toBeNull();
    expect(screen.queryByTestId("unpack-generate")).toBeNull();
    expect(screen.queryByTestId("unpack-deep-line")).toBeNull();
    expect(generateAuthorKit).not.toHaveBeenCalled();
    expect(screen.getByTestId("author-unpack").textContent).not.toMatch(/—|5 сценариев/);
  });
});

describe("база знаний о тебе: реплика-вопрос к OKI (1.355)", () => {
  it("показывает реплику человека и объяснение с тем же вопросом, счётчик не двигается", async () => {
    const pain = "С какой проблемой к тебе приходят? Напиши так, как говорит сам клиент.";
    const ack =
      "Собираем твою базу знаний о тебе: вопрос 4 из 7 - про то, с чем к тебе приходят клиенты. Ответь своими словами, и идём дальше.";
    getAuthorUnpack.mockResolvedValue(
      idle({
        started: true,
        progress: { done: 3, total: 7 },
        history: [
          { topic: "who", question: "Кто ты?", answer: "Тренер", followup: false },
          { topic: "offer", question: "Что продаёшь?", answer: "Ведение", followup: false },
          { topic: "client", question: "Кто клиент?", answer: "Мамы", followup: false },
        ],
        current: { topic: "pain", text: pain, followup: false, ack, aside: "чё делаем" },
      }),
    );
    renderPage();
    const aside = await screen.findByTestId("unpack-aside");
    expect(aside).toHaveTextContent(pain);
    expect(aside).toHaveTextContent("чё делаем");
    const q = screen.getByTestId("oki-question");
    expect(q.textContent).toContain(ack);
    expect(q.textContent).toContain(pain);
    expect(screen.getByTestId("unpack-question-label")).toHaveTextContent("Вопрос 4 из 7");
  });
});
