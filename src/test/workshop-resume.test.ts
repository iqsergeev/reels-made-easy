import { describe, expect, it } from "vitest";
import {
  WORKSHOP_BUILDING_NO_BATCH_MS,
  WORKSHOP_PROCESSING_STALE_MS,
  WORKSHOP_REQUEST_STALE_MS,
  failedDrafts,
  isStaleBuildingWithoutBatch,
  isStaleProcessing,
  isStaleRequest,
  resumableDraftIds,
} from "@/lib/workshop-resume";
import { draftFromRow, type WorkshopDraft } from "@/lib/workshop-drafts";
import { workshopReels } from "@/lib/workshop-stages";

const NOW = Date.parse("2026-12-11T10:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const draft = (p: Partial<WorkshopDraft> = {}): WorkshopDraft => ({
  id: "d1",
  path: "u/a.mp4",
  name: "a.mp4",
  size: 1,
  contentType: "video/mp4",
  hookText: "Хук",
  caption: "",
  codeWord: "",
  reward: "",
  status: "draft",
  batchId: null,
  failed: false,
  builtAt: null,
  createdAt: ago(60_000),
  autofillPending: false,
  ...p,
});

describe("сборка «Цеха» переживает перезагрузку", () => {
  it("помнит «нажато Собрать» из базы (build_requested_at)", () => {
    const row = {
      id: "d1",
      object_path: "u/a.mp4",
      file_name: "a.mp4",
      file_size: 1,
      content_type: "video/mp4",
      hook_text: "Хук",
      caption: "",
      code_word: "",
      code_word_reward: "",
      status: "draft",
      batch_id: null,
      last_error: null,
      built_at: null,
      created_at: ago(1000),
    };
    expect(draftFromRow({ ...row, build_requested_at: ago(500) }).buildRequested).toBe(true);
    expect(draftFromRow({ ...row, build_requested_at: null }).buildRequested).toBe(false);
    // До миграции 0082 поля нет - ведём себя как раньше.
    expect(draftFromRow(row).buildRequested).toBe(false);
    // Заготовку уже взяли в сборку - пометка не нужна.
    expect(draftFromRow({ ...row, status: "building", build_requested_at: ago(500) }).buildRequested).toBe(
      false,
    );
  });

  it("находит заготовки, которые надо довезти до сборки после перезагрузки", () => {
    const list = [
      draft({ id: "a", buildRequested: true }),
      draft({ id: "b", buildRequested: true, hookText: "" }),
      draft({ id: "c" }),
      draft({ id: "d", buildRequested: true, status: "building", batchId: "b1" }),
    ];
    expect(resumableDraftIds(list)).toEqual(["a"]);
  });

  it("«Производится» видно сразу после перезагрузки: пишутся описания, партии ещё нет", () => {
    const reels = workshopReels({
      drafts: [draft({ id: "a", buildRequested: true }), draft({ id: "x" })],
      batches: [],
      items: [],
      nowMs: NOW,
    });
    expect(reels).toHaveLength(1);
    expect(reels[0]).toMatchObject({ stage: "producing", step: "writing" });
  });

  it("сбой остаётся карточкой с «Собрать заново», а не пропадает", () => {
    const list = [
      draft({ id: "f", failed: true }),
      draft({ id: "g", failed: true, hookText: "" }),
      draft({ id: "h", failed: true, buildRequested: true }),
      draft({ id: "i" }),
    ];
    expect(failedDrafts(list).map((x) => x.id)).toEqual(["f"]);
  });

  it("сроки: монтаж, просьба «Собрать», сборка без партии", () => {
    expect(isStaleProcessing(ago(WORKSHOP_PROCESSING_STALE_MS + 1000), NOW)).toBe(true);
    expect(isStaleProcessing(ago(WORKSHOP_PROCESSING_STALE_MS - 60_000), NOW)).toBe(false);
    // Нет отметки времени (до 0082) - ничего не трогаем.
    expect(isStaleProcessing(null, NOW)).toBe(false);
    expect(isStaleRequest(ago(WORKSHOP_REQUEST_STALE_MS + 1000), NOW)).toBe(true);
    expect(isStaleRequest(ago(60_000), NOW)).toBe(false);
    expect(isStaleBuildingWithoutBatch(ago(WORKSHOP_BUILDING_NO_BATCH_MS + 1000), ago(1e7), NOW)).toBe(true);
    expect(isStaleBuildingWithoutBatch(ago(10_000), ago(1e7), NOW)).toBe(false);
    expect(isStaleBuildingWithoutBatch(null, ago(WORKSHOP_BUILDING_NO_BATCH_MS + 1000), NOW)).toBe(true);
  });
});
