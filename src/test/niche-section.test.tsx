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
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m) } }));

import { NicheSection } from "@/components/cabinet/NicheSection";
import { LangProvider } from "@/lib/i18n";
import { EMPTY_DIRECTION_CARD, type DirectionCard } from "@/lib/direction-card";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const CARD: DirectionCard = { ...EMPTY_DIRECTION_CARD, identityAvailable: true };

function renderPage(props: Partial<React.ComponentProps<typeof NicheSection>> = {}) {
  const onUnpack = vi.fn();
  const onSaved = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <NicheSection unpackPending onUnpack={onUnpack} onSaved={onSaved} {...props} />
    </LangProvider>,
  );
  return { onUnpack, onSaved };
}

describe("страница «Ниша»", () => {
  it("opens as a page (no dialog) with the free-form fields and no preset list", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: CARD });
    renderPage();
    expect(await screen.findByLabelText("Имя")).toBeTruthy();
    const page = screen.getByTestId("niche-section");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ниша");
    expect(screen.queryByRole("dialog")).toBeNull();
    for (const label of [
      "Имя",
      "Фамилия",
      "Сайт",
      "Социальные сети",
      "Что продаёшь",
      "Целевая аудитория",
      "Пара слов о себе",
      "Заметки от профиля",
    ])
      expect(page.textContent).toContain(label);
    expect(page.textContent).not.toMatch(/Недвижимость|МЛМ|Личный блог|Риелтор|—/);
    expect(page.textContent).not.toMatch(/zernio|openai|gpt/i);
  });

  it("shows «Распаковать» at the very top only while unpacking is not completed", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: CARD });
    const { onUnpack } = renderPage({ unpackPending: true });
    const btn = await screen.findByTestId("niche-unpack-button");
    expect(btn.textContent).toContain("Распаковать");
    // Кнопка - первое в странице, выше заголовка.
    const page = screen.getByTestId("niche-section");
    expect(page.firstElementChild).toBe(screen.getByTestId("niche-unpack"));
    fireEvent.click(btn);
    expect(onUnpack).toHaveBeenCalledTimes(1);
    cleanup();
    renderPage({ unpackPending: false });
    await screen.findByLabelText("Имя");
    expect(screen.queryByTestId("niche-unpack-button")).toBeNull();
  });

  it("saves the free-form profile with several pasted social links", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: CARD });
    const saved = { ...CARD, niche: "blog" as const, product: "Маникюр" };
    saveDirectionCard.mockResolvedValue({ ok: true, card: saved });
    const { onSaved } = renderPage({ unpackPending: false });
    fireEvent.change(await screen.findByLabelText("Что продаёшь"), { target: { value: "Маникюр" } });
    fireEvent.change(screen.getByLabelText(/^Социальные сети/), { target: { value: "instagram.com/a, t.me/b" } });
    fireEvent.click(screen.getByTestId("niche-save"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    const payload = saveDirectionCard.mock.calls[0]![0].data;
    expect(payload.product).toBe("Маникюр");
    expect(payload.socials).toEqual(["instagram.com/a", "t.me/b"]);
    expect(payload.niche).toBeNull();
  });

  it("does not save an empty profile for a new user", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: CARD });
    renderPage({ unpackPending: false });
    await screen.findByLabelText("Имя");
    fireEvent.click(screen.getByTestId("niche-save"));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(saveDirectionCard).not.toHaveBeenCalled();
  });

  it("maps an old preset direction into «Что продаёшь» and keeps it on save", async () => {
    getDirectionCard.mockResolvedValue({ ok: true, card: { ...CARD, niche: "realty", nicheSubtype: "realtor" } });
    saveDirectionCard.mockResolvedValue({ ok: true, card: { ...CARD, niche: "realty", nicheSubtype: "realtor" } });
    renderPage({ unpackPending: false });
    expect(await screen.findByDisplayValue("Недвижимость (риелтор)")).toBeTruthy();
    fireEvent.click(screen.getByTestId("niche-save"));
    await waitFor(() => expect(saveDirectionCard).toHaveBeenCalled());
    const payload = saveDirectionCard.mock.calls[0]![0].data;
    expect(payload.niche).toBe("realty");
    expect(payload.nicheSubtype).toBe("realtor");
    expect(payload.product).toBe("Недвижимость (риелтор)");
  });

  it("is mobile first: big tap targets, 16px fields, no horizontal overflow", () => {
    const form = readFileSync("src/components/cabinet/NicheForm.tsx", "utf8");
    const page = readFileSync("src/components/cabinet/NicheSection.tsx", "utf8");
    expect(form).toContain("h-12");
    expect(form).toContain("text-base");
    expect(form).toContain("min-w-0");
    expect(page).toContain("min-h-14");
    expect(page).toContain("min-w-0");
  });
});

describe("«Ниша» в кабинете", () => {
  const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
  it("the menu item opens the page, not the popup", () => {
    expect(cabinet).toMatch(/id: "niche",\s+label: t\.nav\.direction,/);
    expect(cabinet).toMatch(/onSelect: \(\) => \{\s+go\("niche"\);/);
    expect(cabinet).toContain("<NicheSection");
  });
  it("the button depends on the unpacking state", () => {
    expect(cabinet).toContain("unpackPending={Boolean(unpackGate?.available && !unpackGate.done)}");
    expect(cabinet).toContain("onUnpack={openUnpack}");
  });
  it("menu and drawer say «Ниша», in both languages", async () => {
    const { cabinetDict } = await import("@/lib/cabinet-i18n");
    expect(cabinetDict("ru").nav.direction).toBe("Ниша");
    expect(cabinetDict("en").nav.direction).toBe("Niche");
  });
});
