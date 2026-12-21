import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isExpressUnpackReply,
  mergeExpressUnpackIntoLayers,
  parseExpressUnpackReply,
} from "@/lib/oki-unpack-kb";

const saveExpressUnpackToKnowledgeBase = vi.fn();

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/author-unpack.functions", () => ({
  saveExpressUnpackToKnowledgeBase: (...args: unknown[]) => saveExpressUnpackToKnowledgeBase(...args),
}));

import { OkiUnpackSaveCard } from "@/components/cabinet/OkiUnpackSaveCard";

const SAMPLE_REPLY = `База знаний о тебе

• Чем занимаешься: предлагаешь услуги и экспертность. Конкретную сферу пока не указал.
• Аудитория: люди 25-44 лет. Более узкий круг клиентов пока не определён.
• Сильная сторона: объясняешь сложное простыми словами.
• Голос: спокойный и уверенный, без давления и сложных терминов.
• Боли аудитории: пока гипотезы - трудно разобраться в теме, непонятно, с чего начать, сложно выбрать среди противоречивых советов.
• Истории: реальные случаи из твоего опыта пока не указаны. Выдумывать их не буду.

Первые 3 идеи Reels

1. «Сложные слова ещё не делают объяснение полезным»
Возьми один термин из своей работы.`;

const SCENARIO_BRIEF = `Сценарий: Экспресс-распаковка
- Чем ты занимаешься и что продаёшь? Услуги / экспертность
- Кто твой идеальный клиент? Широкая аудитория 25-44
- В чём твоя главная фишка или сильный опыт? Простые объяснения сложного
- Как ты обычно говоришь в кадре? Спокойно и уверенно`;

describe("oki-unpack-kb: парсинг и слияние «Экспресс-распаковки»", () => {
  it("разбирает все 6 пунктов «Базы знаний о тебе» и не цепляет «Первые 3 идеи Reels»", () => {
    const { fields, matchedCount } = parseExpressUnpackReply(SAMPLE_REPLY);
    expect(matchedCount).toBe(6);
    expect(fields.occupation).toBe("предлагаешь услуги и экспертность. Конкретную сферу пока не указал.");
    expect(fields.audience).toBe("люди 25-44 лет. Более узкий круг клиентов пока не определён.");
    expect(fields.strength).toBe("объясняешь сложное простыми словами.");
    expect(fields.voice).toBe("спокойный и уверенный, без давления и сложных терминов.");
    expect(fields.pains).toContain("трудно разобраться в теме");
    expect(fields.stories).toContain("реальные случаи из твоего опыта пока не указаны");
    expect(fields.extra).toBe("");
    // Идеи Reels не попали ни в одно поле
    expect(Object.values(fields).join(" ")).not.toContain("Сложные слова");
  });

  it("понимает markdown-заголовки и аккуратно фоллбэчит в extra при нестандартном формате", () => {
    const md = `### База знаний о тебе
- **Ниша:** автоподбор в Москве
- **Целевая аудитория:** водители 30-45 лет
- **Стиль:** прямой, без воды`;
    const parsed = parseExpressUnpackReply(md);
    expect(parsed.matchedCount).toBe(3);
    expect(parsed.fields.occupation).toBe("автоподбор в Москве");
    expect(parsed.fields.audience).toBe("водители 30-45 лет");
    expect(parsed.fields.voice).toBe("прямой, без воды");

    const custom = `База знаний о тебе

Короткое резюме профиля без стандартных пунктов — просто описание автора.

Первые 3 идеи Reels
1. Идея`;
    const fallback = parseExpressUnpackReply(custom);
    expect(fallback.matchedCount).toBe(0);
    expect(fallback.fields.extra).toBe("Короткое резюме профиля без стандартных пунктов - просто описание автора.");
  });

  it("определяет ответ экспресс-распаковки по брифу сценария и по структуре ответа", () => {
    expect(isExpressUnpackReply(SCENARIO_BRIEF, SAMPLE_REPLY)).toBe(true);
    expect(isExpressUnpackReply("сделай распаковку", SAMPLE_REPLY)).toBe(true);
    expect(isExpressUnpackReply("Привет, как дела?", "Привет! Чем помочь сегодня?")).toBe(false);
    expect(
      isExpressUnpackReply(
        "Сценарий: Разговорный ролик (яппинг)\n- Тема ролика? Маркетинг",
        "Вот твой текст для телесуфлёра...",
      ),
    ).toBe(false);
  });

  it("сливает поля в три слоя без дублей, сохраняет ручные заметки и заменяет длинное тире", () => {
    const first = mergeExpressUnpackIntoLayers(
      {
        facts: "Моя ручная заметка про бренд",
        voice: "Не использую канцеляризмы",
        stories: "",
      },
      {
        occupation: "консультации по финансам — для ИП",
        audience: "предприниматели 25-44",
        strength: "простые объяснения",
        voice: "спокойный и уверенный",
        pains: "страх кассовых разрывов",
        stories: "Кейс клиента: закрыли долги за 4 месяца",
        extra: "",
      },
    );

    expect(first.facts).toContain("Моя ручная заметка про бренд");
    expect(first.facts).toContain("Чем занимаешься: консультации по финансам - для ИП");
    expect(first.facts).not.toContain("—");
    expect(first.voice).toContain("Не использую канцеляризмы");
    expect(first.voice).toContain("Голос: спокойный и уверенный");
    expect(first.stories).toBe("Истории: Кейс клиента: закрыли долги за 4 месяца");

    // Повторное сохранение обновляет строки на месте без дублей
    const second = mergeExpressUnpackIntoLayers(first, {
      occupation: "наставничество по Reels",
      audience: "предприниматели 25-44",
      strength: "простые объяснения",
      voice: "живой и с юмором",
      pains: "нет просмотров",
      stories: "Кейс: ролик на 400к просмотров",
      extra: "",
    });

    expect(second.facts).toContain("Моя ручная заметка про бренд");
    expect(second.facts).toContain("Чем занимаешься: наставничество по Reels");
    expect(second.facts).not.toContain("консультации по финансам");
    expect(second.facts.match(/Аудитория:/g)?.length).toBe(1);
    expect(second.voice).toContain("Голос: живой и с юмором");
    expect(second.voice).not.toContain("спокойный и уверенный");
    expect(second.stories).toBe("Истории: Кейс: ролик на 400к просмотров");
  });
});

