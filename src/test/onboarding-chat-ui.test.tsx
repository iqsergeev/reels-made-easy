import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const act = vi.fn();
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: (...args: unknown[]) => act(...args),
}));

import { OnboardingChat, directionPhrase } from "@/components/cabinet/OnboardingChat";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { ONB_START, applyOnboardingTier, onbReduce, type OnbState } from "@/lib/onboarding-chat";

afterEach(() => {
  cleanup();
  act.mockReset();
});

function renderChat(state: OnbState, onDone = vi.fn()) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OnboardingChat variant="funnel" eyebrow="Шаг 2 из 6" initialState={state} onDone={onDone} />
    </LangProvider>,
  );
  return { onDone };
}

describe("OnboardingChat", () => {
  it("asks the first question with quick replies and a composer", () => {
    renderChat(ONB_START);
    expect(screen.getByText(ru.onboardingChat.q.who)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Риелтор" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.onboardingChat.skip })).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("sends a chip as the answer and shows the next question", async () => {
    const next = onbReduce(ONB_START, { type: "answer", step: "who", text: "Риелтор" });
    act.mockResolvedValue({ ok: true, available: true, state: next, completedAt: null });
    renderChat(ONB_START);
    fireEvent.click(screen.getByRole("button", { name: "Риелтор" }));
    expect(act).toHaveBeenCalledWith({
      data: { action: { type: "answer", step: "who", text: "Риелтор" }, lang: "ru" },
    });
    await waitFor(() => expect(screen.getByText(ru.onboardingChat.q.what)).toBeInTheDocument());
    // Ветка недвижимости: свои варианты ответа.
    expect(screen.getByRole("button", { name: "Помогаю продать" })).toBeInTheDocument();
    // Прошлый ответ можно изменить.
    expect(screen.getByRole("button", { name: /Изменить ответ: Риелтор/ })).toBeInTheDocument();
  });

  it("asks to confirm the detected direction in plain words", () => {
    let s = onbReduce(ONB_START, { type: "answer", step: "who", text: "Риелтор" });
    for (const step of ["what", "whom", "goal", "links"] as const)
      s = onbReduce(s, { type: "skip", step });
    s = onbReduce(s, { type: "answer", step: "combined", text: "Продаю квартиры семьям" });
    s = onbReduce(s, { type: "tone", tone: "ty" });
    s = onbReduce(s, {
      type: "detected",
      direction: { niche: "realty", subtype: "realtor", source: "ai" },
    });
    renderChat(s);
    expect(
      screen.getByText("Похоже, твоё направление - Недвижимость, риелтор. Верно?"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.onboardingChat.chips.yes })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.onboardingChat.chips.no })).toBeInTheDocument();
    expect(directionPhrase(ru, "mlm", "")).toBe(ru.niches.mlm.label);
  });

  it("shows results with placeholders and finishes", async () => {
    let s = onbReduce(ONB_START, { type: "answer", step: "who", text: "Таролог" });
    for (const step of ["what", "whom", "goal", "links", "combined"] as const)
      s = onbReduce(s, { type: "skip", step });
    s = onbReduce(s, { type: "tone", tone: "ty" });
    s = onbReduce(s, {
      type: "detected",
      direction: { niche: "blog", subtype: "tarot", source: "ai" },
    });
    s = onbReduce(s, { type: "confirm" });
    s = onbReduce(s, { type: "refine_ok" });
    s = onbReduce(s, {
      type: "results",
      results: {
        headlines: [
          {
            text: "Почему расклад не сбывается",
            caption:
              "Если расклад не сошёлся - дело не всегда в картах.\n\nНапиши в комментариях, если это про тебя.\n\n#таро #расклад",
          },
        ],
        hooks: [
          {
            text: "Ты спрашиваешь карты не о том",
            caption:
              "Сначала вопрос, потом колода.\n\nСохрани, если будешь гадать.\n\n#таро #карты",
          },
        ],
        scripts: [
          {
            title: "Первый расклад",
            hook: "Ты спрашиваешь не о том",
            speech: "Я делаю расклады {{сколько лет}}.",
            shots: ["Карты на столе"],
            onScreen: "Вопрос к картам",
          },
        ],
        checks: ["Впиши {{сколько лет}}"],
        generatedAt: "2026-11-25T00:00:00Z",
      },
    });
    const done = onbReduce(s, { type: "complete", at: "2026-11-25T00:01:00Z" });
    act.mockResolvedValue({
      ok: true,
      available: true,
      state: done,
      completedAt: done.completedAt,
    });
    const { onDone } = renderChat(s);
    expect(screen.getByTestId("onboarding-results")).toHaveTextContent(
      "Почему расклад не сбывается",
    );
    expect(screen.getByTestId("onboarding-results")).toHaveTextContent(
      "Если расклад не сошёлся - дело не всегда в картах.",
    );
    expect(
      screen.getAllByRole("button", { name: ru.onboardingChat.results.copy }).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("{{сколько лет}}")[0]!.tagName).toBe("MARK");
    expect(document.body.textContent).not.toMatch(/[—–]/);
    fireEvent.click(screen.getByRole("button", { name: /Дальше/ }));
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith(
        expect.objectContaining({ niche: "blog", nicheSubtype: "tarot" }),
      ),
    );
  });
});

