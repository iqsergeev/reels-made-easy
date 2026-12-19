import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
const api = vi.hoisted(() => ({
  listWorkshopDrafts: vi.fn(),
  addWorkshopDrafts: vi.fn(),
  buildWorkshopDrafts: vi.fn(),
  deleteWorkshopDraft: vi.fn(),
  updateWorkshopDraft: vi.fn(),
  fillWorkshopDrafts: vi.fn(),
  generateHookPreview: vi.fn(),
  prepareMemory: vi.fn(),
  getWorkshopScenario: vi.fn(async () => ({
    available: false,
    enabled: false,
    unpacked: false,
    samplesOk: true,
  })),
  setWorkshopScenario: vi.fn(async () => ({ ok: true })),
  makeScenarioDrafts: vi.fn(),
  regenerateScenarioDraft: vi.fn(),
}));
vi.mock("@/lib/production-video-memory.functions", () => ({ prepareVideoMemory: api.prepareMemory }));
vi.mock("@/lib/scenario-samples.functions", () => ({
  getWorkshopScenario: api.getWorkshopScenario,
  setWorkshopScenario: api.setWorkshopScenario,
  makeScenarioDrafts: api.makeScenarioDrafts,
  regenerateScenarioDraft: api.regenerateScenarioDraft,
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  listWorkshopDrafts: api.listWorkshopDrafts,
  addWorkshopDrafts: api.addWorkshopDrafts,
  buildWorkshopDrafts: api.buildWorkshopDrafts,
  deleteWorkshopDraft: api.deleteWorkshopDraft,
  updateWorkshopDraft: api.updateWorkshopDraft,
  fillWorkshopDrafts: api.fillWorkshopDrafts,
}));
vi.mock("@/lib/hook-preview.functions", () => ({
  generateHookPreview: api.generateHookPreview,
  saveCodeWord: vi.fn(),
}));
vi.mock("@/lib/use-backing-poster", () => ({
  useBackingPosterSaver: () => undefined,
  sendBackingPoster: vi.fn(),
}));

import { WorkshopDrafts } from "@/components/cabinet/WorkshopDrafts";
import { LangProvider } from "@/lib/i18n";
import { EMPTY_BRIEF } from "@/lib/cabinet-content";
import type { WorkshopDraft } from "@/lib/workshop-drafts";

afterEach(() => {
  cleanup();
  window.localStorage.removeItem("xreels:scenario-unbound");
  vi.clearAllMocks();
  api.getWorkshopScenario.mockImplementation(async () => ({
    available: false, enabled: false, unpacked: false, samplesOk: true,
  }));
});

const d = (p: Partial<WorkshopDraft> = {}): WorkshopDraft => ({
  id: "11111111-1111-4111-8111-111111111111",
  path: "u/a.mp4",
  name: "a.mp4",
  size: 10,
  contentType: "video/mp4",
  hookText: "Три ошибки в рилсах",
  caption: "",
  codeWord: "ГАЙД",
  reward: "чек-лист",
  status: "draft",
  batchId: null,
  failed: false,
  builtAt: null,
  createdAt: "2026-11-30T00:00:00.000Z",
  autofillPending: false,
  ...p,
});

const backing = {
  path: "u/a.mp4",
  name: "a.mp4",
  size: 10,
  contentType: "video/mp4",
  url: "https://x/a.mp4",
  posterUrl: "https://x/a.jpg",
};

function wrap(
  onQueued = vi.fn(),
  onOpenLibrary = vi.fn(),
  autoBuild?: { enabled: boolean; locked: boolean; onOpen: () => void },
  selected: (typeof backing)[] = [],
  onMade = vi.fn(),
  extra: Partial<React.ComponentProps<typeof WorkshopDrafts>> = {},
) {
  void onOpenLibrary;
  void autoBuild;
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <WorkshopDrafts
        backings={[backing]}
        brief={{ ...EMPTY_BRIEF, codeWord: "ГАЙД", codeWordMode: "single" }}
        activeBatches={0}
        onQueued={onQueued}
        selected={selected}
        onMade={onMade}
        backingsSlot={<div data-testid="slot">подложки</div>}
        {...extra}
      />
    </LangProvider>,
  );
}

/** «Черновики» (1.297) - кнопка в шаге 1, список открывается в панели. */
async function openDrafts() {
  const button = await screen.findByTestId("workshop-drafts-open");
  if (!screen.queryByTestId("workshop-drafts-sheet")) fireEvent.click(button);
  await screen.findByTestId("workshop-drafts-sheet");
}