describe("OkiUnpackSaveCard: редактирование и сохранение в базу знаний", () => {
  beforeEach(() => {
    saveExpressUnpackToKnowledgeBase.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("открывает редактор, сохраняет отредактированные поля и показывает статус «Сохранено»", async () => {
    saveExpressUnpackToKnowledgeBase.mockResolvedValue({
      ok: true,
      savedAt: "2026-12-21T09:10:00Z",
      layers: { facts: "ok", voice: "ok", stories: "ok" },
    });
    const onOpenKb = vi.fn();

    render(<OkiUnpackSaveCard replyText={SAMPLE_REPLY} lang="ru" onOpenKnowledgeBase={onOpenKb} />);

    expect(screen.getByTestId("oki-unpack-save-card")).toBeTruthy();
    expect(screen.queryByTestId("oki-unpack-editor")).toBeNull();

    // Открываем редактор
    fireEvent.click(screen.getByTestId("oki-unpack-edit-btn"));
    expect(screen.getByTestId("oki-unpack-editor")).toBeTruthy();

    const occInput = screen.getByTestId("oki-unpack-field-occupation") as HTMLTextAreaElement;
    const storiesInput = screen.getByTestId("oki-unpack-field-stories") as HTMLTextAreaElement;
    expect(occInput.value).toContain("предлагаешь услуги и экспертность");

    fireEvent.change(occInput, { target: { value: "Делаю контент-заводы и короткие ролики для бизнеса" } });
    fireEvent.change(storiesInput, { target: { value: "Мемный рилс в машине набрал 404 тысячи просмотров" } });

    fireEvent.click(screen.getByTestId("oki-unpack-save-btn"));

    await waitFor(() => expect(saveExpressUnpackToKnowledgeBase).toHaveBeenCalledTimes(1));
    expect(saveExpressUnpackToKnowledgeBase).toHaveBeenCalledWith({
      data: expect.objectContaining({
        occupation: "Делаю контент-заводы и короткие ролики для бизнеса",
        stories: "Мемный рилс в машине набрал 404 тысячи просмотров",
        lang: "ru",
      }),
    });

    await waitFor(() => expect(screen.getByTestId("oki-unpack-saved-state")).toBeTruthy());
    expect(screen.getByText("Сохранено в базу знаний")).toBeTruthy();

    // Кнопка перехода в «Базу знаний»
    fireEvent.click(screen.getByTestId("oki-unpack-open-kb"));
    expect(onOpenKb).toHaveBeenCalledTimes(1);

    // Можно открыть редактирование повторно с уже внесёнными правками
    fireEvent.click(screen.getByTestId("oki-unpack-edit-again"));
    expect((screen.getByTestId("oki-unpack-field-occupation") as HTMLTextAreaElement).value).toBe(
      "Делаю контент-заводы и короткие ролики для бизнеса",
    );
  });

  it("показывает ошибку при сбое сохранения и не теряет правки", async () => {
    saveExpressUnpackToKnowledgeBase.mockResolvedValue({ ok: false, error: "Сервер временно недоступен" });

    render(<OkiUnpackSaveCard replyText={SAMPLE_REPLY} lang="ru" />);
    fireEvent.click(screen.getByTestId("oki-unpack-quick-save-btn"));

    await waitFor(() => expect(screen.getByTestId("oki-unpack-error")).toBeTruthy());
    expect(screen.getByTestId("oki-unpack-error").textContent).toContain("Сервер временно недоступен");
    expect(screen.queryByTestId("oki-unpack-saved-state")).toBeNull();
  });
});
