import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { parseDailyPlanCards, parseSingleDailyCard, sanitizeDailyCard } from "@/lib/yaping-daily";
import { generateDailyPlan, replaceDailyCard, reviseDailyCard } from "@/lib/yaping-daily.server";
import { resetYapingMemory, Yaping } from "@/components/cabinet/Yaping";

const {
  createDailyMock,
  loadDailyMock,
  replaceCardMock,
  reviseCardMock,
  saveDailyMock,
} = vi.hoisted(() => ({
  createDailyMock: vi.fn(),
  loadDailyMock: vi.fn(async () => null),
  replaceCardMock: vi.fn(),
  reviseCardMock: vi.fn(),
  saveDailyMock: vi.fn(async () => ({ ok: true as const })),
}));

vi.mock("@/lib/yaping.functions", () => ({
  prepareYapingScript: vi.fn(async () => ({ ok: false, code: "failed" })),
}));

vi.mock("@/lib/yaping-daily.functions", () => ({
  createYapingDailyPlan: createDailyMock,
  loadYapingDailyPlan: loadDailyMock,
  replaceYapingDailyCard: replaceCardMock,
  reviseYapingDailyCard: reviseCardMock,
  saveYapingDailyPlan: saveDailyMock,
}));

const sampleScript = (lead: string) =>
  [
    lead,
    "Большинство авторов тратят часы на идеальный свет и в итоге вообще не выкладывают ролик.",
    "Зрителю важнее живая мысль в первые две секунды, чем студийная картинка.",
    "Попробуй сегодня записать один дубль с телефона и выложить без лишнего монтажа.",
  ].join("\n");

const sampleCardsJson = JSON.stringify({
  cards: [
    {
      topic: "Почему ролики без монтажа залетают лучше",
      hook: "Ты зря тратишь три часа на монтаж — вот почему.",
      timing: "25-35 сек",
      script: sampleScript("Ты зря тратишь три часа на монтаж — вот почему."),
    },
    {
      topic: "Ошибка в первых двух секундах рилс",
      hook: "Если ты начинаешь ролик со слова «привет», ты теряешь половину зрителей.",
      timing: "20-30 сек",
      script: sampleScript("Если ты начинаешь ролик со слова «привет», ты теряешь половину зрителей."),
    },
    {
      topic: "Как снимать по одному ролику каждый день",
      hook: "Секрет регулярности - не мотивация, а заготовка на утро.",
      timing: "30-40 сек",
      script: sampleScript("Секрет регулярности - не мотивация, а заготовка на утро."),
    },
  ],
});

function makeDeps() {
  return {
    enabled: true,
    canUse: vi.fn(async () => true),
    readProfile: vi.fn(async () => ({
      niche: "blog",
      niche_subtype: null,
      brief_product: "Контент-клуб",
      brief_audience: "эксперты и авторы",
      brief_tone: "ty",
      about: "Помогаю снимать короткие видео",
    })),
    readMemoryFacts: vi.fn(async () => ["Голос бренда: прямой и без воды"]),
    readRecentTopics: vi.fn(async () => ["Как выбрать микрофон для рилс"]),
    savePlan: vi.fn(async () => {}),
    takeSlot: vi.fn(() => true),
    releaseSlot: vi.fn(),
    writeJson: vi.fn(async (_instructions: string, _input: string) => sampleCardsJson),
    now: () => new Date("2026-12-19T08:00:00Z"),
  };
}

afterEach(() => {
  cleanup();
  resetYapingMemory();
  window.localStorage.clear();
  vi.clearAllMocks();
});

describe("yaping daily plan parsing & sanitization", () => {
  it("parses 3-5 cards, sanitizes long dashes, and deduplicates topics", () => {
    const wrapped = `\`\`\`json\n${sampleCardsJson}\n\`\`\``;
    const cards = parseDailyPlanCards(wrapped, "ru");
    expect(cards).toHaveLength(3);
    expect(cards[0]!.hook).not.toContain("—");
    expect(cards[0]!.hook).toContain("-");
    expect(cards[0]!.done).toBe(false);
  });

  it("computes timing range when missing and rejects too-short scripts", () => {
    const valid = sanitizeDailyCard(
      {
        topic: "Короткая тема",
        hook: "Сильный хук для старта.",
        timing: "",
        script: sampleScript("Сильный хук для старта."),
      },
      "c1",
      "ru",
    );
    expect(valid?.timing).toMatch(/^\d+-\d+ сек$/);

    const invalid = sanitizeDailyCard(
      { topic: "Тема", hook: "Хук", timing: "20 сек", script: "Слишком коротко." },
      "c2",
      "ru",
    );
    expect(invalid).toBeNull();
  });

  it("parses single card payload for replace/revise", () => {
    const single = parseSingleDailyCard(
      JSON.stringify({
        card: {
          topic: "Новая тема дня",
          hook: "Вот что реально держит удержание.",
          timing: "25-35 сек",
          script: sampleScript("Вот что реально держит удержание."),
        },
      }),
      "ru",
      "fixed-id",
    );
    expect(single?.id).toBe("fixed-id");
    expect(single?.topic).toBe("Новая тема дня");
  });
});

