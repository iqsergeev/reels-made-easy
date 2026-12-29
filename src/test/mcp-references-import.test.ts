import { Blob as NodeBlob } from "node:buffer";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { contentModel } from "@/lib/content-models";
import { buildKieTask, type KieRefs } from "@/lib/kie-client.server";
import { mcpMediaModels } from "@/lib/mcp-media";
import {
  MCP_REFS_PARAM,
  modelsSupporting,
  planReferences,
  readAcceptedRefs,
  sniffMedia,
  splitBudget,
  type ResolvedRef,
} from "@/lib/mcp-references";
import {
  createUploadLink,
  findSource,
  prepareMcpReferences,
  probeMedia,
  storeUpload,
} from "@/lib/mcp-references.server";
import {
  importReelForMcp,
  importReelId,
  realImportReelDeps,
  type ImportReelDeps,
  type ImportedState,
  type McpImportReelArgs,
} from "@/lib/mcp-import-reel";
import { handleMcpRequest, __setMcpMediaRunner, __setMcpRefsPreparer } from "@/lib/mcp.server";
import { oauthScopes } from "@/lib/mcp-scopes";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  files: new Map<string, Uint8Array>(),
  publish: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const val = (r: Row, c: string) => {
    if (c.startsWith("reel_batches."))
      return (h.tables["reel_batches"] ?? []).find((b) => b["id"] === r["batch_id"])?.[c.slice(13)];
    return r[c];
  };
  const from = (t: string) => {
    const f: ((r: Row) => boolean)[] = [];
    let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: Row = {};
    let single = false;
    const run = () => {
      const rows = (h.tables[t] ??= []);
      if (op === "insert") {
        if (payload["id"] && rows.some((r) => r["id"] === payload["id"]))
          return { data: null, error: { code: "23505", message: "dup" } };
        rows.push({ ...payload });
        return { data: [payload], error: null };
      }
      if (op === "upsert") {
        const hit = rows.find(
          (r) =>
            r["output_id"] === payload["output_id"] && r["account_id"] === payload["account_id"],
        );
        if (hit) Object.assign(hit, payload);
        else rows.push({ ...payload });
        return { data: [payload], error: null };
      }
      const hit = rows.filter((r) => f.every((x) => x(r)));
      if (op === "update") hit.forEach((r) => Object.assign(r, payload));
      if (op === "delete") h.tables[t] = rows.filter((r) => !hit.includes(r));
      return { data: single ? (hit[0] ?? null) : hit, error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (p: Row) => ((op = "insert"), (payload = p), q),
      update: (p: Row) => ((op = "update"), (payload = p), q),
      upsert: (p: Row) => ((op = "upsert"), (payload = p), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => (f.push((r) => val(r, c) === v), q),
      neq: (c: string, v: unknown) => (f.push((r) => val(r, c) !== v), q),
      in: (c: string, v: unknown[]) => (f.push((r) => v.includes(val(r, c))), q),
      not: (c: string, _o: string, v: unknown) => (f.push((r) => (val(r, c) ?? null) !== v), q),
      gte: (c: string, v: string) => (
        f.push((r) => Date.parse(String(val(r, c))) >= Date.parse(v)),
        q
      ),
      lt: (c: string, v: string) => (
        f.push((r) => Date.parse(String(val(r, c))) < Date.parse(v)),
        q
      ),
      order: () => q,
      limit: () => q,
      range: () => q,
      maybeSingle: async () => ((single = true), run()),
      then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(a, b),
    };
    return q;
  };
  const bucket = (b: string) => ({
    upload: async (p: string, d: Uint8Array | Blob) => {
      const bytes = d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d;
      h.files.set(b + "/" + p, bytes);
      return { data: { path: p }, error: null };
    },
    download: async (p: string) => {
      const d = h.files.get(b + "/" + p);
      return d
        ? { data: new Blob([d as BlobPart]), error: null }
        : { data: null, error: { message: "no" } };
    },
    info: async (p: string) => {
      const d = h.files.get(b + "/" + p);
      return d
        ? { data: { size: d.byteLength }, error: null }
        : { data: null, error: { message: "no" } };
    },
    remove: async (ps: string[]) => (
      ps.forEach((p) => h.files.delete(b + "/" + p)),
      { data: [], error: null }
    ),
    createSignedUploadUrl: async (p: string) => ({
      data: {
        signedUrl:
          "https://api.example.com/storage/v1/object/upload/sign/" + b + "/" + p + "?token=t",
      },
      error: null,
    }),
    createSignedUrl: async (p: string) => ({
      data: { signedUrl: "https://cdn.example.com/" + p },
      error: null,
    }),
    createSignedUrls: async () => ({ data: [], error: null }),
  });
  return {
    supabaseAdmin: {
      from,
      storage: { from: bucket },
      rpc: async () => ({ data: null, error: null }),
    },
  };
});

