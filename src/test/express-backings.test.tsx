import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import { applyOnboardingTier, ONB_START, type OnbState } from "@/lib/onboarding-chat";

afterEach(cleanup);

const base = (): OnbState => ({
  ...applyOnboardingTier(ONB_START, false),
  step: "backings",
  answers: { focus: "Я фитнес-тренер, помогаю девушкам после родов" },
  direction: {
    niche: "blog",
    subtype: "фитнес",
    source: "ai",
    confirmed: true,
    label: "фитнес для девушек после родов",
  },
  results: {
    headlines: [],
    hooks: [
      { text: "Хук 1", caption: "" },
      { text: "Хук 2", caption: "" },
    ],
    scripts: [],
    checks: [],
    generatedAt: "g",
  },
});

function renderChat(
  state: OnbState,
  items: { path: string; name: string }[],
  extra: Record<string, unknown> = {},
) {
  const onUpload = vi.fn();
  const onCreate = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OnboardingChat
        variant="tab"
        initialState={state}
        onDone={vi.fn()}
        onCreateVideo={onCreate}
        backings={{ items, onUpload }}
        {...extra}
      />
    </LangProvider>,
  );
  return { onUpload, onCreate };
}

describe("экспресс: направление, затем подложки, затем хуки", () => {
  it("после ответа - направление и задание загрузить подложки, хуков ещё нет", () => {
    const { onUpload } = renderChat(base(), []);
    expect(
      screen.getByText(/Твоё направление - фитнес для девушек после родов\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/Следующее задание: загрузи от 1 до 3 подложек/)).toBeInTheDocument();
    expect(screen.queryAllByTestId("chat-hook")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: ru.onboardingChat.q.backingsContinue })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: ru.onboardingChat.q.backingsUpload }));
    expect(onUpload).toHaveBeenCalled();
  });

  it("есть подложка - счётчик, «Загрузить ещё» и «Показать хуки»", () => {
    renderChat(base(), [{ path: "u/a.mp4", name: "a.mp4" }]);
    expect(screen.getByTestId("onb-backings-count").textContent).toBe(
      ru.onboardingChat.q.backingsCount(1),
    );
    expect(
      screen.getByRole("button", { name: ru.onboardingChat.q.backingsMore }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: ru.onboardingChat.q.backingsContinue }),
    ).toBeInTheDocument();
    expect(screen.queryAllByTestId("chat-hook")).toHaveLength(0);
  });

  it("после подложек - хуки, привязанные к своим подложкам; «Создать видео» собирает на этой подложке", () => {
    const s: OnbState = {
      ...base(),
      step: "results",
      backingsAt: "2026-11-29T00:00:00Z",
      completedAt: "2026-11-29T00:00:01Z",
    };
    const { onCreate } = renderChat(s, [
      { path: "u/a.mp4", name: "a.mp4" },
      { path: "u/b.mp4", name: "b.mp4" },
    ]);
    expect(screen.getByText(ru.onboardingChat.q.resultsBackings)).toBeInTheDocument();
    const labels = screen.getAllByTestId("chat-hook-backing").map((e) => e.textContent);
    expect(labels).toEqual(["Подложка 1 · a.mp4", "Подложка 2 · b.mp4"]);
    fireEvent.click(screen.getAllByRole("button", { name: ru.chatFlow.createVideo })[1]!);
    expect(onCreate).toHaveBeenCalledWith({ text: "Хук 2", caption: "" }, "u/b.mp4");
  });
});
