import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn, createServerFn: () => ({}) }));
vi.mock("@/lib/reach-section.functions", () => ({
  getReachStudio: vi.fn(),
  getReachTemplateVideo: vi.fn(),
  createReachBatches: vi.fn(),
  startReachTemplateUpload: vi.fn(),
  finishReachTemplateUpload: vi.fn(),
  saveReachBacking: vi.fn(),
  saveReachBackings: vi.fn(),
  deleteReachBacking: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/resumable-upload", () => ({ createVideoUpload: vi.fn() }));

import { ReachStudioView, type ReachStudioData } from "@/components/cabinet/ReachStudio";
import { LangProvider } from "@/lib/i18n";
import { en } from "@/lib/cabinet-i18n/en";
import { ru } from "@/lib/cabinet-i18n/ru";

const backing = { path: "u/1-a.mp4", name: "a.mp4", size: 100, contentType: "video/mp4", url: "https://x/a.mp4" };
const template = (id: string, hook: string, extra: Partial<ReachStudioData["templates"][number]> = {}) => ({
  id,
  hook,
  hookType: "unknown" as const,
  insertPosition: "start" as const,
  durationSec: 8,
  previewUrl: "",
  own: false,
  used: 0,
  createdAt: "2026-11-10T00:00:00Z",
  ...extra,
});

function data(patch: Partial<ReachStudioData> = {}): ReachStudioData {
  return {
    available: true,
    templates: [template("t1", "Как я нашёл клиентов", { hookType: "person" }), template("t2", "3 ошибки новичка", { insertPosition: "middle" })],
    ownUploads: [],
    allowance: 3,
    active: true,
    inWork: 0,
    owner: false,
    ...patch,
  };
}

function renderView(
  d: ReachStudioData,
  onBuild = vi.fn().mockResolvedValue({ ok: true, count: 1 }),
  backings: (typeof backing & { lastUsedAt?: string | null })[] = [backing],
  defaultBacking: typeof backing | null = null,
  onWatchTemplate: ((id: string) => Promise<string | null>) | undefined = undefined,
) {
  const onOpenPlan = vi.fn();
  const onBackingUsed = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ReachStudioView
        data={d}
        ready={[]}
        codeWord="ГАЙД"
        codeWordMode="single"
        codeWordReward="прайс-лист"
        onBuild={onBuild}
        backings={backings}
        defaultBacking={defaultBacking}
        onBackingUsed={onBackingUsed}
        onUploadTemplate={vi.fn()}
        onOpenCalendar={vi.fn()}
        onOpenPlan={onOpenPlan}
        onWatchTemplate={onWatchTemplate}
      />
    </LangProvider>,
  );
  return { onBuild, onOpenPlan, onBackingUsed };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("ReachStudioView", () => {
  it("lists ready templates with hook text and badges", () => {
    renderView(data());
    expect(screen.getByText("Как я нашёл клиентов")).toBeInTheDocument();
    expect(screen.getByText("3 ошибки новичка")).toBeInTheDocument();
    expect(screen.getByText(ru.reach.person)).toBeInTheDocument();
    expect(screen.getByText(ru.reach.insertMiddle)).toBeInTheDocument();
  });

  it("queues the selected templates with the chosen подложка and code word", async () => {
    const { onBuild } = renderView(data());
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("3 ошибки новичка") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.build(1) }));
    await waitFor(() => expect(onBuild).toHaveBeenCalled());
    expect(onBuild.mock.calls[0]![0]).toMatchObject({
      templateIds: ["t2"],
      auto: false,
      backing: { path: backing.path },
      codeWord: "ГАЙД",
      reward: "прайс-лист",
    });
    expect(await screen.findByText(ru.reach.queued(1))).toBeInTheDocument();
  });

  it("auto pick sends an empty list and shows how many will be made", async () => {
    const { onBuild } = renderView(data());
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.reach.auto) }));
    expect(screen.getByText(ru.reach.autoHint(2))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.reach.build(2) }));
    await waitFor(() => expect(onBuild).toHaveBeenCalled());
    expect(onBuild.mock.calls[0]![0]).toMatchObject({ templateIds: [], auto: true });
  });

  it("does not let a demo user pick more than the demo has left", () => {
    renderView(data({ allowance: 1 }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("Как я нашёл клиентов") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("3 ошибки новичка") }));
    expect(screen.getByRole("alert")).toHaveTextContent(ru.reach.limit(1));
  });

  it("asks to upload a подложка in the shared block and has no examples in the tab", async () => {
    const { onBuild } = renderView(data(), undefined, []);
    expect(screen.getByText(ru.reach.backingEmpty)).toBeInTheDocument();
    expect(screen.queryByText(ru.upload.examplesTitle)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("3 ошибки новичка") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.build(1) }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.reach.needBacking);
    expect(onBuild).not.toHaveBeenCalled();
  });

  it("step 2: the подложка picked in the shared block is the default, another one can be chosen", async () => {
    const older = { ...backing, path: "u/2-b.mp4", name: "b.mp4" };
    const last = { ...backing, path: "u/3-c.mp4", name: "c.mp4" };
    const { onBuild, onBackingUsed } = renderView(data(), undefined, [last, older, backing], last);
    expect(screen.getByText(ru.reach.backingTitle)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: ru.reach.backingPick("c.mp4") })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: ru.reach.backingPick("b.mp4") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("3 ошибки новичка") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.build(1) }));
    await waitFor(() => expect(onBuild).toHaveBeenCalled());
    expect(onBuild.mock.calls[0]![0]).toMatchObject({ backing: { path: "u/2-b.mp4" } });
    await waitFor(() => expect(onBackingUsed).toHaveBeenCalledWith("u/2-b.mp4"));
  });

  it("step 3: own code word per reel and a caption for every reel", async () => {
    const { onBuild } = renderView(data());
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("Как я нашёл клиентов") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("3 ошибки новичка") }));
    fireEvent.click(screen.getByRole("button", { name: ru.codeWords.perReel }));
    fireEvent.change(screen.getByLabelText(ru.codeWords.forReel(2)), { target: { value: "чек" } });
    expect(screen.getAllByText(`${ru.reach.captionLabel}:`)).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: ru.reach.build(2) }));
    await waitFor(() => expect(onBuild).toHaveBeenCalled());
    const args = onBuild.mock.calls[0]![0];
    expect(args.perTemplate).toEqual([
      { templateId: "t1", codeWord: "ГАЙД", reward: "прайс-лист" },
      { templateId: "t2", codeWord: "ЧЕК", reward: "прайс-лист" },
    ]);
  });

  it("without a code word the caption falls back to the reel title", () => {
    renderView(data());
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("3 ошибки новичка") }));
    fireEvent.click(screen.getByRole("button", { name: ru.codeWords.none }));
    const li = screen.getByText(ru.reach.reelLabel(1, "3 ошибки новичка")).closest("li")!;
    expect(li).toHaveTextContent(`${ru.reach.captionLabel}: 3 ошибки новичка`);
  });

  it("the build button lives in a sticky bar at the bottom", () => {
    renderView(data());
    const bar = screen.getByRole("button", { name: ru.memes.cardButton }).parentElement!;
    expect(bar.className).toMatch(/sticky/);
    expect(bar.className).toMatch(/bottom-/);
  });

  it("without a subscription shows the library to watch, but no picking, auto-pick or build", async () => {
    const watch = vi.fn().mockResolvedValue("https://x/t1.mp4");
    const { onOpenPlan } = renderView(data({ active: false, allowance: 0 }), undefined, [backing], null, watch);
    expect(screen.getByText(ru.reach.lockedTitle)).toBeInTheDocument();
    expect(screen.getByText(ru.reach.lockedHint)).toBeInTheDocument();
    // Шаг 2 скрыт - заголовок базы без номера.
    expect(screen.getByRole("heading", { name: ru.reach.templatesTitleLocked })).toBeInTheDocument();
    expect(screen.queryByText(ru.reach.templatesTitle)).toBeNull();
    // Цена на плашке не рвётся: «₽/мес» в одной неразрывной группе.
    const price = screen.getByText((_, el) => el?.tagName === "SPAN" && /1\u00A0590/.test(el.textContent ?? "") && el.className.includes("whitespace-nowrap"));
    expect(price).toBeInTheDocument();
    expect(screen.queryByText(ru.reach.auto)).toBeNull();
    expect(screen.queryByRole("button", { name: ru.memes.cardButton })).toBeNull();
    expect(screen.queryByText(ru.reach.backingTitle)).toBeNull();
    expect(screen.queryByText(ru.reach.codeTitle)).toBeNull();
    expect(screen.queryByText(ru.reach.ownTitle)).toBeNull();
    // Ролик из базы можно посмотреть, но не выбрать.
    const tile = screen.getByRole("button", { name: ru.reach.watchTemplate("Как я нашёл клиентов") });
    expect(tile).not.toBeDisabled();
    expect(tile).not.toHaveAttribute("aria-pressed");
    // Одна плашка «Оформить подписку» вместо кнопки сборки - в потоке страницы, ничего не перекрывает.
    const subscribe = screen.getByRole("button", { name: /Оформить подписку/i });
    const bar = subscribe.closest("[role=region]")!.parentElement!;
    expect(bar).toHaveAttribute("data-sticky-cta");
    expect(bar).toHaveAttribute("data-placement", "inline");
    expect(bar.className).not.toMatch(/sticky|fixed/);
    fireEvent.click(subscribe);
    expect(onOpenPlan).toHaveBeenCalled();
    fireEvent.click(tile);
    await waitFor(() => expect(watch).toHaveBeenCalledWith("t1"));
  });

  it("with a subscription keeps picking and building, without the lock note", () => {
    renderView(data({ active: true, allowance: 10 }));
    expect(screen.queryByText(ru.reach.lockedTitle)).toBeNull();
    expect(screen.getByRole("heading", { name: ru.reach.templatesTitle })).toBeInTheDocument();
    expect(screen.getByText(ru.reach.auto)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.memes.cardButton })).not.toBeDisabled();
    expect(screen.queryByRole("button", { name: /Оформить подписку/i })).toBeNull();
  });

  it("shows an honest empty state and the own-reel upload when the library is empty", () => {
    renderView(data({ templates: [] }));
    expect(screen.getByText(ru.reach.emptyTitle)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.reach.ownOpen }));
    expect(screen.getByText(ru.reach.ownRights)).toBeInTheDocument();
    expect(screen.queryByText(ru.reach.libraryToggle)).toBeNull();
    expect(screen.getByRole("button", { name: ru.reach.ownSubmit })).toBeDisabled();
  });

  it("offers the library import only to the project owner, with a rights warning", () => {
    renderView(data({ templates: [], owner: true }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.ownOpen }));
    fireEvent.click(screen.getByLabelText(ru.reach.libraryToggle));
    expect(screen.getByText(ru.reach.libraryRights)).toBeInTheDocument();
  });

  it("reach copy uses «охватные ролики» and no long dash", () => {
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (typeof v === "function") strings.push(String((v as (a: unknown) => string)(2)));
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(ru.reach);
    walk(en.reach);
    walk(ru.studio.reachLead);
    for (const s of strings) expect(s).not.toMatch(/[\u2013\u2014]/);
    expect(ru.reach.title).toBe("Охватные ролики");
    expect(strings.join(" ")).not.toMatch(/мем/i);
  });
});
