import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { firstQuickQuestion } from "@/lib/author-unpack";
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
  };
});

vi.mock("@/components/cabinet/UnpackExtraSettings", () => ({
  UnpackExtraSettings: () => <div data-testid="unpack-extra-stub" />,
}));
vi.mock("@/components/cabinet/VoiceDictationButton", () => ({
  VoiceDictationButton: () => <button type="button" data-testid="unpack-mic" aria-label="Голос" />,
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

function renderPage() {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AuthorUnpack />
    </LangProvider>,
  );
}

describe("распаковка: старт интервью (1.243)", () => {
  it("сразу после приветствия показывает первый вопрос и поле ввода, даже если старт ещё идёт", async () => {
    getAuthorUnpack.mockResolvedValue(idle());
    startAuthorUnpack.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(await screen.findByTestId("oki-hello")).toBeTruthy();
    expect(screen.getByTestId("oki-hello").textContent).toContain("Начнём - ответь на первый вопрос ниже");
    expect(screen.getByTestId("oki-hello").textContent).not.toContain("Давай за 5 минут познакомимся");
    expect(screen.getByTestId("unpack-why").textContent).toBe(
      "Зачем это: после распаковки я пишу хуки, заголовки и сценарии под тебя и твоих клиентов, а не общие шаблоны.",
    );
    expect(screen.getByTestId("unpack-why").textContent).not.toMatch(/\d|—/);
    expect(await screen.findByTestId("oki-question")).toHaveTextContent(firstQ);
    expect(screen.getByTestId("unpack-question-label")).toHaveTextContent("Вопрос 1 из 7");
    const input = screen.getByTestId("unpack-input") as HTMLTextAreaElement;
    expect(input.placeholder).toBe("Напиши ответ…");
    expect(screen.getByTestId("unpack-mic")).toBeTruthy();
    expect(screen.getByTestId("unpack-send")).toBeTruthy();
    expect(screen.getByTestId("unpack-composer").className).not.toContain("sticky");
    expect(screen.getByTestId("author-unpack").className).toContain("flex-col");
    expect(screen.getByTestId("unpack-composer").className).toContain("safe-area-inset-bottom");
    expect(screen.queryByTestId("unpack-start")).toBeNull();
    expect(screen.getByTestId("unpack-progress")).toHaveTextContent("1/7");
    expect(screen.getByTestId("unpack-progress").textContent).not.toContain("Вопрос");
    expect(screen.getByTestId("unpack-q1-hint").textContent).toContain("Например");
    expect(screen.getAllByTestId("unpack-chip")).toHaveLength(3);
    expect(screen.getAllByTestId("unpack-step-locked")).toHaveLength(2);
    expect(screen.getByTestId("unpack-steps-locked-hint")).toHaveTextContent(
      "Профиль и сценарии откроются после интервью",
    );
    expect(screen.getByTestId("author-unpack").textContent).not.toMatch(/—/);
  });

  it("чипы подставляют текст в поле ответа", async () => {
    getAuthorUnpack.mockResolvedValue(idle());
    startAuthorUnpack.mockResolvedValue(startedState());
    renderPage();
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
    expect(await screen.findByTestId("unpack-input")).toBeTruthy();
    expect(await screen.findByTestId("oki-question")).toHaveTextContent(firstQ);
  });

  it("нижняя панель компактная: прогресс одной строкой, голос иконками в поле", async () => {
    forceOkiVoiceAvailable(true);
    getAuthorUnpack.mockResolvedValue(idle());
    startAuthorUnpack.mockReturnValue(new Promise(() => {}));
    renderPage();
    await screen.findByTestId("unpack-input");
    expect(screen.getByTestId("unpack-progress")).toHaveTextContent("1/7");
    expect(screen.getByTestId("unpack-progress").textContent).not.toContain("Вопрос");
    expect(screen.getByTestId("unpack-question-label")).toHaveTextContent("Вопрос 1 из 7");
    expect(screen.getByTestId("unpack-skip")).toHaveTextContent("Пропустить");
    expect(screen.getByTestId("unpack-progress-bar")).toBeTruthy();
    const autoplay = screen.getByTestId("oki-autoplay");
    expect(autoplay.tagName).toBe("BUTTON");
    expect(autoplay.getAttribute("aria-label")).toBe("Озвучивать ответы OKI");
    expect(autoplay.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("oki-talk").tagName).toBe("BUTTON");
    expect(screen.getByTestId("oki-talk").getAttribute("aria-label")).toBe("Поговорить с OKI");
    expect(screen.getByTestId("unpack-composer").textContent).not.toMatch(/—/);
  });
});