describe("OnboardingChat refine step", () => {
  it("shows the verdict with a free-text «Уточнить» and «Всё верно»", async () => {
    let s = onbReduce(ONB_START, { type: "answer", step: "who", text: "Психолог" });
    s = onbReduce(s, { type: "answer", step: "what", text: "Консультации" });
    for (const step of ["whom", "goal", "links"] as const) s = onbReduce(s, { type: "skip", step });
    s = onbReduce(s, { type: "skip", step: "combined" });
    s = onbReduce(s, { type: "tone", tone: "ty" });
    s = onbReduce(s, {
      type: "detected",
      direction: { niche: "blog", subtype: "psychologist", source: "ai" },
    });
    s = onbReduce(s, { type: "confirm" });
    const refined = onbReduce(s, {
      type: "refined",
      text: "Работаю с парами",
      answers: { whom: "Пары" },
      direction: null,
    });
    act.mockResolvedValue({ ok: true, available: true, state: refined, completedAt: null });
    renderChat(s);
    expect(screen.getByText(/Вот как я тебя понял/)).toHaveTextContent(
      "Направление: Личный блог / эксперт, психолог",
    );
    expect(screen.getByRole("button", { name: /Всё верно/ })).toBeInTheDocument();
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "Работаю с парами" } });
    fireEvent.submit(box.closest("form")!);
    expect(act).toHaveBeenCalledWith({
      data: { action: { type: "refine", text: "Работаю с парами" }, lang: "ru" },
    });
    await waitFor(() =>
      expect(screen.getByText(/Вот как я тебя понял/)).toHaveTextContent("Кому: Пары"),
    );
    expect(screen.getByText(ru.onboardingChat.q.refineUpdated)).toBeInTheDocument();
  });
});

describe("copy rules", () => {
  it("uses only short dashes and the word «направление»", () => {
    const text = JSON.stringify(ru.onboardingChat);
    expect(text).not.toMatch(/[—–]/);
    expect(text.toLowerCase()).not.toMatch(/ниш|парти/);
  });
});

describe("OnboardingChat free mode", () => {
  it("asks only for the direction and has no skip chip", () => {
    renderChat(applyOnboardingTier(ONB_START, false));
    // Вступление само просит написать, чем занимаешься: отдельного вопроса и «привет» нет.
    expect(screen.queryByText(ru.onboardingChat.q.focus)).toBeNull();
    expect(screen.queryByText(/Привет/)).toBeNull();
    expect(
      screen.getByText(/Смотри, тебе первым делом нужно пройти экспресс-распаковку/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Риелтор" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ru.onboardingChat.skip })).toBeNull();
    expect(screen.queryByText(ru.onboardingChat.q.what)).toBeNull();
  });
});

describe("OnboardingChat tab", () => {
  it("on results keeps the composer and has no refine or restart buttons", () => {
    let s = applyOnboardingTier({ ...ONB_START }, true);
    s = {
      ...s,
      step: "results",
      direction: { niche: "realty", subtype: "realtor", source: "ai", confirmed: true },
      completedAt: "2026-11-25T00:00:00Z",
      results: {
        headlines: [],
        hooks: [{ text: "Хук", caption: "" }],
        scripts: [],
        checks: [],
        generatedAt: "2026-11-25T00:00:00Z",
      },
    } as unknown as OnbState;
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OnboardingChat variant="tab" initialState={s} onDone={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.queryByRole("button", { name: ru.onboardingChat.profileRefine })).toBeNull();
    expect(screen.queryByRole("button", { name: ru.onboardingChat.profileButton })).toBeNull();
    // Поле ввода на итогах не пропадает: написанное уходит как уточнение.
    expect(
      document.querySelector("[data-testid=onb-composer] textarea")?.getAttribute("placeholder"),
    ).toBe("Напиши тут");
  });
});