vi.mock("@/lib/cabinet.functions", async (orig) => ({
  ...(await orig<typeof import("@/lib/cabinet.functions")>()),
  publishOutputsFor: (d: unknown, c: unknown) => h.publish(d, c),
}));

const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const IMG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const AV = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const AVF = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

let dir = "";
let png: Uint8Array;
let mp4: Uint8Array;
let silent: Uint8Array;
let long: Uint8Array;

function make(name: string, args: string[]) {
  const out = join(dir, name);
  execFileSync("ffmpeg", ["-y", "-v", "error", ...args, out]);
  return new Uint8Array(readFileSync(out));
}
const clip = (name: string, sec: number, sound: boolean) =>
  make(name, [
    "-f",
    "lavfi",
    "-i",
    "testsrc=size=96x160:rate=10:duration=" + sec,
    ...(sound ? ["-f", "lavfi", "-i", "sine=frequency=440:duration=" + sec, "-c:a", "aac"] : []),
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
  ]);

beforeAll(() => {
  vi.stubGlobal("Blob", NodeBlob);
  dir = mkdtempSync(join(tmpdir(), "mcp-ref-test-"));
  png = make("a.png", ["-f", "lavfi", "-i", "color=red:size=32x32", "-frames:v", "1"]);
  mp4 = clip("a.mp4", 4, true);
  silent = clip("s.mp4", 3, false);
  long = clip("l.mp4", 20, true);
});
afterAll(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  h.files.clear();
  h.publish.mockReset();
  h.tables = {
    generated_content: [
      { id: IMG, user_id: U, kind: "image", status: "ready", file_path: U + "/i.png" },
      { id: VID, user_id: U, kind: "video", status: "ready", file_path: U + "/v.mp4" },
    ],
    user_avatars: [{ id: AV, user_id: U, name: "Аврора", description: "рыжие волосы", traits: "" }],
    user_avatar_files: [
      {
        id: AVF,
        avatar_id: AV,
        user_id: U,
        kind: "video",
        path: U + "/avatars/p.mp4",
        position: 0,
      },
    ],
    profiles: [
      {
        user_id: U,
        subscription_status: "active",
        subscription_expires_at: "2099-01-01T00:00:00Z",
      },
    ],
  };
  h.files.set("generated-content/" + U + "/i.png", png);
  h.files.set("generated-content/" + U + "/v.mp4", mp4);
  h.files.set("chat-attachments/" + U + "/avatars/p.mp4", mp4);
});
afterEach(() => {
  __setMcpMediaRunner(null);
  __setMcpRefsPreparer(null);
});

const ref = (type: ResolvedRef["type"], role: ResolvedRef["role"] = "reference"): ResolvedRef => ({
  id: "r-" + type,
  type,
  role,
  source: "content",
  bucket: "chat-attachments",
  path: U + "/x",
});

