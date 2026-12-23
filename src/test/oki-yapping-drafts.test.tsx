import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { parseGeneratedYappingScenarios, type YappingDraft } from "@/lib/yapping-drafts";

const generateMock = vi.fn();
const saveDraftsMock = vi.fn();
const listDraftsMock = vi.fn();
const markRecordedMock = vi.fn();
const deleteDraftMock = vi.fn();

vi.mock("@/lib/yapping-drafts.functions", () => ({
  generateOkiYappingScenarios: (...args: unknown[]) => generateMock(...args),
  saveYappingDrafts: (...args: unknown[]) => saveDraftsMock(...args),
  listYappingDrafts: (...args: unknown[]) => listDraftsMock(...args),
  markYappingDraftRecorded: (...args: unknown[]) => markRecordedMock(...args),
  deleteYappingDraft: (...args: unknown[]) => deleteDraftMock(...args),
}));

import { OkiYappingFlow } from "@/components/cabinet/OkiYappingFlow";
import { YappingRecorder } from "@/components/cabinet/YappingRecorder";

const SAMPLE_DRAFTS: YappingDraft[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    userId: "u-1",
    title: "Утро: почему я перестал ставить будильник",
    scriptText: "Знаешь, я долго думал, что успех - это встать раньше всех.",
    durationSec: 35,
    aspectRatio: "9:16",
    status: "recorded",
    createdAt: "2026-12-23T06:00:00Z",
    updatedAt: "2026-12-23T06:00:00Z",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    userId: "u-1",
    title: "Вечер: что я понял за этот день",
    scriptText: "Сижу в машине, день закончился. Вот главная мысль на сегодня.",
    durationSec: 30,
    aspectRatio: "16:9",
    status: "draft",
    createdAt: "2026-12-23T06:05:00Z",
    updatedAt: "2026-12-23T06:05:00Z",
  },
];

beforeEach(() => {
  generateMock.mockReset();
  saveDraftsMock.mockReset();
  listDraftsMock.mockReset();
  markRecordedMock.mockReset();
  deleteDraftMock.mockReset();
  listDraftsMock.mockResolvedValue(SAMPLE_DRAFTS);
});

afterEach(() => {
  cleanup();
});

describe("parseGeneratedYappingScenarios", () => {
  it("парсит 3 сценария из JSON, убирает длинное тире и сохраняет формат", () => {
    const raw = `\`\`\`json
{
  "scenarios": [
    { "slotLabel": "Утро", "hook": "Главная ошибка — ждать вдохновения", "scriptText": "Ты ждёшь идеальный момент — а время уходит.", "durationSec": 35 },
    { "slotLabel": "День", "hook": "Почему ролики не досматривают", "scriptText": "Первые две секунды решают всё.", "durationSec": 40 },
    { "slotLabel": "Вечер", "hook": "Итог дня за 30 секунд", "scriptText": "Сегодня понял простую вещь.", "durationSec": 30 }
  ]
}
\`\`\``;
    const parsed = parseGeneratedYappingScenarios(raw, 3, "16:9", "ru");
    expect(parsed).toHaveLength(3);
    expect(parsed[0]?.hook).toBe("Главная ошибка - ждать вдохновения");
    expect(parsed[0]?.scriptText).not.toContain("—");
    expect(parsed[0]?.aspectRatio).toBe("16:9");
    expect(parsed[2]?.slotLabel).toBe("Вечер");
  });
});