describe("WorkshopDrafts", () => {
  it("reads just the selected draft's spoken blocks, without a build or regeneration", async () => {
    api.listWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [
        d({
          style: "scenario",
          hookText: "Первый кадр.\n\nВторой кадр.\n\nПоследняя мысль.",
          caption: "Описание, не зачитывать.",
        }),
      ],
    });
    wrap();
    await openDrafts();
    fireEvent.click(await screen.findByTestId("open-teleprompter"));
    expect(await screen.findByTestId("speech-current")).toHaveTextContent("Первый кадр.");
    fireEvent.click(screen.getByRole("button", { name: "Дальше" }));
    expect(screen.getByTestId("speech-current")).toHaveTextContent("Второй кадр.");
    expect(screen.getByTestId("speech-reader")).not.toHaveTextContent("Описание");
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(screen.getByTestId("workshop-drafts-sheet")).toBeInTheDocument();
    expect(api.makeScenarioDrafts).not.toHaveBeenCalled();
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();
    expect(api.regenerateScenarioDraft).not.toHaveBeenCalled();
  });


  it("заголовок из Памяти идёт в ручной редактор подложки и только после явного «Собрать» в сборку", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.prepareMemory.mockResolvedValue({ ok: true, text: "Кофе: с чего начать?", headlines: ["Кофе: с чего начать?"] });
    api.addWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d({ hookText: "Мой заголовок" })] });
    api.fillWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.buildWorkshopDrafts.mockResolvedValue({ ok: true, built: 1, drafts: [] });
    wrap(vi.fn(), vi.fn(), undefined, [backing], vi.fn(), { authorAccounts: [
      { id: "coffee", platform: "instagram", username: "coffee" },
      { id: "other", platform: "instagram", username: "other" },
    ] });
    const picker = screen.getByTestId("production-author-account");
    fireEvent.change(picker, { target: { value: "coffee" } });
    fireEvent.click(screen.getByText("Черновик из базы знаний о тебе"));
    fireEvent.click(screen.getByTestId("production-video-memory-prepare"));
    const draft = await screen.findByTestId("workshop-memory-headline") as HTMLTextAreaElement;
    expect(draft.value).toBe("Кофе: с чего начать?");
    expect(api.prepareMemory.mock.calls[0]?.[0]).toMatchObject({ data: { source: { kind: "instagram", accountId: "coffee" }, format: "hook", count: 1 } });
    expect(api.generateHookPreview).not.toHaveBeenCalled();
    expect(api.addWorkshopDrafts).not.toHaveBeenCalled();
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();
    fireEvent.change(picker, { target: { value: "other" } });
    expect(screen.queryByTestId("workshop-memory-headline")).toBeNull();
    fireEvent.change(picker, { target: { value: "coffee" } });
    expect(screen.queryByTestId("workshop-memory-headline")).toBeNull();
    fireEvent.click(screen.getByTestId("production-video-memory-prepare"));
    fireEvent.change(await screen.findByTestId("workshop-memory-headline"), { target: { value: "Мой заголовок" } });
    expect(screen.getByTestId("workshop-live-preview-hook").textContent).toBe("Мой заголовок");
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.addWorkshopDrafts).toHaveBeenCalled());
    expect(api.addWorkshopDrafts.mock.calls[0]?.[0]?.data.items[0].hookText).toBe("Мой заголовок");
    expect(api.generateHookPreview).not.toHaveBeenCalled();
  });
  it("uses the chosen Instagram and explicit brief in real Workshop, without reusing the other account's hooks", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockResolvedValue({ hooks: ["Кофе дома", "Утренний кофе", "Простой рецепт"], source: "ai" });
    wrap(vi.fn(), vi.fn(), undefined, [backing], vi.fn(), {
      authorAccounts: [
        { id: "coffee", platform: "instagram", username: "coffee" },
        { id: "garden", platform: "instagram", username: "garden" },
        { id: "wrong", platform: "tiktok", username: "wrong" },
      ],
      brief: { ...EMPTY_BRIEF, notes: ["Наблюдения из старого скриншота"] },
    });
    const picker = screen.getByTestId("production-author-account");
    expect(picker).not.toHaveTextContent("wrong");
    fireEvent.change(picker, { target: { value: "coffee" } });
    fireEvent.change(screen.getByLabelText("Тема или продукт"), { target: { value: "Домашний кофе" } });
    fireEvent.change(screen.getByLabelText("Для кого"), { target: { value: "Начинающие" } });
    expect(api.generateHookPreview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.generateHookPreview).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accountId: "coffee", product: "Домашний кофе", audience: "Начинающие", notes: [] }) }),
    ));
    await waitFor(() => expect(picker).not.toBeDisabled());
    fireEvent.change(picker, { target: { value: "garden" } });
    expect(api.generateHookPreview).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Тема или продукт")).toHaveValue("");
    expect(screen.queryByText("Кофе дома")).toBeNull();
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.generateHookPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ accountId: "garden", product: "" }) }),
    ));
    expect(api.addWorkshopDrafts).not.toHaveBeenCalled();
  });

  it("builds a selected-account simple Reel without using the global caption sweep", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockResolvedValue({ hooks: ["Кофе дома", "Утренний кофе", "Простой рецепт"], source: "ai" });
    const row = d({
      hookText: "Кофе дома",
      caption: "Попробуй свежий помол.",
      codeWord: "",
      reward: "",
      autofillPending: false,
    });
    api.addWorkshopDrafts.mockResolvedValue({
      ok: true,
      createdIds: [row.id],
      drafts: [
        row,
        d({
          id: "22222222-2222-4222-8222-222222222222",
          hookText: "Другой черновик с тем же видео",
        }),
      ],
    });
    api.buildWorkshopDrafts.mockResolvedValue({ ok: true, built: 1, drafts: [] });
    wrap(vi.fn(), vi.fn(), undefined, [backing], vi.fn(), {
      authorAccounts: [{ id: "coffee", platform: "instagram", username: "coffee" }],
    });
    fireEvent.change(screen.getByTestId("production-author-account"), { target: { value: "coffee" } });
    expect(screen.getByTestId("workshop-caption-optional")).toHaveTextContent("Описание необязательно");
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.generateHookPreview).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("workshop-make")).not.toBeDisabled());
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.addWorkshopDrafts).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ skipAutofill: true, items: [expect.objectContaining({ caption: "", hookText: "Кофе дома" })] }),
    })));
    expect(api.fillWorkshopDrafts).not.toHaveBeenCalled();
    const request = api.addWorkshopDrafts.mock.calls[0]![0].data;
    expect(request.buildRequested).toBeFalsy();
    expect(request.captionBrief.accountId).toBe("coffee");
    const render = await screen.findByTestId("workshop-build");
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Кодовое слово"));
    expect(render).toBeDisabled();
    fireEvent.click(screen.getByText("Упомянуть профиль"));
    expect(screen.getByLabelText("Имя профиля")).toHaveValue("coffee");
    fireEvent.change(screen.getByLabelText("Имя профиля"), { target: { value: "@coffee_video" } });
    expect(screen.getByText("@coffee_video")).toBeVisible();
    expect(screen.getAllByTestId("workshop-draft")).toHaveLength(1);
    expect(screen.queryByTestId("workshop-drafts-build-all")).toBeNull();
    api.updateWorkshopDraft.mockResolvedValueOnce({ ok: false, error: "Сбой записи" });
    fireEvent.click(render);
    expect(await screen.findByText("Сбой записи")).toBeVisible();
    expect(api.updateWorkshopDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: row.id,
          caption: "Попробуй свежий помол.\n\n@coffee_video",
        }),
      }),
    );
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Без призыва"));
    expect(screen.queryByText("@coffee_video")).toBeNull();
    fireEvent.click(render);
    await waitFor(() => expect(api.buildWorkshopDrafts).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ ids: [d().id] }),
    })));
  });

  it("without Instagram goes from a chosen clip straight to a ready scenario and editable caption", async () => {
    const row = d({ style: "scenario", hookText: "Представь: есть кадр.\n\nКороткое действие.\n\nНовый поворот...", caption: "Можно поменять описание." });
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.getWorkshopScenario.mockResolvedValue({ available: false, enabled: false, samplesOk: false, unpacked: false });
    api.makeScenarioDrafts.mockResolvedValue({ ok: true, drafts: [row], createdIds: [row.id], usedPreparedStory: true });
    wrap(vi.fn(), vi.fn(), undefined, [backing], vi.fn(), {
      authorAccounts: [], brief: { ...EMPTY_BRIEF, product: "Старая тема", audience: "Другая аудитория", about: "Старый профиль" },
    });
    fireEvent.click(screen.getByTestId("workshop-hook-mode-scenario"));
    expect(screen.queryByTestId("workshop-scenario-lock-dialog")).toBeNull();
    expect(window.localStorage.getItem("xreels:scenario-unbound")).toBeNull();
    expect(screen.queryByLabelText("Тема или продукт")).toBeNull();
    expect(screen.queryByLabelText("Для кого")).toBeNull();
    expect(screen.getByRole("radio", { name: "Ролик без пересъёмки" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Деталь, которую замечаешь не сразу" }));
    expect(api.makeScenarioDrafts).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("workshop-make"));
    expect(await screen.findByTestId("workshop-prepared-story-note")).toHaveTextContent("не основаны на разборе видео");
    expect(screen.getByLabelText("Описание")).toHaveValue("Можно поменять описание.");
    expect(api.makeScenarioDrafts).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      data: expect.objectContaining({ brief: { accountId: null, preparedStoryIdea: "small-detail", lang: "ru", tone: "ty", niche: null } }),
    }));
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();
    expect(api.setWorkshopScenario).not.toHaveBeenCalled();
  });

  it("uses the same selected source for Workshop scenario creation and manual regeneration", async () => {
    const row = d({ style: "scenario", hookText: "Образец.\n\nКартинка.\n\nУрок.", caption: "Подпись" });
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [row] });
    api.getWorkshopScenario.mockImplementation(async () => ({
      available: false, enabled: false, samplesOk: true, unpacked: false,
    }));
    api.makeScenarioDrafts.mockResolvedValue({ ok: false, error: "Проверка (без записи)" });
    api.regenerateScenarioDraft.mockResolvedValue({ ok: true, draft: row });
    wrap(vi.fn(), vi.fn(), undefined, [backing], vi.fn(), {
      authorAccounts: [{ id: "garden", platform: "instagram", username: "garden" }],
      brief: { ...EMPTY_BRIEF, product: "Другой глобальный продукт", audience: "Зрители другого аккаунта" },
    });
    const picker = screen.getByTestId("production-author-account");
    fireEvent.change(picker, { target: { value: "garden" } });
    const mode = await screen.findByTestId("workshop-hook-mode-scenario");
    await waitFor(() => expect(mode).not.toBeDisabled());
    fireEvent.click(mode);
    await waitFor(() => expect(screen.getByTestId("workshop-live-preview")).toHaveAttribute("data-mode", "scenario"));
    expect(api.setWorkshopScenario).not.toHaveBeenCalled();
    expect(api.makeScenarioDrafts).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Тема или продукт")).toBeNull();
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.makeScenarioDrafts).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ brief: expect.objectContaining({ accountId: "garden", preparedStoryIdea: "one-clip" }) }),
    })));
    await openDrafts();
    fireEvent.click(await screen.findByRole("button", { name: /Другой текст/i }));
    await waitFor(() => expect(api.regenerateScenarioDraft).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ id: row.id, brief: expect.objectContaining({ accountId: "garden", preparedStoryIdea: "one-clip" }) }),
    })));
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();
  });

  it("is one linear flow: 2 steps (video, «Собрать») with a live preview, the reels list has no «Ролики в цехе» heading", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    wrap();
    expect(await screen.findByTestId("workshop-list")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ролики в цехе" })).toBeNull();
    expect(screen.queryByTestId("workshop-list-empty")).toBeNull();
    expect(screen.getByTestId("workshop-step-1").textContent).toContain("Загрузи видео");
    expect(screen.getByTestId("workshop-step-2").textContent).toContain("Собери");
    expect(screen.getByTestId("workshop-live-preview").getAttribute("data-mode")).toBe("simple");
    expect(screen.queryByTestId("workshop-step-build")).toBeNull();
    // Главная кнопка - в закреплённой снизу панели, а не внутри шага 3.
    const bar = screen.getByTestId("workshop-sticky-build");
    expect(bar.className).toContain("sticky");
    expect(bar.className).toContain("bottom-[calc(-1*max(2rem,env(safe-area-inset-bottom)))]");
    expect(bar.className).toContain("safe-area-inset-bottom");
    expect(bar.className).not.toMatch(/violet|purple|fuchsia/);
    expect(bar.textContent).toContain("Собрать");
    expect(
      screen.getByTestId("workshop-step-2").contains(screen.getByTestId("workshop-make")),
    ).toBe(false);
    expect(screen.getByTestId("slot")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Простой/ }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.queryByTestId("workshop-step-3")).toBeNull();
  });

  it("first «Собрать» shows 3 options (preview follows the pick), then second «Собрать ролик» builds right away - no separate draft step (1.436)", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockResolvedValue({
      hooks: ["Сгенерированный хук", "Второй хук", "Третий хук"],
      codeWord: "ГАЙД",
      source: "ai",
    });
    api.addWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [d({ hookText: "Второй хук", codeWord: "", reward: "", autofillPending: true })],
    });
    api.fillWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [d({ hookText: "Второй хук", codeWord: "ДОСТУП", reward: "чек-лист" })],
    });
    api.buildWorkshopDrafts.mockResolvedValue({
      ok: true,
      built: 1,
      drafts: [d({ hookText: "Второй хук", status: "building", batchId: "b" })],
    });
    const onMade = vi.fn();
    const onQueued = vi.fn();
    wrap(onQueued, vi.fn(), undefined, [backing], onMade);
    const make = await screen.findByTestId("workshop-make");
    expect(make.textContent).toContain("Собрать");
    fireEvent.click(make);
    await waitFor(() => expect(api.generateHookPreview).toHaveBeenCalled());
    expect(api.generateHookPreview.mock.calls[0]![0].data.count).toBe(3);
    expect(api.addWorkshopDrafts).not.toHaveBeenCalled();
    expect(await screen.findByTestId("workshop-hook-variants")).toBeTruthy();
    expect(screen.getByTestId("workshop-hook-variant-0-0").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByTestId("workshop-hook-variant-0-0").textContent).toContain(
      "Сгенерированный хук",
    );
    expect(screen.getByTestId("workshop-hook-variant-0-1").textContent).toContain("Второй хук");
    expect(screen.getByTestId("workshop-hook-variant-0-2").textContent).toContain("Третий хук");
    expect(screen.getByTestId("workshop-live-preview-hook").textContent).toBe("Сгенерированный хук");
    fireEvent.click(screen.getByTestId("workshop-hook-variant-0-1"));
    expect(screen.getByTestId("workshop-hook-variant-0-1").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(screen.getByTestId("workshop-live-preview-hook").textContent).toBe("Второй хук");
    const confirm = screen.getByTestId("workshop-make");
    expect(confirm.textContent).toContain("Собрать");
    fireEvent.click(confirm);
    await waitFor(() => expect(api.addWorkshopDrafts).toHaveBeenCalled());
    const item = api.addWorkshopDrafts.mock.calls[0]![0].data.items[0];
    expect(item).toMatchObject({ path: "u/a.mp4", hookText: "Второй хук", codeWord: "" });
    // Пометка «нажато Собрать» и позиция плашки уходят вместе с заготовкой.
    expect(api.addWorkshopDrafts.mock.calls[0]![0].data.buildRequested).toBe(true);
    expect(item.textStyle).toMatchObject({ position: "center" });
    await waitFor(() => expect(api.fillWorkshopDrafts).toHaveBeenCalled());
    // Превью и есть черновик: сборка начинается сразу, панели черновиков и подсказки «проверь черновик» нет.
    await waitFor(() => expect(api.buildWorkshopDrafts).toHaveBeenCalled());
    expect(screen.queryByTestId("workshop-review-note")).toBeNull();
    expect(screen.queryByTestId("workshop-drafts-sheet")).toBeNull();
    expect(api.buildWorkshopDrafts.mock.calls[0]![0].data.ids).toEqual([d().id]);
    await waitFor(() => expect(onQueued).toHaveBeenCalled());
    expect(onMade).toHaveBeenCalledWith(["u/a.mp4"]);
    // Подтверждён один раз - дальше ролик собирается и сам уходит в «Библиотеку»: в «Цехе» его нет (1.305).
    await waitFor(() => expect(screen.queryByTestId("workshop-drafts-open")).toBeNull());
    // 1.391: идущая сборка видна карточкой «Производится» (после перезагрузки её находят по базе).
    expect(screen.getByTestId("workshop-reel").getAttribute("data-stage")).toBe("producing");
  });

  it("«Собрать» is disabled until a backing is ticked", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    wrap();
    await screen.findByTestId("workshop-list");
    expect((screen.getByTestId("workshop-make") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Отметь подложки галочкой в шаге 1")).toBeTruthy();
  });

  it("an unbuilt draft lives in «Черновики до сборки»: editable, the common button queues it", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d()] });
    api.buildWorkshopDrafts.mockResolvedValue({
      ok: true,
      built: 1,
      drafts: [d({ status: "building", batchId: "b" })],
    });
    const onQueued = vi.fn();
    wrap(onQueued);
    await openDrafts();
    expect(await screen.findByText("Ещё не собран")).toBeTruthy();
    expect((screen.getByLabelText("Текст на видео") as HTMLTextAreaElement).value).toBe(
      "Три ошибки в рилсах",
    );
    expect((screen.getByLabelText("Кодовое слово") as HTMLInputElement).value).toBe("ГАЙД");
    expect((screen.getByLabelText("Что получит подписчик") as HTMLInputElement).value).toBe(
      "чек-лист",
    );
    expect(screen.getByLabelText("Описание")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Превью заготовки/ })).toBeTruthy();
    expect(screen.getByTestId("workshop-build").textContent).toContain("Подтвердить и собрать");
    expect(screen.getByTestId("workshop-build-all").textContent).toContain(
      "Подтвердить и собрать все (1)",
    );
    expect(
      screen
        .getByTestId("workshop-sticky-build")
        .contains(screen.getByTestId("workshop-build-all")),
    ).toBe(true);
    fireEvent.click(screen.getByTestId("workshop-build-all"));
    await waitFor(() => expect(api.buildWorkshopDrafts).toHaveBeenCalled());
    expect(api.buildWorkshopDrafts.mock.calls[0]![0].data.ids).toEqual([d().id]);
    await waitFor(() => expect(onQueued).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId("workshop-drafts-open")).toBeNull());
    // 1.391: идущая сборка видна карточкой «Производится» (после перезагрузки её находят по базе).
    expect(screen.getByTestId("workshop-reel").getAttribute("data-stage")).toBe("producing");
  });

  it("a failed draft marks the «Черновики» button and is listed in the panel", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d({ failed: true })] });
    wrap();
    const button = await screen.findByTestId("workshop-drafts-open");
    expect(button.getAttribute("data-failed")).toBe("true");
    expect(screen.getByTestId("workshop-drafts-failed-dot")).toBeTruthy();
    expect(screen.getByTestId("workshop-drafts-failed").textContent).toBe("Есть ошибка сборки");
    expect(screen.queryByTestId("workshop-drafts-sheet")).toBeNull();
    await openDrafts();
    expect(screen.getByLabelText("Текст на видео")).toBeTruthy();
  });

  it("«Черновики» sits in step 1 with a counter; the panel lists drafts without text over the video", async () => {
    api.listWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [d(), d({ id: "22222222-2222-4222-8222-222222222222", hookText: "Второй черновик" })],
    });
    wrap();
    const button = await screen.findByTestId("workshop-drafts-open");
    expect(screen.getByTestId("workshop-step-1").contains(button)).toBe(true);
    expect(button.textContent).toContain("Черновики");
    expect(screen.getByTestId("workshop-drafts-count").textContent).toBe("2");
    expect(button.getAttribute("data-failed")).toBeNull();
    expect(screen.queryByTestId("workshop-step-3")).toBeNull();
    expect(screen.queryAllByTestId("workshop-draft")).toHaveLength(0);
    await openDrafts();
    expect(screen.getAllByTestId("workshop-draft")).toHaveLength(2);
    expect(screen.getByText("Черновики: 2")).toBeTruthy();
    for (const p of screen.getAllByTestId("workshop-draft-preview")) {
      expect(p.textContent).toBe("");
    }
    expect(screen.getAllByTestId("workshop-build")).toHaveLength(2);
    expect(screen.getByTestId("workshop-drafts-build-all").textContent).toContain(
      "Подтвердить и собрать все (2)",
    );
  });

  it("saves an edit on blur", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d()] });
    api.updateWorkshopDraft.mockResolvedValue({ ok: true, draft: d({ hookText: "Новый" }) });
    wrap();
    await openDrafts();
    const hook = await screen.findByLabelText("Текст на видео");
    fireEvent.change(hook, { target: { value: "Новый" } });
    fireEvent.blur(hook);
    await waitFor(() =>
      expect(api.updateWorkshopDraft).toHaveBeenCalledWith({
        data: { id: d().id, hookText: "Новый" },
      }),
    );
  });

  it("built drafts are not listed as drafts; no «built» line and no autobuild row", async () => {
    api.listWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [d({ status: "built", builtAt: new Date().toISOString() })],
    });
    wrap();
    expect(await screen.findByTestId("workshop-list")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Ролики в цехе" })).toBeNull();
    expect(screen.queryByTestId("workshop-list-empty")).toBeNull();
    expect(screen.queryByTestId("workshop-step-3")).toBeNull();
    expect(screen.queryByText(/Собрано за сутки/)).toBeNull();
    expect(screen.queryByTestId("workshop-autobuild")).toBeNull();
  });

  it("uses only the short dash, «ты» and no vendor names in its copy", async () => {
    const { ru } = await import("@/lib/cabinet-i18n/ru");
    const flat = (o: unknown): string =>
      typeof o === "function"
        ? String((o as (x: unknown) => string)(2))
        : o && typeof o === "object"
          ? Object.values(o).map(flat).join(" ")
          : String(o);
    const text = flat(ru.workshop) + flat(ru.workshopFlow);
    expect(text).not.toMatch(/[\u2013\u2014]|партия|OpenAI|GPT|Google|Zernio|модел/i);
    expect(text).not.toMatch(/\b(вы|вас|ваш\w*)\b/i);
  });

  it("demo is over: shows the error and «Оформить подписку»", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d()] });
    api.buildWorkshopDrafts.mockResolvedValue({
      ok: false,
      error: "Демо закончилось",
      paymentRequired: true,
      built: 0,
      drafts: [d()],
    });
    const onOpenPlan = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <WorkshopDrafts
          backings={[backing]}
          brief={{ ...EMPTY_BRIEF }}
          activeBatches={0}
          onQueued={vi.fn()}
          onOpenPlan={onOpenPlan}
          selected={[]}
        />
      </LangProvider>,
    );
    await openDrafts();
    fireEvent.click(await screen.findByTestId("workshop-build-all"));
    // Карточка подписки - окном поверх экрана, а не внутри «Собери».
    const planDialog = await screen.findByTestId("plan-limit-dialog");
    expect(planDialog.textContent).toContain("сначала оформи подписку");
    expect(screen.getByTestId("plan-limit-card")).toBeTruthy();
    expect(screen.getByTestId("workshop-step-2").querySelector('[data-testid="plan-limit"]')).toBeNull();
    fireEvent.click(screen.getByTestId("plan-limit-pay"));
    expect(onOpenPlan).toHaveBeenCalled();
    // Панель черновиков закрывается, чтобы не перекрывать оплату; сам черновик остаётся.
    await waitFor(() => expect(screen.queryByTestId("workshop-drafts-sheet")).toBeNull());
    expect(screen.getByTestId("workshop-drafts-count").textContent).toBe("1");
  });

  it("«Сценарные»: locked without unpack, with a link to «База знаний о тебе»; available after unpack", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    const onOpenUnpack = vi.fn();
    wrap(vi.fn(), vi.fn(), undefined, [backing], vi.fn(), { onOpenUnpack });
    const locked = await screen.findByTestId("workshop-hook-mode-scenario");
    // Закрытый «Сценарный» с замочком можно нажать: открывается окно-подсказка про «База знаний о тебе».
    expect((locked as HTMLButtonElement).disabled).toBe(false);
    expect(locked.querySelector("svg")).toBeTruthy();
    // Мелкой подсказки под «Простым» больше нет.
    expect(screen.queryByTestId("workshop-scenario-unpack")).toBeNull();
    expect(screen.queryByText(/твоё направление/)).toBeNull();
    fireEvent.click(locked);
    const lockDialog = await screen.findByTestId("workshop-scenario-lock-dialog");
    expect(lockDialog.textContent).toContain("Сценарные ролики - после «Базы знаний о тебе»");
    expect(screen.getByTestId("workshop-scenario-unpack").textContent).toContain("твою нишу");
    expect(screen.getByTestId("workshop-assemble-unbound")).toBeTruthy();
    expect(lockDialog.textContent).not.toMatch(/[–—]/);
    fireEvent.click(screen.getByTestId("workshop-open-unpack"));
    expect(onOpenUnpack).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId("workshop-scenario-lock-dialog")).toBeNull());
    cleanup();

    api.getWorkshopScenario.mockImplementation(async () => ({
      available: true,
      enabled: false,
      unpacked: true,
      samplesOk: true,
    }));
    const story = d({
      style: "scenario",
      hookText: "Абзац один.\n\nАбзац два.\n\nАбзац три…",
      caption: "ЗАГОЛОВОК",
      codeWord: "",
      reward: "",
    });
    api.makeScenarioDrafts.mockResolvedValue({ ok: true, drafts: [story] });
    api.buildWorkshopDrafts.mockResolvedValue({
      ok: true,
      built: 1,
      drafts: [{ ...story, status: "building", batchId: "b" }],
    });
    const onMade = vi.fn();
    wrap(vi.fn(), vi.fn(), undefined, [backing], onMade);
    const toggle = await screen.findByTestId("workshop-hook-mode-scenario");
    await waitFor(() => expect((toggle as HTMLButtonElement).disabled).toBe(false));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(api.setWorkshopScenario).toHaveBeenCalledWith({ data: { enabled: true } }),
    );
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("workshop-live-preview").getAttribute("data-mode")).toBe("scenario");
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.makeScenarioDrafts).toHaveBeenCalled());
    expect(api.addWorkshopDrafts).not.toHaveBeenCalled();
    expect(api.makeScenarioDrafts.mock.calls[0]![0].data.items[0].path).toBe("u/a.mp4");
    await waitFor(() => expect(onMade).toHaveBeenCalled());
    expect(api.makeScenarioDrafts.mock.calls[0]![0].data).not.toHaveProperty("buildRequested");
    const box = await screen.findByTestId("workshop-drafts-sheet");
    expect(box).toBeVisible();
    expect(screen.getAllByTestId("workshop-scenario-block")).toHaveLength(3);
    expect(screen.getByLabelText("Описание")).toHaveValue("ЗАГОЛОВОК");
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();

    const field = screen.getByLabelText("Описание");
    fireEvent.change(field, { target: { value: "" } });
    expect(screen.getByTestId("workshop-build")).toBeDisabled();
    fireEvent.change(field, { target: { value: "Моя точная подпись — без автоматических правок." } });
    fireEvent.change(screen.getAllByTestId("workshop-scenario-block")[1]!, { target: { value: "Новый второй блок." } });
    fireEvent.click(screen.getByTestId("workshop-build"));
    await waitFor(() => expect(api.buildWorkshopDrafts).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      data: expect.objectContaining({ ids: [story.id], approvedScenarios: { [story.id]: {
        hookText: "Абзац один.\n\nНовый второй блок.\n\nАбзац три…",
        caption: "Моя точная подпись — без автоматических правок.",
      } } }),
    })));
    expect(api.regenerateScenarioDraft).not.toHaveBeenCalled();
  });

  it("review is still required for a scenario when auto-accept was already on", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.getWorkshopScenario.mockImplementation(async () => ({
      available: true,
      enabled: true,
      unpacked: true,
      samplesOk: true,
    }));
    const story = d({ style: "scenario", hookText: "А.\n\nБ.\n\nВ…", codeWord: "", reward: "" });
    api.makeScenarioDrafts.mockResolvedValue({ ok: true, drafts: [story] });
    api.buildWorkshopDrafts.mockResolvedValue({
      ok: true,
      built: 1,
      drafts: [{ ...story, status: "building", batchId: "b" }],
    });
    wrap(vi.fn(), vi.fn(), undefined, [backing], vi.fn(), { autoAccept: true });
    const make = await screen.findByTestId("workshop-make");
    await waitFor(() => expect(make.textContent).toContain("Написать сценарий и описание"));
    fireEvent.click(make);
    expect(await screen.findByTestId("workshop-review-note")).toBeVisible();
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();
    expect(api.setWorkshopScenario).not.toHaveBeenCalled();
  });

  it("story text is edited plate by plate and saved as 3 paragraphs", async () => {
    api.listWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [d({ style: "scenario", hookText: "А.\n\nБ.\n\nВ…", codeWord: "", reward: "" })],
    });
    api.updateWorkshopDraft.mockResolvedValue({
      ok: true,
      draft: d({ style: "scenario", hookText: "А.\n\nНовый Б.\n\nВ…" }),
    });
    wrap();
    await openDrafts();
    const second = (await screen.findByLabelText("Плашка 2 на видео")) as HTMLTextAreaElement;
    expect(second.value).toBe("Б.");
    fireEvent.change(second, { target: { value: "Новый\nБ." } });
    fireEvent.blur(second);
    await waitFor(() =>
      expect(api.updateWorkshopDraft).toHaveBeenCalledWith({
        data: { id: d().id, hookText: "А.\n\nНовый Б.\n\nВ…", caption: d().caption },
      }),
    );
  });

  it("story drafts keep their badge and 3-paragraph editor in «Тексты без сборки»", async () => {
    api.listWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [d({ style: "scenario", hookText: "А.\n\nБ.\n\nВ…", codeWord: "", reward: "" })],
    });
    wrap();
    await openDrafts();
    expect(await screen.findByTestId("workshop-scenario-badge")).toBeTruthy();
    expect(screen.getByTestId("workshop-scenario-blocks").textContent).toContain(
      "Текст на видео - 3 абзаца",
    );
    expect(screen.getAllByTestId("workshop-scenario-block")).toHaveLength(3);
    expect(screen.queryByLabelText("Кодовое слово")).toBeNull();
  });

  const three = [0, 1, 2].map((i) => ({ ...backing, path: `u/${i}.mp4`, name: `${i}.mp4` }));
  const builtFor = (n: number) => ({
    ok: true,
    drafts: Array.from({ length: n }, (_, i) =>
      d({
        id: `11111111-1111-4111-8111-11111111111${i}`,
        path: `u/${i}.mp4`,
        hookText: `Хук ${i}`,
      }),
    ),
  });

  it("no count picker: every ticked clip (up to the limit) goes into one «Собрать»", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockResolvedValue({
      hooks: ["Х1", "Х2", "Х3", "Х4", "Х5", "Х6", "Х7", "Х8", "Х9"],
      codeWord: "ГАЙД",
      source: "ai",
    });
    wrap(vi.fn(), vi.fn(), undefined, three, vi.fn());
    const make = await screen.findByTestId("workshop-make");
    expect(screen.queryByTestId("workshop-count")).toBeNull();
    expect(make.textContent).toContain("Собрать");
    expect(make.textContent).toContain("3");
    fireEvent.click(make);
    await waitFor(() => expect(api.generateHookPreview).toHaveBeenCalled());
    expect(api.generateHookPreview.mock.calls[0]![0].data.count).toBe(9);
    expect(await screen.findByTestId("workshop-hook-backing-2")).toBeTruthy();
  });

  it("the demo remainder still caps how many reels one «Собрать» makes", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    wrap(vi.fn(), vi.fn(), undefined, three, vi.fn(), { demoRemaining: 2 });
    const make = await screen.findByTestId("workshop-make");
    expect(make.textContent).toContain("2");
    expect(screen.queryByTestId("workshop-count")).toBeNull();
  });

  it("reports busy while the list loads and while a build runs, and never shows the sticky bar when inactive", async () => {
    let resolveList: (v: unknown) => void = () => undefined;
    api.listWorkshopDrafts.mockImplementation(() => new Promise((r) => (resolveList = r)));
    const onBusyChange = vi.fn();
    wrap(vi.fn(), vi.fn(), undefined, [backing], vi.fn(), { onBusyChange, active: false });
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(true));
    resolveList({ ok: true, drafts: [] });
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false));
    expect(screen.queryByTestId("workshop-sticky-build")).toBeNull();
  });

  it("a building draft keeps the busy flag on (batch build in progress)", async () => {
    api.listWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [d({ status: "building", batchId: "b" })],
    });
    const onBusyChange = vi.fn();
    wrap(vi.fn(), vi.fn(), undefined, [], vi.fn(), { onBusyChange });
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(true));
    expect(onBusyChange).not.toHaveBeenLastCalledWith(false);
  });
  it("«Сделать со всеми подложками»: все загруженные подложки (больше 3) идут в одну «Собрать», хуки запрашиваются группами, заготовки добавляются частями", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockImplementation(async ({ data }: { data: { count: number } }) => ({
      hooks: Array.from({ length: data.count }, (_, i) => `Хук ${Math.random().toString(36).slice(2, 7)} ${i}`),
      codeWord: "ГАЙД",
      source: "ai",
    }));
    api.addWorkshopDrafts.mockResolvedValue(builtFor(5));
    api.fillWorkshopDrafts.mockResolvedValue(builtFor(5));
    const five = [0, 1, 2, 3, 4].map((i) => ({ ...backing, path: `u/${i}.mp4`, name: `${i}.mp4` }));
    wrap(vi.fn(), vi.fn(), undefined, five, vi.fn(), { useAllBackings: true, onUseAllBackings: vi.fn() });
    const make = await screen.findByTestId("workshop-make");
    expect(make.textContent).toContain("5");
    expect(screen.getByTestId("workshop-use-all-status").textContent).toContain(
      "в сборку пойдут все загруженные подложки - 5",
    );
    expect(screen.getByTestId("workshop-step-1").textContent).toContain("Все подложки: 5");
    // Тумблер стоит под блоком подложек.
    const slot = screen.getByTestId("slot");
    const toggle = screen.getByTestId("workshop-use-all");
    expect(slot.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(make);
    await screen.findByTestId("workshop-hook-variants");
    expect(api.generateHookPreview).toHaveBeenCalledTimes(2);
    expect(api.generateHookPreview.mock.calls.map((c) => c[0].data.count)).toEqual([9, 6]);
    for (let i = 0; i < 5; i++) expect(screen.getByTestId(`workshop-hook-backing-${i}`)).toBeTruthy();
  });

  it("«Сделать со всеми подложками»: больше 10 подложек - заготовки уходят на сервер частями по 10", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockImplementation(async ({ data }: { data: { count: number } }) => ({
      hooks: Array.from({ length: data.count }, (_, i) => `Хук ${Math.random().toString(36).slice(2, 7)} ${i}`),
      codeWord: "ГАЙД",
      source: "ai",
    }));
    api.addWorkshopDrafts.mockResolvedValue(builtFor(12));
    api.fillWorkshopDrafts.mockResolvedValue(builtFor(12));
    const twelve = Array.from({ length: 12 }, (_, i) => ({ ...backing, path: `u/${i}.mp4`, name: `${i}.mp4` }));
    wrap(vi.fn(), vi.fn(), undefined, twelve, vi.fn(), { useAllBackings: true, onUseAllBackings: vi.fn() });
    const make = await screen.findByTestId("workshop-make");
    expect(make.textContent).toContain("12");
    fireEvent.click(make);
    await screen.findByTestId("workshop-hook-variants");
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.addWorkshopDrafts).toHaveBeenCalledTimes(2));
    expect(api.addWorkshopDrafts.mock.calls.map((c) => c[0].data.items.length)).toEqual([10, 2]);
    const paths = api.addWorkshopDrafts.mock.calls.flatMap((c) => c[0].data.items.map((it: { path: string }) => it.path));
    expect(paths).toEqual(twelve.map((b) => b.path));
  });

  it("без тумблера больше 3 отмеченных по-прежнему ограничены потолком партии", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    const five = [0, 1, 2, 3, 4].map((i) => ({ ...backing, path: `u/${i}.mp4`, name: `${i}.mp4` }));
    wrap(vi.fn(), vi.fn(), undefined, five, vi.fn());
    const make = await screen.findByTestId("workshop-make");
    expect(make.textContent).toContain("3");
    expect(screen.queryByTestId("workshop-use-all-status")).toBeNull();
  });

  it("«Сделать со всеми подложками» в демо: остаток демо ограничивает число роликов, это видно в подписи", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    const five = [0, 1, 2, 3, 4].map((i) => ({ ...backing, path: `u/${i}.mp4`, name: `${i}.mp4` }));
    wrap(vi.fn(), vi.fn(), undefined, five, vi.fn(), {
      useAllBackings: true,
      onUseAllBackings: vi.fn(),
      demoRemaining: 2,
    });
    const make = await screen.findByTestId("workshop-make");
    expect(make.textContent).toContain("2");
    expect(screen.getByTestId("workshop-use-all-status").textContent).toContain("2 из 5");
  });

  it("1.424: build refused for a draft shows the reason on the card and in the drafts panel (not hidden behind it)", async () => {
    const a = d({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", path: "u/a.mp4", name: "a.mp4" });
    const b = d({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", path: "u/b.mp4", name: "b.mp4" });
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [a, b] });
    api.buildWorkshopDrafts.mockResolvedValue({
      ok: false,
      reason: "hooks_limit",
      paymentRequired: true,
      error: "Без подписки на одну подложку - один заголовок или один сценарный ролик. Ещё один на ту же подложку - по подписке.",
      skipped: [{ id: a.id, reason: "hooks_limit" }],
      drafts: [a, b],
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    wrap();
    await openDrafts();
    const buttons = await screen.findAllByTestId("workshop-build");
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(api.buildWorkshopDrafts).toHaveBeenCalled());
    // Причина видна и в панели, и на самой карточке; в консоль уходит код причины.
    const reasons = await screen.findAllByTestId("workshop-build-reason");
    expect(reasons[0]!.textContent).toContain("На эту подложку уже был ролик");
    expect(reasons[0]!.getAttribute("role")).toBe("alert");
    // Отказ по подписке - окно с карточкой подписки, в панели его больше нет.
    expect(screen.queryByTestId("workshop-drafts-error")).toBeNull();
    expect(await screen.findByTestId("plan-limit-dialog")).toBeTruthy();
    expect(warn.mock.calls.some((c) => String(c[0]).includes("[workshop-build]"))).toBe(true);
    warn.mockRestore();
  });

  it("1.424: while one draft is being sent, the other cards say why their button is off", async () => {
    const a = d({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", path: "u/a.mp4", name: "a.mp4" });
    const b = d({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", path: "u/b.mp4", name: "b.mp4" });
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [a, b] });
    let finish: (v: unknown) => void = () => undefined;
    api.buildWorkshopDrafts.mockReturnValue(new Promise((r) => (finish = r)));
    wrap();
    await openDrafts();
    const buttons = await screen.findAllByTestId("workshop-build");
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(api.buildWorkshopDrafts).toHaveBeenCalled());
    const waits = await screen.findAllByTestId("workshop-build-reason");
    expect(waits.some((el) => el.textContent?.includes("отправляю другой ролик"))).toBe(true);
    expect((screen.getAllByTestId("workshop-build")[1] as HTMLButtonElement).disabled).toBe(true);
    finish({ ok: true, built: 1, drafts: [{ ...a, status: "building", batchId: "x" }, b] });
    await waitFor(() => expect(screen.queryByText(/отправляю другой ролик/)).toBeNull());
  });

  it("1.424: a draft without text says what to add instead of a silent dead button", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d({ hookText: "" })] });
    wrap();
    await openDrafts();
    const reason = await screen.findByTestId("workshop-build-reason");
    expect(reason.textContent).toContain("Добавь текст на видео");
  });

});
