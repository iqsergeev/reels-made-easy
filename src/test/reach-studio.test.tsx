import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn, createServerFn: () => ({}) }));
vi.mock("@/lib/reach-section.functions", () => ({
  getReachStudio: vi.fn(),
  createReachBatches: vi.fn(),
  startReachTemplateUpload: vi.fn(),
  finishReachTemplateUpload: vi.fn(),
  saveReachBacking: vi.fn(),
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
    backings: [backing],
    allowance: 3,
    active: false,
    inWork: 0,
    owner: false,
    ...patch,
  };
}

function renderView(
  d: ReachStudioData,
  onBuild = vi.fn().mockResolvedValue({ ok: true, count: 1 }),
  onDeleteBacking = vi.fn().mockResolvedValue({ ok: true }),
) {
  const onOpenPlan = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ReachStudioView
        data={d}
        ready={[]}
        codeWord="ГАЙД"
        codeWordMode="single"
        codeWordReward="прайс-лист"
        onBuild={onBuild}
        onUploadBacking={vi.fn()}
        onDeleteBacking={onDeleteBacking}
        onUploadTemplate={vi.fn()}
        onOpenCalendar={vi.fn()}
        onOpenPlan={onOpenPlan}
      />
    </LangProvider>,
  );
  return { onBuild, onOpenPlan, onDeleteBacking };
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
    expect(screen.getByText(ru.reach.demoLeft(3))).toBeInTheDocument();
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

  it("asks for a подложка and shows the examples when there is none", () => {
    renderView(data({ backings: [] }));
    expect(screen.getByText(ru.reach.backingNone)).toBeInTheDocument();
    expect(screen.getByText(ru.upload.examplesTitle)).toBeInTheDocument();
  });

  it("«Ваши подложки»: the last used one is selected by default and marked", async () => {
    const older = { ...backing, path: "u/2-b.mp4", name: "b.mp4", lastUsedAt: "2026-11-01T00:00:00Z" };
    const last = { ...backing, path: "u/3-c.mp4", name: "c.mp4", lastUsedAt: "2026-11-09T00:00:00Z" };
    const { onBuild } = renderView(data({ backings: [last, older, backing], backingLibrary: true }));
    expect(screen.getByText(ru.reach.backingTitle)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.reach.backingUse("c.mp4") })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText(ru.reach.backingLast)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: ru.reach.backingUse("b.mp4") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.selectTemplate("3 ошибки новичка") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.build(1) }));
    await waitFor(() => expect(onBuild).toHaveBeenCalled());
    expect(onBuild.mock.calls[0]![0]).toMatchObject({ backing: { path: "u/2-b.mp4" } });
  });

  it("deletes an own подложка after confirmation and selects the next one", async () => {
    const other = { ...backing, path: "u/2-b.mp4", name: "b.mp4" };
    const { onDeleteBacking } = renderView(data({ backings: [backing, other], backingLibrary: true }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.backingDelete("a.mp4") }));
    expect(onDeleteBacking).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: ru.reach.backingDeleteYes }));
    await waitFor(() => expect(onDeleteBacking).toHaveBeenCalledWith("u/1-a.mp4"));
    await waitFor(() => expect(screen.queryByRole("button", { name: ru.reach.backingUse("a.mp4") })).toBeNull());
    expect(screen.getByRole("button", { name: ru.reach.backingUse("b.mp4") })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps a подложка and shows the reason when deleting is refused", async () => {
    const refuse = vi.fn().mockResolvedValue({ ok: false, error: "Эта подложка сейчас в работе. Удалите её, когда ролик будет готов." });
    renderView(data({ backingLibrary: true }), undefined, refuse);
    fireEvent.click(screen.getByRole("button", { name: ru.reach.backingDelete("a.mp4") }));
    fireEvent.click(screen.getByRole("button", { name: ru.reach.backingDeleteYes }));
    expect(await screen.findByRole("alert")).toHaveTextContent("сейчас в работе");
    expect(screen.getByRole("button", { name: ru.reach.backingUse("a.mp4") })).toBeInTheDocument();
  });

  it("hides delete until the подложки library migration is applied", () => {
    renderView(data({ backingLibrary: false }));
    expect(screen.queryByRole("button", { name: ru.reach.backingDelete("a.mp4") })).toBeNull();
  });

  it("shows the paywall instead of building when the demo is used up", () => {
    renderView(data({ allowance: 0 }));
    expect(screen.getByText(ru.demoEnded.title)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.memes.cardButton })).toBeDisabled();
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