describe("OkiYappingFlow - выбор 1/3 сценариев без вывода цены в кредитах и сохранение черновиков", () => {
  it("показывает выбор 1 или 3 сценариев, 9:16 или 16:9, тему и НЕ показывает цену в кредитах", () => {
    render(
      <LangProvider>
        <OkiYappingFlow lang="ru" />
      </LangProvider>,
    );

    const card = screen.getByTestId("oki-yapping-setup-card");
    expect(card).toHaveTextContent("Яппинг - подготовка сценария");
    expect(card).toHaveTextContent("1 сценарий");
    expect(card).toHaveTextContent("3 сценария на день");
    expect(card).toHaveTextContent("Вертикально 9:16");
    expect(card).toHaveTextContent("Горизонтально 16:9");
    expect(card).toHaveTextContent("По твоей нише (авто)");
    expect(card).toHaveTextContent("Своя мысль или тема");
    expect(screen.getByTestId("yapping-generate-btn")).toHaveTextContent("Сгенерировать 3 сценария");

    // Цена в кредитах строго не выводится
    expect(card.textContent).not.toMatch(/кредит|списано/i);

    // Переключение на 1 сценарий меняет текст кнопки без упоминания кредитов
    fireEvent.click(screen.getByTestId("yapping-count-1"));
    expect(screen.getByTestId("yapping-generate-btn")).toHaveTextContent("Сгенерировать сценарий");
    expect(card.textContent).not.toMatch(/кредит|списано/i);

    // Выбор своей темы показывает поле ввода
    fireEvent.click(screen.getByTestId("yapping-topic-custom"));
    expect(screen.getByTestId("yapping-custom-topic-input")).toBeVisible();
  });

  it("генерирует 3 сценария, скрывает списание кредитов, держит кнопки в одну строку и сохраняет в черновики", async () => {
    generateMock.mockResolvedValueOnce({
      ok: true,
      aspectRatio: "16:9",
      scenarios: [
        { id: "s1", slotLabel: "Утро", hook: "Почему будильник мешает", scriptText: "Текст утреннего ролика для суфлёра.", durationSec: 35, aspectRatio: "16:9" },
        { id: "s2", slotLabel: "День", hook: "3 ошибки в рилс", scriptText: "Текст дневного ролика для суфлёра.", durationSec: 40, aspectRatio: "16:9" },
        { id: "s3", slotLabel: "Вечер", hook: "Что я понял за день", scriptText: "Текст вечернего ролика для суфлёра.", durationSec: 30, aspectRatio: "16:9" },
      ],
    });
    saveDraftsMock
      .mockResolvedValueOnce([{ ...SAMPLE_DRAFTS[0], id: "d-1" }])
      .mockResolvedValueOnce([
        { ...SAMPLE_DRAFTS[0], id: "d-2" },
        { ...SAMPLE_DRAFTS[1], id: "d-3" },
      ]);

    render(
      <LangProvider>
        <OkiYappingFlow lang="ru" />
      </LangProvider>,
    );

    fireEvent.click(screen.getByTestId("yapping-aspect-16-9"));
    fireEvent.click(screen.getByTestId("yapping-generate-btn"));

    const results = await screen.findByTestId("oki-yapping-results-card");
    expect(results).toHaveTextContent("Готовы 3 сценария на сегодня · Формат 16:9");
    expect(results).toHaveTextContent("Можно записать сразу или отложить в черновики");
    expect(results.textContent).not.toMatch(/кредит|списано/i);

    const recBtn = screen.getByTestId("yapping-record-now-1");
    const draftBtn = screen.getByTestId("yapping-save-draft-1");
    expect(recBtn.className).toContain("whitespace-nowrap");
    expect(draftBtn.className).toContain("whitespace-nowrap");

    // Сохраняем первый сценарий в черновики
    fireEvent.click(draftBtn);
    await waitFor(() => {
      expect(screen.getByTestId("yapping-save-draft-1")).toHaveTextContent("В черновиках");
    });

    // Сохраняем оставшиеся кнопкой «Сохранить все 3 в черновики»
    fireEvent.click(screen.getByTestId("yapping-save-all-drafts"));
    await waitFor(() => {
      expect(screen.getByTestId("yapping-save-all-drafts")).toHaveTextContent("Все 3 в черновиках");
    });
    expect(saveDraftsMock).toHaveBeenCalledTimes(2);
    expect(saveDraftsMock.mock.calls[1]?.[0]?.data?.items).toHaveLength(2);
  });
});

describe("YappingRecorder - формат 9:16/16:9 и шторка черновиков в телесуфлёре", () => {
  it("показывает Черновики (2), открывает шторку без красной точки и загружает черновик в суфлёр", async () => {
    render(
      <LangProvider>
        <YappingRecorder script="Исходный текст суфлёра." lang="ru" />
      </LangProvider>,
    );

    const draftsBtn = await screen.findByTestId("teleprompter-drafts-btn");
    await waitFor(() => {
      expect(draftsBtn).toHaveTextContent("Черновики (2)");
    });

    fireEvent.click(draftsBtn);
    const sheet = screen.getByTestId("yapping-drafts-sheet");
    const sheetTitle = screen.getByTestId("yapping-drafts-sheet-title");
    expect(sheetTitle).toHaveTextContent("Черновики яппинга");
    // В заголовке шторки НЕТ лишней красной точки
    expect(sheet.querySelector(".bg-red-500")).toBeNull();

    expect(screen.getByTestId("yapping-draft-status-11111111-1111-4111-8111-111111111111")).toHaveTextContent("Записан");
    expect(screen.getByTestId("yapping-draft-status-22222222-2222-4222-8222-222222222222")).toHaveTextContent("Не записан");

    // Выбираем второй черновик (16:9) и открываем в суфлёре
    fireEvent.click(screen.getByTestId("yapping-draft-item-22222222-2222-4222-8222-222222222222"));
    fireEvent.click(screen.getByTestId("yapping-drafts-open-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("yapping-drafts-sheet")).not.toBeInTheDocument();
    });
    expect(screen.getByTestId("speech-reader")).toHaveAttribute("data-aspect-ratio", "16:9");
    expect(screen.getByTestId("teleprompter-frame-hint")).toHaveTextContent("Кадр 16:9");
    expect(screen.getByTestId("speech-text")).toHaveTextContent("Сижу в машине, день закончился.");
  });
});
