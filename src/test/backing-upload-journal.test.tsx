import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
const api = vi.hoisted(() => ({
  getUserBackings: vi.fn(),
  saveReachBackings: vi.fn(),
  deleteReachBacking: vi.fn(),
  start: vi.fn(),
}));
vi.mock("@/lib/reach-section.functions", () => ({
  getUserBackings: api.getUserBackings,
  saveReachBackings: api.saveReachBackings,
  deleteReachBacking: api.deleteReachBacking,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) } },
}));
vi.mock("@/lib/resumable-upload", () => ({
  createVideoUpload: () => ({ start: api.start, abort: vi.fn() }),
}));
vi.mock("@/lib/backing-trim", () => ({
  prepareBackingFile: async (file: File) => ({ file, durationSec: 8, trimmed: false }),
  isShortBacking: () => false,
}));
vi.mock("@/lib/video-preview", () => ({
  captureVideoPoster: async () => null,
  probeVideoMetadata: async () => null,
}));
vi.mock("@/lib/use-backing-poster", () => ({ sendBackingPoster: vi.fn() }));

import { useBackingLibrary } from "@/components/cabinet/SharedBackings";
import { parseJournal, readJournal, splitJournal, journalSet, JOURNAL_TTL_MS } from "@/lib/backing-upload-journal";

const item = (path: string) => ({ path, name: `${path}.mov`, size: 10, contentType: "video/quicktime" });

beforeEach(() => {
  localStorage.clear();
  api.getUserBackings.mockResolvedValue({ library: true, backings: [] });
  api.saveReachBackings.mockResolvedValue({ ok: true, saved: true, count: 1 });
  api.start.mockResolvedValue(undefined);
  globalThis.URL.createObjectURL = () => "blob:x";
});
afterEach(() => vi.clearAllMocks());

describe("backing upload journal", () => {
  it("parses, drops broken and old entries, splits by state", () => {
    const now = Date.now();
    const raw = JSON.stringify([
      { ...item("u1/a"), state: "saving", at: now },
      { ...item("u1/b"), state: "uploading", at: now },
      { ...item("u1/c"), state: "saving", at: now - JOURNAL_TTL_MS - 1 },
      { path: 1 },
    ]);
    const list = parseJournal(raw, now);
    expect(list.map((e) => e.path)).toEqual(["u1/a", "u1/b"]);
    const { resave, interrupted } = splitJournal(list, new Set(["u1/x"]));
    expect(resave.map((e) => e.path)).toEqual(["u1/a"]);
    expect(interrupted.map((e) => e.path)).toEqual(["u1/b"]);
    expect(splitJournal(list, new Set(["u1/a", "u1/b"])).resave).toEqual([]);
    expect(parseJournal("not json")).toEqual([]);
  });

  it("after a reload: a file that reached storage but was not saved gets saved; a cut upload is reported", async () => {
    journalSet("u1", item("u1/saved-late"), "saving");
    journalSet("u1", item("u1/cut"), "uploading");
    const { result } = renderHook(() => useBackingLibrary(true));
    await waitFor(() => expect(api.saveReachBackings).toHaveBeenCalled());
    expect(api.saveReachBackings.mock.calls[0]![0].data.items.map((i: { path: string }) => i.path)).toEqual([
      "u1/saved-late",
    ]);
    await waitFor(() => expect(result.current.interrupted).toEqual(["u1/cut.mov"]));
    await waitFor(() => expect(readJournal("u1")).toEqual([]));
    // После дозаписи список перечитывается с сервера.
    await waitFor(() => expect(api.getUserBackings.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it("upload: journal is cleared only after the row is saved", async () => {
    const { result } = renderHook(() => useBackingLibrary(true));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    let resolveSave: (v: unknown) => void = () => {};
    api.saveReachBackings.mockImplementationOnce(() => new Promise((r) => (resolveSave = r)));
    const file = new File(["x"], "IMG_1.MOV", { type: "video/quicktime" });
    await act(async () => {
      await result.current.upload(file, () => {});
    });
    expect(readJournal("u1").map((e) => e.state)).toEqual(["saving"]);
    await act(async () => resolveSave({ ok: true, saved: true, count: 1 }));
    await waitFor(() => expect(readJournal("u1")).toEqual([]));
  });

  it("upload failed in storage: nothing left in the journal", async () => {
    api.start.mockRejectedValueOnce(new Error("network"));
    const { result } = renderHook(() => useBackingLibrary(true));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const file = new File(["x"], "IMG_2.MOV", { type: "video/quicktime" });
    await act(async () => {
      await result.current.upload(file, () => {}).catch(() => undefined);
    });
    expect(readJournal("u1")).toEqual([]);
  });
});