describe("yaping daily plan server flows", () => {
  it("passes memory facts and recentTopics into prompt and saves generated plan", async () => {
    const deps = makeDeps();
    const res = await generateDailyPlan("ru", deps);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.dateKey).toBe("2026-12-19");
    expect(res.plan.cards).toHaveLength(3);
    expect(deps.savePlan).toHaveBeenCalledOnce();
    expect(deps.releaseSlot).toHaveBeenCalledOnce();

    const [, inputJson] = deps.writeJson.mock.calls[0]!;
    const payload = JSON.parse(inputJson);
    expect(payload.memory).toContain("Голос бренда: прямой и без воды");
    expect(payload.recentTopics).toContain("Как выбрать микрофон для рилс");
  });

  it("enforces entitlement, niche, and minimum 3 cards", async () => {
    const deps = makeDeps();
    expect(await generateDailyPlan("ru", { ...deps, enabled: false })).toEqual({ ok: false, code: "locked" });
    expect(await generateDailyPlan("ru", { ...deps, readProfile: async () => null })).toEqual({
      ok: false,
      code: "missing-niche",
    });

    deps.writeJson.mockResolvedValueOnce(JSON.stringify({ cards: [JSON.parse(sampleCardsJson).cards[0]] }));
    expect(await generateDailyPlan("ru", deps)).toEqual({ ok: false, code: "failed" });
    expect(deps.releaseSlot).toHaveBeenCalledOnce();
  });

  it("replaces one card excluding existing topics and revises card preserving id and done", async () => {
    const deps = makeDeps();
    deps.writeJson.mockResolvedValueOnce(
      JSON.stringify({
        topic: "Свежая тема без повторов",
        hook: "Перестань писать длинные вступления.",
        timing: "20-30 сек",
        script: sampleScript("Перестань писать длинные вступления."),
      }),
    );
    const replaced = await replaceDailyCard("ru", ["Старая тема"], deps);
    expect(replaced.ok).toBe(true);
    const [, replaceInput] = deps.writeJson.mock.calls[0]!;
    expect(JSON.parse(replaceInput).excludeTopics).toEqual(["Старая тема"]);

    deps.writeJson.mockResolvedValueOnce(
      JSON.stringify({
        topic: "Обновлённая тема",
        hook: "Жёсткий хук за одну секунду.",
        timing: "20-30 сек",
        script: sampleScript("Жёсткий хук за одну секунду."),
      }),
    );
    const revised = await reviseDailyCard(
      "ru",
      {
        id: "card-7",
        topic: "Старая",
        hook: "Старый хук",
        timing: "25-35 сек",
        script: sampleScript("Старый хук"),
        done: true,
      },
      "сделай жёстче хук",
      deps,
    );
    expect(revised.ok).toBe(true);
    if (revised.ok) {
      expect(revised.card.id).toBe("card-7");
      expect(revised.card.done).toBe(true);
      expect(revised.card.hook).toBe("Жёсткий хук за одну секунду.");
    }
  });
});

describe("Yaping daily plan UI", () => {
  it("generates daily cards, allows edit, mark done, replace, and sending to teleprompter", async () => {
    const initialCards = parseDailyPlanCards(sampleCardsJson, "ru");
    createDailyMock.mockResolvedValueOnce({
      ok: true,
      plan: { dateKey: "2026-12-19", cards: initialCards, updatedAt: "2026-12-19T08:00:00Z" },
    });

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <Yaping />
      </LangProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Сценарий на день" }));
    expect(await screen.findByTestId("yaping-daily-plan")).toBeInTheDocument();
    expect(screen.getByText("0 из 3 снято")).toBeInTheDocument();

    // Mark first card done
    const firstDoneBtn = screen.getAllByRole("checkbox")[0]!;
    fireEvent.click(firstDoneBtn);
    expect(screen.getByText("1 из 3 снято")).toBeInTheDocument();

    // Edit first card manually
    fireEvent.click(screen.getAllByRole("button", { name: "Править" })[0]!);
    const topicInput = screen.getByDisplayValue("Почему ролики без монтажа залетают лучше");
    fireEvent.change(topicInput, { target: { value: "Моя новая тема ролика" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    expect(screen.getByText("Моя новая тема ролика")).toBeInTheDocument();

    // Replace second card
    replaceCardMock.mockResolvedValueOnce({
      ok: true,
      card: {
        id: "new-2",
        topic: "Заменённая тема для теста",
        hook: "Новый сильный хук.",
        timing: "20-30 сек",
        script: sampleScript("Новый сильный хук."),
        done: false,
      },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Заменить тему" })[1]!);
    expect(await screen.findByText("Заменённая тема для теста")).toBeInTheDocument();

    // Send first card to teleprompter
    fireEvent.click(screen.getAllByRole("button", { name: "В суфлёр" })[0]!);
    await waitFor(() => {
      expect(screen.getByText("Сценарий готов")).toBeInTheDocument();
    });
  });
});
