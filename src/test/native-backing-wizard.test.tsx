import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReachBacking } from "@/lib/reach-section.functions";

const api = vi.hoisted(() => ({ add: vi.fn(), story: vi.fn(), build: vi.fn(), update: vi.fn(), hookSource: vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()), useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  addWorkshopDrafts: api.add, buildWorkshopDrafts: api.build, updateWorkshopDraft: api.update,
}));
vi.mock("@/lib/scenario-samples.functions", () => ({ makeScenarioDrafts: api.story }));
vi.mock("@/lib/hook-preview.functions", () => ({ generateHookPreview: api.hookSource }));
vi.mock("@/lib/use-backing-poster", () => ({ sendBackingPoster: vi.fn(), useBackingPosterSaver: () => undefined }));

import { NativeBackingWizard } from "@/components/cabinet/NativeBackingWizard";
import { LangProvider } from "@/lib/i18n";
import type { WorkshopDraft } from "@/lib/workshop-drafts";

const clips: ReachBacking[] = [
  { path: "qa-owner/a.mp4", url: "/fixture/a.mp4", name: "Видео А", size: 20, contentType: "video/mp4" },
  { path: "qa-owner/b.mp4", url: "/fixture/b.mp4", name: "Видео Б", size: 20, contentType: "video/mp4" },
];
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const row = (clip: ReachBacking, i: number, hookText: string, caption: string, style: "simple" | "scenario" = "simple"): WorkshopDraft => ({
  id: ids[i]!, path: clip.path, name: clip.name, size: clip.size, contentType: clip.contentType,
  hookText, caption, style, status: "draft", failed: false, autofillPending: false,
  batchId: null, builtAt: null, createdAt: "2026-12-17T10:00:00Z", codeWord: "", reward: "",
});
function start(selected: ReachBacking[] = clips, count?: number) {
  const onMade = vi.fn(), onSaved = vi.fn(), onQueued = vi.fn();
  render(<LangProvider initialLang="ru" initialSource="saved">
    <NativeBackingWizard ownerId="qa-owner" active accounts={[{ id: "clay", username: "qa_clay", platform: "instagram" }]}
      selected={selected} slot={<button type="button">Выбрать видео</button>} demoRemaining={count}
      onMade={onMade} onSaved={onSaved} onQueued={onQueued} />
  </LangProvider>);
  return { onMade, onSaved, onQueued };
}
const next = () => fireEvent.click(screen.getByTestId("native-backing-next"));
const pick = (index: number) => fireEvent.click(screen.getByTestId(`native-backing-clip-${index}`));
const choices = () => within(screen.getByRole("group", { name: "Варианты хука" })).getAllByRole("radio");
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("native video backing wizard", () => {
  it("two videos get independent hooks, then reviewed edits only render after the explicit click", async () => {
    const callbacks = start();
    expect(screen.queryByTestId("native-backing-step-2")).toBeNull();
    expect(screen.getByTestId("native-backing-step-1")).toBeVisible();
    next();
    expect(screen.getByTestId("native-backing-step-1")).not.toBeVisible();
    expect(choices()).toHaveLength(3);
    expect(choices()[0]).toBeChecked();
    const aOriginal = choices().map((option) => option.parentElement?.textContent);
    expect(new Set(aOriginal).size).toBe(3);
    pick(1);
    const bOriginal = choices().map((option) => option.parentElement?.textContent);
    pick(0);
    fireEvent.click(screen.getByRole("button", { name: "Другой вариант для этого видео" }));
    const aNext = choices().map((option) => option.parentElement?.textContent);
    expect(aNext[0]).not.toBe(aOriginal[0]);
    expect(aNext.slice(1)).toEqual(aOriginal.slice(1));
    pick(1);
    expect(choices().map((option) => option.parentElement?.textContent)).toEqual(bOriginal);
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
    expect(screen.getByRole("img", { name: /Превью: Своя фраза для А/ })).toBeInTheDocument();
    pick(1);
    expect(screen.getByLabelText("Хук на видео")).toHaveValue(bOriginal[2]);
    fireEvent.change(screen.getByLabelText(/Описание под роликом/), { target: { value: "Отдельная подпись Б." } });
    pick(0);
    expect(screen.getByLabelText(/Описание под роликом/)).toHaveValue("Моя точная подпись — А.");
    next();
    await waitFor(() => expect(api.build).toHaveBeenCalledExactlyOnceWith({
      data: { ids, niche: null, lang: "ru", approvedHeadlines: {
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
    const a = choices().map((option) => option.parentElement?.textContent);
    expect(a.join(" ")).toMatch(/кружки|лепку|чашки/);
    pick(1);
    const b = choices().map((option) => option.parentElement?.textContent);
    expect(b.every((hook) => !a.includes(hook))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Другой вариант для этого видео" }));
    expect(api.hookSource).toHaveBeenCalledTimes(1);
    expect(api.build).not.toHaveBeenCalled();
    pick(0);
    expect(choices().map((option) => option.parentElement?.textContent)).toEqual(a);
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
      data: { requestId: expect.any(String), items: [{ path: clips[0]!.path, size: 20, name: "Видео А", contentType: "video/mp4" }],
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
