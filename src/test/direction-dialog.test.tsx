import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
const getDirectionCard = vi.fn();
const saveDirectionCard = vi.fn();
vi.mock("@/lib/direction-card.functions", () => ({
  getDirectionCard: (...a: unknown[]) => getDirectionCard(...a),
  saveDirectionCard: (...a: unknown[]) => saveDirectionCard(...a),
}));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) } }));

import { DirectionDialog } from "@/components/cabinet/DirectionDialog";
import { LangProvider } from "@/lib/i18n";
import {
  EMPTY_DIRECTION_CARD,
  cardFromProfileRow,
  linesToList,
  unpackEditError,
  type DirectionCard,
} from "@/lib/direction-card";
import type { UnpackProfile } from "@/lib/unpack";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const UNPACK: UnpackProfile = {
  summary: "Риелтор в Москве, новостройки",
  direction: "Недвижимость",
  positioning: "Подбор квартир без переплат",
  idealClient: "Семья с ребёнком",
  pains: ["Боятся переплатить"],
  desires: ["Своя квартира"],
  objections: ["Дорого"],
  triggers: ["Ставка растёт"],
  language: ["где найти нормальную квартиру"],
  competitors: [{ name: "Агентство X", gap: "не ведут после сделки" }],
  differentiators: ["Веду до ключей"],
  voice: { tone: "спокойный", words: ["честно"], avoid: ["супер"] },
  hookAngles: ["3 ошибки покупателя"],
  assumptions: ["Клиенты из Москвы"],
  generatedAt: "2026-11-30T10:00:00.000Z",
};

const CARD: DirectionCard = {
  ...EMPTY_DIRECTION_CARD,
  firstName: "Иван",
  lastName: "Петров",
  site: "https://ivan.ru/",
  socials: ["instagram.com/ivan"],
  niche: "realty",
  nicheSubtype: "realtor",
  product: "Квартиры в новостройках",
  audience: "Семьи",
  about: "Продаю квартиры",
  notes: ["Много сторис"],
  unpack: UNPACK,
  identityAvailable: true,
};

function renderDialog(onSaved = vi.fn(), onOpenChange = vi.fn()) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <DirectionDialog open onOpenChange={onOpenChange} onSaved={onSaved} />
    </LangProvider>,
  );
  return { onSaved, onOpenChange };
}

describe("DirectionDialog", () => {
  it("shows every field of the direction and the unpacking with Russian labels", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: CARD });
    renderDialog();
    expect(await screen.findByDisplayValue("Иван")).toBeTruthy();
    const dialog = screen.getByTestId("direction-dialog");
    for (const label of [
      "Имя",
      "Фамилия",
      "Сайт",
      "Социальные сети",
      "Что продаёшь",
      "Целевая аудитория",
      "Пара слов о себе",
      "Как обращаться к зрителям",
      "Заметки от профиля",
      "Как я тебя понял",
      "Позиционирование",
      "Идеальный клиент",
      "Боли аудитории",
      "Желания аудитории",
      "Сомнения перед покупкой",
      "Поводы купить сейчас",
      "Живые фразы аудитории",
      "Конкуренты",
      "Твои отличия",
      "Тон голоса",
      "Заготовки хуков",
    ]) {
      expect(dialog.textContent).toContain(label);
    }
    expect(screen.getByDisplayValue("Петров")).toBeTruthy();
    expect(screen.getByDisplayValue("Агентство X - не ведут после сделки")).toBeTruthy();
    // Готового списка направлений в окне больше нет.
    for (const name of ["Недвижимость", "МЛМ / сетевой бизнес", "Личный блог / эксперт"])
      expect(screen.queryByRole("button", { name })).toBeNull();
    expect(dialog.textContent).not.toMatch(/zernio|openai/i);
    expect(dialog.textContent).not.toContain("—");
  });

  it("saves edited fields, shows a success toast and returns the fresh card", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: CARD });
    const saved = { ...CARD, audience: "Молодые семьи" };
    saveDirectionCard.mockResolvedValue({ ok: true, card: saved });
    const { onSaved, onOpenChange } = renderDialog();
    fireEvent.change(await screen.findByDisplayValue("Семьи"), { target: { value: "Молодые семьи" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    const payload = saveDirectionCard.mock.calls[0]![0].data;
    expect(payload.audience).toBe("Молодые семьи");
    expect(payload.firstName).toBe("Иван");
    expect(payload.socials).toEqual(["instagram.com/ivan"]);
    expect(payload.unpack.competitors).toEqual([{ name: "Агентство X", gap: "не ведут после сделки" }]);
    expect(toastSuccess).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows an error toast and keeps the window open when saving fails", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: CARD });
    saveDirectionCard.mockResolvedValue({ ok: false, error: "Проверь ссылку на сайт - например, mysite.ru" });
    const { onSaved, onOpenChange } = renderDialog();
    await screen.findByDisplayValue("Иван");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Проверь ссылку на сайт - например, mysite.ru"));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("without the unpacking explains where those fields come from", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: { ...CARD, unpack: null } });
    renderDialog();
    expect(await screen.findByTestId("direction-unpack-none")).toBeTruthy();
  });

  it("fits a phone: bottom sheet, scroll inside, no horizontal overflow", () => {
    const src = readFileSync("src/components/cabinet/DirectionDialog.tsx", "utf8");
    expect(src).toContain("max-sm:bottom-0");
    expect(src).toContain("max-sm:top-auto");
    expect(src).toContain("overflow-y-auto");
    expect(src).toContain("overflow-x-hidden");
    expect(src).toContain("max-h-[min(92dvh");
  });
});

describe("direction-card helpers", () => {
  it("reads a profile row with odd values safely", () => {
    const c = cardFromProfileRow(
      { niche: "realty", niche_subtype: "realtor", first_name: "Анна", social_links: ["@anna", 5], brief_tone: "vy" },
      null,
      true,
    );
    expect(c.firstName).toBe("Анна");
    expect(c.socials).toEqual(["@anna"]);
    expect(c.tone).toBe("vy");
    expect(c.nicheSubtype).toBe("realtor");
  });

  it("splits lines into a clean list without repeats", () => {
    expect(linesToList("a\n\n b \nA\nc", 2, 10)).toEqual(["a", "b"]);
  });

  it("requires the core unpacking fields", () => {
    expect(unpackEditError(UNPACK)).toBe("");
    expect(unpackEditError({ ...UNPACK, pains: [] })).toMatch(/боль/);
    expect(unpackEditError(null)).toBe("");
  });

  it("the Workshop line opens the direction window instead of the chat", () => {
    const src = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(src).not.toContain('onOpenNiche={() => go("chat")}');
    expect(src).toContain("<DirectionDialog");
  });
});

describe("Profile direction card", () => {
  it("opens the same DirectionDialog instead of the old inline editor", async () => {
    const { NicheCard } = await import("@/components/cabinet/NicheCard");
    getDirectionCard.mockResolvedValue({ ok: true, card: CARD });
    const onChange = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <NicheCard brief={{ ...(await import("@/lib/cabinet-content")).EMPTY_BRIEF, niche: "realty" }} onChange={onChange} />
      </LangProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Изменить направление/ }));
    expect(await screen.findByTestId("direction-dialog")).toBeTruthy();
    saveDirectionCard.mockResolvedValue({ ok: true, card: { ...CARD, product: "Новое" } });
    await screen.findByDisplayValue("Иван");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ product: "Новое", niche: "realty" })));
  });
});