describe("правила референсов", () => {
  it("неподдерживаемый референс - явная ошибка до списания", () => {
    const r = planReferences(contentModel("google-omni-flash"), [ref("video")]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain("не поддерживает референс типа «видео»");
      expect(r.error).toContain("Кредиты не списаны");
      expect(r.error).toContain("Happy One");
    }
    expect(planReferences(contentModel("nano-banana-pro"), [ref("audio")]).ok).toBe(false);
    expect(planReferences(contentModel("seedance-2-pro"), [ref("audio")]).ok).toBe(false);
  });

  it("видеопаспорт даёт видео и извлечённый голос", () => {
    const r = planReferences(contentModel("happywan"), [ref("video", "passport")]);
    expect(r.ok && r.plan.map((p) => [p.slot, p.extractAudio])).toEqual([
      ["videoRefs", false],
      ["audioRefs", true],
    ]);
  });

  it("каждая модель с видео и голосом реально передаёт оба референса", () => {
    const names = modelsSupporting("video").filter((n) => modelsSupporting("audio").includes(n));
    expect(names).toEqual(
      expect.arrayContaining([
        "Happy One",
        "Happy One Prime",
        "Muse Video 2.0",
        "Seedance 2.5",
        "Seedance 2.6",
      ]),
    );
    for (const m of mcpMediaModels()) {
      if (!m.slots.includes("videoRefs")) continue;
      const built = buildKieTask({
        model: m.id,
        prompt: "тест",
        aspect: "9:16",
        params: { _reference_only: true },
        refs: { videoRefs: ["https://x/v.mp4"], audioRefs: ["https://x/a.mp3"] },
      });
      expect(built.ok).toBe(true);
      const text = JSON.stringify(built.ok ? built.body : {});
      expect(text).toContain("https://x/v.mp4");
      expect(text).toContain("https://x/a.mp3");
      if (m.id === "happywan" && built.ok)
        expect(built.body.input["reference_task_type"]).toBe("reference");
    }
  });

  it("делит бюджет длины", () => {
    const s = splitBudget([3, 40, 40], 30);
    expect(s[0]).toBe(3);
    expect(s.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(30);
  });
});

describe("подготовка референсов", () => {
  it("фото и видеопаспорт из «Моего контента»", async () => {
    const r = await prepareMcpReferences(U, contentModel("happywan"), [
      IMG,
      { id: VID, role: "passport" },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.refs.accepted.map((a) => [a.id, a.type, a.status, a.tag])).toEqual([
      [IMG, "image", "accepted", "Image1"],
      [VID, "video", "accepted", "Video1"],
      [VID, "audio", "accepted", "Audio1"],
    ]);
    expect(r.refs.accepted[2]!.extractedFrom).toBe(VID);
    const audio = r.refs.params["ref_audioRefs"]![0]!.replace("storage://", "");
    expect(sniffMedia(h.files.get(audio)!)?.ext).toBe("mp3");
  });

  it("чужой файл не находится", async () => {
    expect(await findSource(OTHER, IMG)).toBeNull();
    expect(await findSource(OTHER, AVF)).toBeNull();
    const r = await prepareMcpReferences(OTHER, contentModel("happywan"), [AV]);
    expect(r.ok).toBe(false);
  });

  it("аватар и его файл по id, голос из видео подключается сам", async () => {
    for (const id of [AV, AVF]) {
      const r = await prepareMcpReferences(U, contentModel("seedance-2-5"), [id]);
      expect(r.ok && r.refs.accepted.map((a) => [a.id, a.type, a.source])).toEqual([
        [AVF, "video", "avatar"],
        [AVF, "audio", "avatar"],
      ]);
    }
    const only = await prepareMcpReferences(U, contentModel("seedance-2-5"), [
      { id: AVF, role: "reference" },
    ]);
    expect(only.ok && only.refs.accepted.map((a) => a.type)).toEqual(["video"]);
    h.files.set("chat-attachments/" + U + "/avatars/p.mp4", silent);
    const mute = await prepareMcpReferences(U, contentModel("happywan"), [AV]);
    expect(mute.ok && mute.refs.accepted.map((a) => a.type)).toEqual(["video"]);
  });

  it("загрузка base64 и ссылка для большого файла", async () => {
    const b64 = Buffer.from(png).toString("base64");
    const r = await prepareMcpReferences(U, contentModel("nano-banana-pro"), [{ fileBase64: b64 }]);
    expect(r.ok && r.refs.params["ref_refs"]).toHaveLength(1);
    const a = await storeUpload(U, png);
    const b = await storeUpload(U, png);
    expect(a.ok && b.ok && a.id === b.id).toBe(true);
    const link = await createUploadLink(U, "passport.mp4");
    expect(link.ok && link.uploadUrl.startsWith("https://xreels.one/storage/v1/")).toBe(true);
    if (link.ok) expect(await findSource(U, link.id)).toBeNull();
  });

  it("длинное видео ужимается под лимит модели", async () => {
    h.files.set("generated-content/" + U + "/v.mp4", long);
    const r = await prepareMcpReferences(U, contentModel("seedance-2-pro"), [
      { id: VID, role: "passport" },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const v = await probeMedia(
      h.files.get(r.refs.params["ref_videoRefs"]![0]!.replace("storage://", ""))!,
    );
    expect(v!.duration).toBeLessThan(15);
    const a = await probeMedia(
      h.files.get(r.refs.params["ref_audioRefs"]![0]!.replace("storage://", ""))!,
    );
    expect(a!.duration).toBeLessThanOrEqual(15);
    expect(r.refs.accepted[0]!.note).toContain("4 отрезка");
  }, 60_000);

  it("паспорт без звука - ошибка", async () => {
    h.files.set("generated-content/" + U + "/v.mp4", silent);
    const r = await prepareMcpReferences(U, contentModel("happywan"), [
      { id: VID, role: "passport" },
    ]);
    expect(!r.ok && r.error).toContain("нет звуковой дорожки");
  });
});

async function tool(name: string, args: unknown) {
  const res = await handleMcpRequest(
    new Request("https://xreels.one/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer xr_test" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
    {
      auth: async () => ({
        ok: true as const,
        userId: U,
        scopes: oauthScopes(),
        actionsEnabled: true,
      }),
      scope: async (userId) => ({ supabase: {} as never, userId }),
    },
  );
  return ((await res.json()) as { result: { isError?: boolean; content: { text: string }[] } })
    .result;
}

describe("generate_media и get_media_status с референсами", () => {
  it("ошибка референса не запускает генерацию", async () => {
    const runner = vi.fn();
    __setMcpMediaRunner(runner as never);
    __setMcpRefsPreparer(prepareMcpReferences);
    const r = await tool("generate_media", {
      prompt: "кот",
      model: "Google Omni Flash",
      references: [VID],
    });
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toContain("Кредиты не списаны");
    expect(runner).not.toHaveBeenCalled();
  });

  it("передаёт референсы и возвращает их в обоих ответах", async () => {
    let saved: Record<string, unknown> = {};
    const runner = vi.fn(async (d: { params: Record<string, unknown>; prompt: string }) => {
      saved = d.params;
      const item = { id: VID, status: "processing" };
      return { ok: true as const, item, items: [item], stub: false, creditsBalance: 10 };
    });
    __setMcpMediaRunner(runner as never);
    __setMcpRefsPreparer(prepareMcpReferences);
    const r = await tool("generate_media", {
      prompt: "идёт по улице",
      type: "video",
      references: [AV],
    });
    expect(r.isError).toBeFalsy();
    const out = JSON.parse(r.content[0]!.text) as {
      references: { id: string; type: string; status: string }[];
    };
    expect(out.references.map((x) => [x.id, x.type, x.status])).toEqual([
      [AVF, "video", "accepted"],
      [AVF, "audio", "accepted"],
    ]);
    const prompt = runner.mock.calls[0]![0].prompt;
    expect(prompt).toContain("Video1");
    expect(prompt).toContain("Аврора");
    expect(saved["_reference_only"]).toBe(true);
    expect(readAcceptedRefs(saved)).toHaveLength(2);
    const refs: KieRefs = { videoRefs: ["https://x/v.mp4"], audioRefs: ["https://x/a.mp3"] };
    expect(
      buildKieTask({ model: "happywan", prompt, aspect: "9:16", params: saved, refs }).ok,
    ).toBe(true);

    Object.assign(h.tables["generated_content"]![1]!, {
      model: "happywan",
      prompt,
      params: { [MCP_REFS_PARAM]: saved[MCP_REFS_PARAM] },
      created_at: "2026-12-29T00:00:00Z",
    });
    const s = await tool("get_media_status", { id: VID });
    expect(s.isError).toBeFalsy();
    expect(s.content[0]!.text).toContain(AVF);
    expect(s.content[0]!.text).toContain('"references"');
  });
});

describe("import_reel", () => {
  const NOW = Date.parse("2026-12-29T15:00:00Z");
  const args: McpImportReelArgs = {
    mediaId: VID,
    account: "@avrora.content",
    reelsMode: "trial",
    caption: "Описание",
    date: "2026-12-30",
    time: "15:00",
  };
  const accounts = [
    { id: "acc1", platform: "instagram", username: "avrora.content", covered: true },
    { id: "acc2", platform: "instagram", username: "other", covered: true },
  ];

  function fake(opts: { confirm?: boolean; taken?: boolean } = {}) {
    const store = new Map<string, ImportedState>();
    const deps: ImportReelDeps = {
      hasSubscription: async () => true,
      loadAccounts: async () => ({ hasKey: true, accounts }),
      loadMedia: async () => ({ bytes: mp4 }),
      isMp4: async () => true,
      loadState: async (_u, id) => store.get(id) ?? null,
      slotTaken: async () => opts.taken === true,
      create: vi.fn(async (p) => {
        store.set(p.id, {
          id: p.id,
          batchId: "b",
          scheduledFor: p.at,
          publishStatus: "none",
          mode: p.reelsMode,
          accountId: p.accountId,
          taskId: null,
          postUrl: null,
          error: null,
        });
        return "ok" as const;
      }),
      requeue: vi.fn(async (p) => {
        Object.assign(store.get(p.id)!, {
          scheduledFor: p.at,
          publishStatus: "none",
          mode: p.reelsMode,
        });
        return true;
      }),
      publish: vi.fn(async (_u, s) => {
        if (opts.confirm === false) return { ok: true };
        Object.assign(store.get(s.id)!, { publishStatus: "scheduled", taskId: "task-1" });
        return { ok: true };
      }),
      nowMs: () => NOW,
    };
    return { deps, store };
  }

  it("ставит на явный аккаунт и повторно не создаёт дубль", async () => {
    const { deps } = fake();
    const a = await importReelForMcp(U, args, deps);
    expect(a.ok && a.payload).toMatchObject({
      confirmed: true,
      duplicate: false,
      status: "scheduled",
      accountId: "acc1",
      taskId: "task-1",
      reelsMode: "trial",
    });
    const b = await importReelForMcp(U, { ...args, time: "16:00" }, deps);
    expect(b.ok && b.payload["duplicate"]).toBe(true);
    expect(deps.create).toHaveBeenCalledTimes(1);
    expect(deps.publish).toHaveBeenCalledTimes(1);
    expect(importReelId(U, "acc2", mp4)).not.toBe(importReelId(U, "acc1", mp4));
  });

  it("занятое время отклоняется", async () => {
    const { deps } = fake({ taken: true });
    const r = await importReelForMcp(U, args, deps);
    expect(!r.ok && r.text).toContain("занято");
    expect(deps.create).not.toHaveBeenCalled();
  });

  it("без задания публикации статус не подтверждается", async () => {
    const { deps } = fake({ confirm: false });
    const r = await importReelForMcp(U, args, deps);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.text).toContain('"confirmed":false');
    await importReelForMcp(U, args, deps);
    expect(deps.create).toHaveBeenCalledTimes(1);
    expect(deps.requeue).toHaveBeenCalledTimes(1);
  });

  it("нужны явные account и reelsMode", async () => {
    const r = await tool("import_reel", {
      mediaId: VID,
      caption: "x",
      date: "2026-12-30",
      time: "15:00",
    });
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toContain("account");
    expect(r.content[0]!.text).toContain("reelsMode");
  });

  it("реальные зависимости сохраняют ролик и публикуют только на выбранный аккаунт", async () => {
    const real = await realImportReelDeps();
    h.publish.mockImplementation(async (d: { outputIds: string[]; accountIds: string[] }) => {
      const out = h.tables["reel_batch_outputs"]!.find((o) => o["id"] === d.outputIds[0])!;
      Object.assign(out, { publish_status: "scheduled", zernio_post_id: "task-9" });
      const pub = h.tables["reel_output_publications"]!.find((p) => p["output_id"] === out["id"])!;
      Object.assign(pub, { status: "scheduled", zernio_post_id: "task-9" });
      return { ok: true, published: 1, failed: 0 };
    });
    const deps: ImportReelDeps = {
      ...real,
      hasSubscription: async () => true,
      loadAccounts: async () => ({ hasKey: true, accounts }),
      nowMs: () => NOW,
    };
    const r = await importReelForMcp(U, { ...args, reelsMode: "feed" }, deps);
    expect(r.ok && r.payload).toMatchObject({
      confirmed: true,
      taskId: "task-9",
      accountId: "acc1",
      reelsMode: "feed",
    });
    const [input, ctx] = h.publish.mock.calls[0] as [Record<string, unknown>, { userId: string }];
    expect(input).toMatchObject({
      mode: "schedule",
      accountIds: ["acc1"],
      platforms: ["instagram"],
    });
    expect(ctx.userId).toBe(U);
    expect(h.tables["reel_batches"]![0]!["kind"]).toBe("cuts");
    expect(String(h.tables["reel_batch_outputs"]![0]!["object_path"])).toMatch(/\/ready\/.+\.mp4$/);

    h.files.set("generated-content/" + U + "/v.mp4", silent);
    const clash = await importReelForMcp(U, args, deps);
    expect(!clash.ok && clash.text).toContain("занято");
    const other = await importReelForMcp(U, { ...args, account: "other" }, deps);
    expect(other.ok && other.payload["accountId"]).toBe("acc2");
  }, 60_000);
});
