import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";

const calls = vi.hoisted(() => ({
  list: vi.fn(),
  write: vi.fn(),
  render: vi.fn(),
  update: vi.fn(),
  fill: vi.fn(),
  add: vi.fn(),
  make: vi.fn(),
  hooks: vi.fn(),
}));
vi.mock("@tanstack/react-start", async (load) => ({
  ...(await load<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  listWorkshopDrafts: calls.list,
  buildWorkshopDrafts: calls.render,
  updateWorkshopDraft: calls.update,
  fillWorkshopDrafts: calls.fill,
  addWorkshopDrafts: calls.add,
  deleteWorkshopDraft: vi.fn(),
  getWorkshopPlayback: vi.fn(),
}));
vi.mock("@/lib/hook-preview.functions", () => ({
  generateHookPreview: calls.hooks, saveCodeWord: vi.fn(),
}));
vi.mock("@/lib/scenario-samples.functions", () => ({
  getWorkshopScenario: vi.fn(async () => ({ available: false, enabled: false, unpacked: false, samplesOk: true })),
  setWorkshopScenario: vi.fn(),
  makeScenarioDrafts: calls.make,
  regenerateScenarioDraft: calls.write,
}));
vi.mock("@/lib/podlozhka-project.functions", () => ({
  startPodlozhkaFromChat: vi.fn(),
  setPodlozhkaMode: vi.fn(),
}));
vi.mock("@/lib/use-backing-poster", () => ({
  useBackingPosterSaver: () => undefined, sendBackingPoster: vi.fn(),
}));

import { OkiPodlozhkaFlow, OkiRestoredPodlozhka, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import { WorkshopDrafts } from "@/components/cabinet/WorkshopDrafts";
import { LangProvider } from "@/lib/i18n";
import { EMPTY_BRIEF } from "@/lib/cabinet-content";
import type { WorkshopDraft } from "@/lib/workshop-drafts";
import type { WorkshopDraftFocus } from "@/lib/podlozhka-project";

const id = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const draft: WorkshopDraft = {
  id, path: "owner/oki-chat/a.mp4", name: "a.mp4", size: 1, contentType: "video/mp4",
  hookText: "Мой пример один.\n\nМой пример два.\n\nМой пример три.",
  caption: "", codeWord: "", reward: "", status: "draft", batchId: null, failed: false,
  builtAt: null, createdAt: "2026-12-16T13:16:00.000Z", autofillPending: false, style: "scenario",
};
const another = { ...draft, id: otherId, path: "owner/b.mp4", name: "b.mp4", hookText: "Соседний черновик" };
const reportCaption = "Описание для этого ролика.\n\nВторая строка, без публикации.";
const generated = { ...draft, hookText: "Сценарий один.\n\nСценарий два.\n\nСценарий три.", caption: reportCaption };
const account = { id: "ig-one", platform: "instagram" as const, username: "fixture_account" };
const video = { name: "a.mp4", url: "storage://chat-attachments/owner/chat/a.mp4" };
const request = "Сделай сценарный ролик про выпечку";
const renderApi = vi.fn();
function chatApi(overrides: Partial<PodlozhkaApi> = {}): PodlozhkaApi {
  return {
    start: vi.fn(async () => ({ ok: true as const, draft })),
    setMode: vi.fn(async (input) => ({ ok: true as const, draft: { ...draft, caption: input.caption ?? "" } })),
    setHook: vi.fn(async () => ({ ok: true })),
    setCaption: vi.fn(async (input) => ({ ok: true as const, draft: { ...draft, caption: input.caption } })),
    build: renderApi,
    resolveUrl: vi.fn(async () => null),
    ...overrides,
  };
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  window.localStorage.clear();
});

describe("переход из OKI к точному черновику", () => {
  it("открывает только свой черновик, не запускает заполнение других, показывает генерацию и отдельное подтверждение", async () => {
    calls.list.mockResolvedValue({ ok: true, drafts: [
      { ...another, buildRequested: true, autofillPending: true },
      { ...another, id: "33333333-3333-4333-8333-333333333333" },
      draft,
    ] });
    calls.write.mockResolvedValue({ ok: true, draft: generated });
    calls.render.mockResolvedValue({ ok: true, built: 1, drafts: [{ ...generated, status: "building" }] });
    const api = chatApi();
    const persist = vi.fn(async () => true);
    function Flow() {
      const [focus, setFocus] = useState<WorkshopDraftFocus | null>(null);
      return focus ? (
        <WorkshopDrafts authorAccounts={[account]} active backings={[]} selected={[]} brief={EMPTY_BRIEF}
          activeBatches={0} onQueued={() => {}} focusDraft={focus} onFocusDraftClose={() => setFocus(null)} />
      ) : (
        <OkiPodlozhkaFlow video={video} request={request} api={api} onPersist={persist}
          onOpenDraft={(current) => setFocus({ ...current, accountId: account.id })} />
      );
    }
    render(<LangProvider initialLang="ru" initialSource="saved"><Flow /></LangProvider>);
    expect(screen.getByTestId("oki-podlozhka-hooks-lead")).toHaveTextContent("Примеры текста");
    const prepare = screen.getByRole("button", { name: "Подготовить сценарий и описание" });
    await waitFor(() => expect(prepare).toBeEnabled());
    fireEvent.click(prepare);
    const card = await screen.findByTestId("workshop-draft");
    expect(card).toHaveAttribute("data-draft-id", id);
    expect(screen.getAllByTestId("workshop-draft")).toHaveLength(1);
    expect(within(screen.getByRole("dialog")).queryByText("Соседний черновик")).not.toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByTestId("production-author-account")).toHaveValue(account.id);
    expect(persist).toHaveBeenCalledExactlyOnceWith(id);
    expect(api.setMode).not.toHaveBeenCalled();
    expect(api.setCaption).not.toHaveBeenCalled();
    expect(api.start).toHaveBeenCalledTimes(1);
    for (const fn of [calls.render, calls.write, calls.fill, calls.add, calls.make, calls.hooks, renderApi])
      expect(fn).not.toHaveBeenCalled();

    const confirm = within(card).getByTestId("workshop-build");
    expect(confirm).toBeDisabled();
    fireEvent.click(within(card).getByRole("button", { name: "Написать сценарий и описание" }));
    await waitFor(() => expect(calls.write).toHaveBeenCalledExactlyOnceWith({ data: {
      id, brief: expect.objectContaining({ accountId: "ig-one", product: "выпечку" }),
    } }));
    await waitFor(() => {
      expect(within(card).getByRole("textbox", { name: /описание/i })).toHaveValue(reportCaption);
      expect(within(card).getByDisplayValue("Сценарий два.")).toBeVisible();
    });
    expect(calls.render).not.toHaveBeenCalled();
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(calls.render).toHaveBeenCalledExactlyOnceWith({ data: {
      ids: [id], lang: "ru", niche: null,
      approvedScenarios: { [id]: { hookText: generated.hookText, caption: reportCaption } },
    } }));
    expect(calls.update).not.toHaveBeenCalled();
    expect(renderApi).not.toHaveBeenCalled();
  });

  it("без аккаунта не вызывает модель без темы и аудитории и собирает только видимый снимок после правок", async () => {
    calls.list.mockResolvedValue({ ok: true, drafts: [draft] });
    calls.write.mockResolvedValue({ ok: true, draft: generated });
    calls.render.mockResolvedValue({ ok: true, built: 1, drafts: [{ ...generated, status: "building" }] });
    render(<LangProvider initialLang="ru" initialSource="saved">
      <WorkshopDrafts active authorAccounts={[]} backings={[]} selected={[]}
        brief={{ ...EMPTY_BRIEF, product: "Не использовать чужую тему", audience: "Не брать старую аудиторию" }}
        activeBatches={0} onQueued={() => {}} focusDraft={{ id, accountId: null, topic: "" }} />
    </LangProvider>);
    const card = await screen.findByTestId("workshop-draft");
    const writer = within(card).getByRole("button", { name: "Написать сценарий и описание" });
    fireEvent.click(writer);
    await waitFor(() => expect(within(card).getByRole("alert")).toHaveTextContent("Укажи тему или продукт и для кого он"));
    for (const fn of [calls.write, calls.make, calls.render, calls.fill, calls.hooks]) expect(fn).not.toHaveBeenCalled();
    const scope = screen.getByRole("dialog");
    fireEvent.change(within(scope).getByLabelText("Тема или продукт"), { target: { value: "Локальная выпечка" } });
    fireEvent.change(within(scope).getByLabelText("Для кого"), { target: { value: "Новички" } });
    fireEvent.click(writer);
    await waitFor(() => expect(calls.write).toHaveBeenCalledExactlyOnceWith({ data: {
      id, brief: expect.objectContaining({ accountId: null, manualScenario: true, product: "Локальная выпечка", audience: "Новички", about: "", notes: [] }),
    } }));
    const cap = within(card).getByRole("textbox", { name: /описание/i });
    await waitFor(() => expect(cap).toHaveValue(reportCaption));
    const block = within(card).getByDisplayValue("Сценарий два.");
    const confirm = within(card).getByTestId("workshop-build");
    const caption = "Описание после правки.\n\nДве строки.";
    const editedHook = "Сценарий один.\n\nВторая часть после правки.\n\nСценарий три.";
    calls.update.mockResolvedValueOnce({ ok: true, draft: { ...generated, hookText: editedHook } });
    await act(async () => {
      fireEvent.change(block, { target: { value: "Вторая часть после правки." } });
      fireEvent.blur(block); // Save from the previous focused field still carries the old caption.
      await Promise.resolve();
      fireEvent.change(cap, { target: { value: caption } });
    });
    expect(calls.update).toHaveBeenCalledWith({ data: { id, hookText: editedHook, caption: reportCaption } });
    expect(cap).toHaveValue(caption);
    expect(calls.render).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(calls.render).toHaveBeenCalledExactlyOnceWith({ data: {
      ids: [id], lang: "ru", niche: null, approvedScenarios: {
        [id]: { hookText: "Сценарий один.\n\nВторая часть после правки.\n\nСценарий три.", caption },
      },
    } }));
  });

  it("не подставляет другой проект, когда нужный ID недоступен или уже отправлен", async () => {
    calls.list.mockResolvedValue({ ok: true, drafts: [another, { ...draft, buildRequested: true }] });
    render(<WorkshopDrafts active backings={[]} selected={[]} brief={EMPTY_BRIEF} activeBatches={0}
      onQueued={() => {}} focusDraft={{ id, accountId: null, topic: "" }} />);
    expect(await screen.findByText("Этот черновик недоступен или уже отправлен в сборку.")).toBeVisible();
    expect(screen.queryByTestId("workshop-draft")).not.toBeInTheDocument();
    expect(calls.render).not.toHaveBeenCalled();
    expect(calls.write).not.toHaveBeenCalled();
  });

  it("передаёт ровно своё введённое описание при навигации, не собирая ролик из чата", async () => {
    const api = chatApi();
    const open = vi.fn();
    render(<OkiPodlozhkaFlow api={api} video={video} request={request} onOpenDraft={open} />);
    const caption = "Моё описание.\n\nСтрока с @example";
    fireEvent.change(screen.getByTestId("oki-scenario-caption"), { target: { value: caption } });
    const prepare = screen.getByTestId("oki-podlozhka-prepare");
    await waitFor(() => expect(prepare).toBeEnabled());
    fireEvent.click(prepare);
    await waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith({ id, topic: "выпечку", previewUrl: null }));
    expect(api.setCaption).toHaveBeenCalledExactlyOnceWith({ id, caption });
    expect(api.setMode).not.toHaveBeenCalled();
    expect(renderApi).not.toHaveBeenCalled();
  });

  it("не навигирует после ухода из чата во время записи", async () => {
    let done!: (result: { ok: true; draft: WorkshopDraft }) => void;
    const setCaption = vi.fn(() => new Promise<{ ok: true; draft: WorkshopDraft }>(resolve => { done = resolve; }));
    const api = chatApi({ setCaption });
    const open = vi.fn();
    const view = render(<OkiPodlozhkaFlow api={api} video={video} request={request} onOpenDraft={open} />);
    fireEvent.change(screen.getByTestId("oki-scenario-caption"), { target: { value: "Новый текст" } });
    const prepare = screen.getByTestId("oki-podlozhka-prepare");
    await waitFor(() => expect(prepare).toBeEnabled());
    fireEvent.click(prepare);
    await waitFor(() => expect(setCaption).toHaveBeenCalledOnce());
    view.unmount();
    await act(async () => done({ ok: true, draft }));
    expect(open).not.toHaveBeenCalled();
    expect(renderApi).not.toHaveBeenCalled();
  });

  it("возвращает пользователя к сохранённому черновику без фальшивого ожидания сборки", async () => {
    const open = vi.fn();
    const api = chatApi({ playback: vi.fn(async () => ({ state: "draft" as const })) });
    render(<OkiRestoredPodlozhka api={api} draftId={id} onOpenDraft={open} />);
    expect(await screen.findByText("Черновик сохранён в «Производстве». Ролик ещё не собран.")).toBeVisible();
    fireEvent.click(screen.getByTestId("oki-podlozhka-open-workshop"));
    expect(open).toHaveBeenCalledExactlyOnceWith({ id, topic: "" });
    expect(api.start).not.toHaveBeenCalled();
    expect(renderApi).not.toHaveBeenCalled();
  });
});
