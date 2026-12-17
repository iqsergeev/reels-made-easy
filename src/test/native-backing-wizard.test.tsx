import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReachBacking } from "@/lib/reach-section.functions";

const api = vi.hoisted(() => ({ add: vi.fn(), story: vi.fn(), build: vi.fn(), update: vi.fn(), hookSource: vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()), useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  addWorkshopDrafts: api.add, buildWorkshopDrafts: api.build, saveNativeWorkshopReview: api.update,
}));
vi.mock("@/lib/scenario-samples.functions", () => ({ makeScenarioDrafts: api.story }));
vi.mock("@/lib/hook-preview.functions", () => ({ generateHookPreview: api.hookSource }));
vi.mock("@/lib/use-backing-poster", () => ({ sendBackingPoster: vi.fn(), useBackingPosterSaver: () => undefined }));

import { NativeBackingWizard } from "@/components/cabinet/NativeBackingWizard";
import { CabinetMobilePrimaryNav } from "@/components/cabinet/CabinetMobilePrimaryNav";
import { LangProvider } from "@/lib/i18n";
import type { WorkshopDraft } from "@/lib/workshop-drafts";

const clips: ReachBacking[] = [
  { path: "qa-owner/a.mp4", url: "/fixture/a.mp4", name: "Видео А", size: 20, contentType: "video/mp4" },
  { path: "qa-owner/b.mp4", url: "/fixture/b.mp4", name: "Видео Б", size: 20, contentType: "video/mp4" },
];
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const row = (clip: ReachBacking, i: number, hookText: string, caption: string, style: "simple" | "scenario" = "simple"): WorkshopDraft => ({
  id: ids[i]!, path: clip.path, name: clip.name, size: clip.size, contentType: clip.contentType,
  hookText, caption, style, nativeReview: true, status: "draft", failed: false, autofillPending: false,
  batchId: null, builtAt: null, createdAt: "2026-12-17T10:00:00Z", codeWord: "", reward: "",
});
const accounts = [
  { id: "clay", username: "qa_clay", platform: "instagram" as const },
  { id: "estate", username: "qa_estate", platform: "instagram" as const },
];
function start(selected: ReachBacking[] = clips, count?: number, verifiedDrafts?: WorkshopDraft[], withDock = false) {
  const onMade = vi.fn(), onSaved = vi.fn(), onQueued = vi.fn();
  const content = (which = accounts, active = true) => <LangProvider initialLang="ru" initialSource="saved">
    <main>
    <NativeBackingWizard ownerId="qa-owner" active={active} accounts={which} backings={clips} savedDrafts={verifiedDrafts}
      selected={selected} slot={<button type="button">Выбрать видео</button>} demoRemaining={count}
      onMade={onMade} onSaved={onSaved} onQueued={onQueued} />
    </main>
    {withDock && <CabinetMobilePrimaryNav current="production" onOpen={() => {}} />}
  </LangProvider>;
  const page = render(content());
  return { onMade, onSaved, onQueued, unmount: page.unmount, accounts: (which: typeof accounts) => page.rerender(content(which)),
    active: (active: boolean) => page.rerender(content(accounts, active)) };
}
const next = () => fireEvent.click(screen.getByTestId("native-backing-next"));
const pick = (index: number) => fireEvent.click(screen.getByTestId(`native-backing-clip-${index}`));
const choices = () => within(screen.getByRole("group", { name: "Варианты хука" })).getAllByRole("radio");
afterEach(() => { cleanup(); sessionStorage.clear(); vi.resetAllMocks(); });

describe("native video backing wizard", () => {
  it("docks only the current primary action above mobile navigation, then restores inline on desktop", async () => {
    const desktop = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => desktop);
    try {
      const flow = start(clips, undefined, undefined, true);
      const dock = screen.getByTestId("mobile-production-action-dock");
      const nav = screen.getByTestId("cabinet-mobile-primary-nav");
      const primary = () => screen.getByTestId("native-backing-next");
      expect(dock.nextElementSibling).toBe(nav);
      expect(dock).toContainElement(primary());
      expect(primary()).toHaveTextContent("Выбрать хуки");
      next();
      expect(dock).toContainElement(primary());
      expect(primary()).toHaveTextContent("Проверить перед сборкой");

      api.add.mockImplementation(async ({ data }) => ({ ok: true, createdIds: ids,
        drafts: data.items.map((it: { hookText: string; caption: string }, i: number) => row(clips[i]!, i, it.hookText, it.caption)),
      }));
      next();
      expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
      expect(dock).toContainElement(primary());
      expect(primary()).toHaveTextContent("Собрать Reels");
      expect(api.build).not.toHaveBeenCalled();

      act(() => { desktop.matches = true; desktop.dispatchEvent(new Event("change")); });
      expect(dock).toBeEmptyDOMElement();
      expect(screen.getByTestId("native-backing-step-3")).toContainElement(primary());
      act(() => { desktop.matches = false; desktop.dispatchEvent(new Event("change")); });
      expect(dock).toContainElement(primary());
      flow.active(false);
      expect(dock).toBeEmptyDOMElement();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("two videos get independent hooks, then reviewed edits only render after the explicit click", async () => {
    const callbacks = start();
    expect(screen.queryByTestId("native-backing-step-2")).toBeNull();
    expect(screen.getByTestId("native-backing-step-1")).toBeVisible();
    next();
    expect(screen.getByTestId("native-backing-step-1")).not.toBeVisible();
    expect(choices()).toHaveLength(3);
    expect(choices()[0]).toBeChecked();
    const aOriginal = choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent);
    expect(new Set(aOriginal).size).toBe(3);
    pick(1);
    const bOriginal = choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent);
    pick(0);
    fireEvent.click(screen.getByRole("button", { name: "Другой вариант для этого видео" }));
    const aNext = choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent);
    expect(aNext[0]).not.toBe(aOriginal[0]);
    expect(aNext.slice(1)).toEqual(aOriginal.slice(1));
    pick(1);
    expect(choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent)).toEqual(bOriginal);
    fireEvent.click(choices()[2]!);
    expect(api.add).not.toHaveBeenCalled();
    expect(api.story).not.toHaveBeenCalled();
    expect(api.build).not.toHaveBeenCalled();
    api.add.mockImplementation(async ({ data }) => ({
      ok: true, createdIds: ids, drafts: data.items.map((it: { hookText: string; caption: string }, i: number) => row(clips[i]!, i, it.hookText, it.caption)),
    }));
    api.update.mockResolvedValue({ ok: false });
    api.build.mockResolvedValue({ ok: true, built: 2, drafts: [] });
    next();
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
    expect(screen.queryByTestId("native-backing-step-2")).toBeNull();
    expect(api.add).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      data: expect.objectContaining({ skipAutofill: true, items: [
        expect.objectContaining({ path: clips[0]!.path, hookText: aNext[0], caption: expect.any(String) }),
        expect.objectContaining({ path: clips[1]!.path, hookText: bOriginal[2], caption: expect.any(String) }),
      ] }),
    }));
    expect(api.add.mock.calls[0]![0].data).not.toHaveProperty("captionBrief");
    expect(api.build).not.toHaveBeenCalled();
    expect(callbacks.onMade).toHaveBeenCalledWith(clips.map(({ path }) => path));
    fireEvent.change(screen.getByLabelText("Хук на видео"), { target: { value: "Своя фраза для А" } });
    fireEvent.change(screen.getByLabelText(/Описание под роликом/), { target: { value: "Моя точная подпись — А." } });
    fireEvent.click(screen.getByText("Призыв в описании"));
    fireEvent.click(screen.getByText("Упомянуть профиль"));
    fireEvent.change(screen.getByLabelText("Ник профиля"), { target: { value: "@test" } });
    fireEvent.click(screen.getByText("Вставить в описание"));
    expect(screen.getByLabelText(/Описание под роликом/)).toHaveValue("Моя точная подпись — А.\n\n@test");
    fireEvent.click(screen.getByText("Кодовое слово"));
    fireEvent.change(screen.getByLabelText("Кодовое слово"), { target: { value: "ПЛАН" } });
    fireEvent.click(screen.getByText("Вставить в описание"));
    expect(screen.getByLabelText(/Описание под роликом/)).toHaveValue("Моя точная подпись — А.\n\nНапиши «ПЛАН» в комментариях.");
    fireEvent.click(screen.getByText("В Директ"));
    fireEvent.change(screen.getByLabelText("Что получит зритель"), { target: { value: "ссылку на курс" } });
    fireEvent.click(screen.getByText("Вставить в описание"));
    expect(screen.getByLabelText(/Описание под роликом/)).toHaveValue("Моя точная подпись — А.\n\nОтправь этот пост мне в Директ и забирай ссылку на курс.");
    fireEvent.click(screen.getByText("Без призыва"));
    expect(screen.getByRole("img", { name: /Превью: Своя фраза для А/ })).toBeInTheDocument();
    pick(1);
    expect(screen.getByLabelText("Хук на видео")).toHaveValue(bOriginal[2]);
    fireEvent.change(screen.getByLabelText(/Описание под роликом/), { target: { value: "Отдельная подпись Б." } });
    pick(0);
    expect(screen.getByLabelText(/Описание под роликом/)).toHaveValue("Моя точная подпись — А.");
    next();
    await waitFor(() => expect(api.build).toHaveBeenCalledExactlyOnceWith({
      data: { ids, niche: null, lang: "ru", nativeDraftVersions: { [ids[0]!]: null, [ids[1]!]: null }, approvedHeadlines: {
        [ids[0]!]: { hookText: "Своя фраза для А", caption: "Моя точная подпись — А." },
        [ids[1]!]: { hookText: bOriginal[2], caption: "Отдельная подпись Б." },
      } },
    }));
    expect(callbacks.onQueued).toHaveBeenCalledOnce();
    expect(await screen.findByTestId("native-backing-step-1")).toBeVisible();
  });

  it("gets account patterns once for the whole batch and never fetches more on replacement", async () => {
    start();
    api.hookSource.mockResolvedValue({ workshopHookBank: { topic: "ceramics", angles: ["tradeoff", "first-step", "myth"] } });
    fireEvent.click(screen.getByText("Источник текста (необязательно)"));
    fireEvent.change(screen.getByTestId("production-author-account"), { target: { value: "clay" } });
    next();
    await screen.findByTestId("native-backing-step-2");
    expect(api.hookSource).toHaveBeenCalledExactlyOnceWith({
      data: { accountId: "clay", niche: null, codeWord: "", count: 7, lang: "ru", workshopPatterns: true },
    });
    const a = choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent);
    expect(a.join(" ")).toMatch(/кружки|лепку|чашки/);
    pick(1);
    const b = choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent);
    expect(b.every((hook) => !a.includes(hook))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Другой вариант для этого видео" }));
    expect(api.hookSource).toHaveBeenCalledTimes(1);
    api.add.mockResolvedValueOnce({ ok: false });
    next();
    await waitFor(() => expect(api.add.mock.calls[0]?.[0].data.captionBrief).toEqual({ accountId: "clay", lang: "ru", niche: null }));
    expect(api.build).not.toHaveBeenCalled();
    pick(0);
    expect(choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent)).toEqual(a);
  });

  it("invalidates A immediately when changing to B or no account through Story mode", async () => {
    start();
    api.hookSource.mockImplementation(async ({ data }) => ({
      workshopHookBank: data.accountId === "clay"
        ? { topic: "ceramics", angles: ["tradeoff", "first-step", "myth"] }
        : { topic: "real-estate", angles: ["tradeoff", "first-step", "myth"] },
    }));
    fireEvent.click(screen.getByText("Источник текста (необязательно)"));
    fireEvent.change(screen.getByTestId("production-author-account"), { target: { value: "clay" } });
    next();
    await screen.findByTestId("native-backing-step-2");
    expect(choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent).join(" ")).toMatch(/кружки|лепку|чашки/);
    fireEvent.click(screen.getByTestId("native-backing-mode-scenario"));
    fireEvent.change(screen.getAllByTestId("production-author-account").at(-1)!, { target: { value: "estate" } });
    fireEvent.click(screen.getByTestId("native-backing-mode-simple"));
    expect(choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent).join(" ")).not.toMatch(/кружки|лепку|чашки/);
    expect(api.hookSource).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Обновить хуки по этому аккаунту" }));
    await waitFor(() => expect(choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent).join(" ")).toMatch(/квартир|двор/));
    expect(api.hookSource.mock.calls.flatMap(([request]) => request.data.accountId)).toEqual(["clay", "estate"]);
    fireEvent.click(screen.getByTestId("native-backing-mode-scenario"));
    fireEvent.change(screen.getAllByTestId("production-author-account").at(-1)!, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("native-backing-mode-simple"));
    expect(choices().map((option) => option.parentElement?.querySelector('[data-testid="hook-copy"]')?.textContent).join(" ")).not.toMatch(/квартир|двор|кружки/);
    fireEvent.click(screen.getByRole("button", { name: "Другой вариант для этого видео" }));
    expect(api.hookSource).toHaveBeenCalledTimes(2);
  });

  it("ignores an old in-flight account response after its owner link disappears", async () => {
    const page = start();
    let resolve: ((value: unknown) => void) | undefined;
    api.hookSource.mockImplementation(() => new Promise((res) => { resolve = res; }));
    fireEvent.click(screen.getByText("Источник текста (необязательно)"));
    fireEvent.change(screen.getByTestId("production-author-account"), { target: { value: "clay" } });
    next();
    page.accounts(accounts.filter(({ id }) => id !== "clay"));
    await act(async () => resolve?.({ workshopHookBank: { topic: "ceramics", angles: ["tradeoff"] } }));
    expect(screen.queryByTestId("native-backing-step-2")).toBeNull();
    expect(screen.getByTestId("native-backing-step-1")).toBeVisible();
    expect(api.hookSource).toHaveBeenCalledTimes(1);
  });

  it("restores exact multiline user edits after a reload without relying on blur, then saves exact text before Back", async () => {
    const date = "2026-12-17T10:00:00.000Z";
    const draft = { ...row(clips[0]!, 0, "Начальный хук", "Начальное описание"), updatedAt: date };
    const page = start([clips[0]!], undefined, [draft]);
    api.add.mockResolvedValue({ ok: true, drafts: [draft], createdIds: [draft.id] });
    next(); next();
    await screen.findByTestId("native-backing-step-3");
    const hook = "Мой хук — часть А\nЧасть Б";
    const caption = "Моя подпись — точно.\n\n«Вторая строка».";
    fireEvent.change(screen.getByLabelText("Хук на видео"), { target: { value: hook } });
    fireEvent.change(screen.getByLabelText(/Описание под роликом/), { target: { value: caption } });
    expect(api.update).not.toHaveBeenCalled();
    page.unmount(); // A hard reload may never dispatch blur.
    const after = start([], undefined, [draft]);
    fireEvent.click(await screen.findByTestId("native-review-resume"));
    expect(await screen.findByLabelText(/Описание под роликом/)).toHaveValue(caption);
    expect(screen.getByLabelText("Хук на видео")).toHaveValue(hook);
    api.update.mockResolvedValueOnce({ ok: false, reason: "failure" });
    fireEvent.click(screen.getByRole("button", { name: /К подложкам/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Правки не сброшены");
    expect(screen.getByLabelText(/Описание под роликом/)).toHaveValue(caption);
    const updated = { ...draft, hookText: hook, caption, updatedAt: "2026-12-17T10:00:01.000Z" };
    api.update.mockResolvedValueOnce({ ok: true, draft: updated });
    fireEvent.click(screen.getByRole("button", { name: /К подложкам/ }));
    await waitFor(() => expect(screen.getByTestId("native-backing-step-1")).toBeVisible());
    expect(api.update).toHaveBeenLastCalledWith({ data: {
      id: draft.id, style: "simple", expectedUpdatedAt: date, hookText: hook, caption,
    } });
    expect(api.build).not.toHaveBeenCalled();
    expect(after.onSaved).toHaveBeenCalledWith([updated]);
  });

  it("retains the local copy but disables build if a different editor changed the same draft", async () => {
    const draft = { ...row(clips[0]!, 0, "Первый хук", "Начальное описание"), updatedAt: "2026-12-17T10:00:00.000Z" };
    const page = start([clips[0]!], undefined, [draft]);
    api.add.mockResolvedValue({ ok: true, drafts: [draft], createdIds: [draft.id] });
    next(); next();
    await screen.findByTestId("native-backing-step-3");
    fireEvent.change(screen.getByLabelText(/Описание под роликом/), { target: { value: "Мои правки." } });
    page.unmount();
    const changed = { ...draft, caption: "Новая версия другого окна", updatedAt: "2026-12-17T10:00:02.000Z" };
    const reload = start([], undefined, [changed]);
    fireEvent.click(await screen.findByTestId("native-review-resume"));
    expect(await screen.findByLabelText(/Описание под роликом/)).toHaveValue("Мои правки.");
    expect(screen.getByTestId("native-backing-next")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Сохранить правки" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Описание под роликом/), { target: { value: "Ещё мои правки." } });
    reload.unmount();
    start([clips[0]!], undefined, [changed]);
    fireEvent.click(await screen.findByTestId("native-review-resume"));
    expect(await screen.findByLabelText(/Описание под роликом/)).toHaveValue("Ещё мои правки.");
    expect(screen.getByTestId("native-backing-next")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Отложить правки и вернуться к подложкам" }));
    expect(screen.getByTestId("native-backing-next")).not.toBeDisabled();
    fireEvent.click(screen.getByText("Отложенные правки этой вкладки"));
    expect(screen.getByLabelText("Текст 1.1 для копирования")).toHaveValue("Первый хук\n\nЕщё мои правки.");
    expect(api.build).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
  });

  it("separate scenario mode accepts no topic/audience and submits only a chosen profile and three reviewed parts", async () => {
    start([clips[0]!]);
    const story = row(clips[0]!, 0, "Представь: мастер готовит глину.\n\nСтавит дощечку на стол.\n\nПоднос меняет ход работы...", "Пример описания.", "scenario");
    api.story.mockResolvedValue({ ok: true, usedPreparedStory: true, createdIds: [story.id], drafts: [story] });
    api.build.mockResolvedValue({ ok: true, built: 1, drafts: [] });
    next();
    fireEvent.click(screen.getByTestId("native-backing-mode-scenario"));
    fireEvent.change(screen.getByTestId("production-author-account"), { target: { value: "clay" } });
    expect(screen.queryByLabelText(/Тема или продукт|Для кого/)).toBeNull();
    next();
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
    expect(api.story).toHaveBeenCalledExactlyOnceWith({
      data: { requestId: expect.any(String), nativeReview: true, items: [{ path: clips[0]!.path, size: 20, name: "Видео А", contentType: "video/mp4" }],
        brief: { accountId: "clay", lang: "ru", tone: "ty", niche: null, preparedStoryIdea: "one-clip" } },
    });
    expect(api.build).not.toHaveBeenCalled();
    expect(screen.getByText(/не разбор аккаунта или видео/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Часть сценария 2"), { target: { value: "Своя вторая часть." } });
    next();
    await waitFor(() => expect(api.build).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ approvedScenarios: {
        [story.id]: { hookText: "Представь: мастер готовит глину.\n\nСвоя вторая часть.\n\nПоднос меняет ход работы...", caption: story.caption },
      } }),
    })));
    expect(api.add).not.toHaveBeenCalled();
  });

  it("opens server-marked drafts without tab storage and retries a refused queue using only its returned exact version", async () => {
    const old = { ...row(clips[0]!, 0, "Проверенный хук", "Подпись — тест."), updatedAt: "2026-12-17T10:00:00.000Z" };
    const released = { ...old, updatedAt: "2026-12-17T10:00:01.000Z" };
    start([], undefined, [old]);
    expect(screen.queryByTestId("native-review-resume")).toBeNull();
    fireEvent.click(screen.getByText("Другие сохранённые черновики"));
    fireEvent.click(screen.getByRole("button", { name: "Видео А" }));
    expect(await screen.findByLabelText(/Описание под роликом/)).toHaveValue(old.caption);
    api.build.mockResolvedValueOnce({ ok: false, error: "Очередь недоступна.", drafts: [released] })
      .mockResolvedValueOnce({ ok: true, built: 1, drafts: [] });
    next();
    expect(await screen.findByRole("alert")).toHaveTextContent("Очередь недоступна.");
    next();
    await waitFor(() => expect(api.build).toHaveBeenCalledTimes(2));
    expect(api.build.mock.calls[0]?.[0].data.nativeDraftVersions).toEqual({ [old.id]: old.updatedAt });
    expect(api.build.mock.calls[1]?.[0].data.nativeDraftVersions).toEqual({ [old.id]: released.updatedAt });
    expect(api.build.mock.calls[1]?.[0].data.approvedHeadlines).toEqual(api.build.mock.calls[0]?.[0].data.approvedHeadlines);
  });

  it("never replays a frozen scenario request under a different profile after a structured save error", async () => {
    start([clips[0]!]);
    const draft = row(clips[0]!, 0, "Первый блок.\n\nВторой.\n\nТретий.", "Описание.", "scenario");
    api.story.mockResolvedValueOnce({ ok: false, error: "Сервер не подтвердил сохранение." })
      .mockResolvedValueOnce({ ok: true, drafts: [draft], createdIds: [draft.id] });
    next();
    fireEvent.click(screen.getByTestId("native-backing-mode-scenario"));
    fireEvent.change(screen.getByTestId("production-author-account"), { target: { value: "clay" } });
    next();
    await screen.findByRole("alert");
    expect(screen.getByTestId("production-author-account")).toBeDisabled();
    expect(screen.getByTestId("native-backing-mode-simple")).toBeDisabled();
    next();
    await screen.findByTestId("native-backing-step-3");
    expect(api.story.mock.calls[1]).toEqual(api.story.mock.calls[0]);
    expect(api.story.mock.calls[1]?.[0].data.brief.accountId).toBe("clay");
  });

  it("retains the original request id across an unconfirmed save and respects the existing trial limit", async () => {
    start(clips, 1);
    api.add.mockRejectedValueOnce(new Error("simulated connection lost"));
    api.add.mockImplementationOnce(async ({ data }) => ({
      ok: true, createdIds: [ids[0]!], drafts: [row(clips[0]!, 0, data.items[0].hookText, data.items[0].caption)],
    }));
    next();
    expect(screen.queryByTestId("native-backing-clip-1")).toBeNull();
    next();
    expect(await screen.findByRole("alert")).toHaveTextContent("второй черновик не создастся");
    expect(screen.getByTestId("native-backing-mode-scenario")).toBeDisabled();
    next();
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
    expect(api.add.mock.calls[0]![0].data.requestId).toBe(api.add.mock.calls[1]![0].data.requestId);
    expect(api.build).not.toHaveBeenCalled();
  });
});
