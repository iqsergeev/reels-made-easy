import { afterEach, describe, expect, it, vi } from "vitest";
import {
  handleMcpRequest,
  toolList,
  __setMcpMediaRunner,
  ACTIONS_OFF_TEXT,
} from "@/lib/mcp.server";
import { oauthScopes, type McpScopes } from "@/lib/mcp-scopes";
import { buildMcpMediaRequest, resolveMcpModel } from "@/lib/mcp-media";
import { contentCost, contentModel } from "@/lib/content-models";
import { runLiveContentGeneration } from "@/lib/content.functions";
import {
  resolveScheduleMoment,
  pickInstagramAccount,
  scheduleCarouselForMcp,
  zonedToIso,
  type McpScheduleDeps,
} from "@/lib/mcp-carousel";

const scope = async (userId: string) => ({ supabase: {} as never, userId });
const post = (body: unknown) =>
  new Request("https://xreels.one/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer xr_test" },
    body: JSON.stringify(body),
  });
const call = (name: string, args: unknown = {}) =>
  post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
type Rpc = {
  result: {
    isError?: boolean;
    content: { text: string }[];
    tools?: { name: string; description: string }[];
  };
};
const body = async (res: Response) => (await res.json()) as Rpc;

const oauthAuth =
  (actionsEnabled = true) =>
  async () => ({ ok: true as const, userId: "admin-1", scopes: oauthScopes(), actionsEnabled });

afterEach(() => __setMcpMediaRunner(null));

describe("generate_media через MCP", () => {
  it("OAuth-ключ получает запись в «Мой контент» и «Медиаплан», generate_media не помечен выключенным", async () => {
    const s = oauthScopes();
    expect(s.content).toEqual({ read: true, write: true });
    expect(s.plan).toEqual({ read: true, write: true });
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), {
      auth: oauthAuth(),
      scope,
    });
    const tools = (await body(res)).result.tools!;
    const gen = tools.find((t) => t.name === "generate_media")!;
    expect(gen).toBeTruthy();
    expect(gen.description).not.toContain("выключен");
    expect(gen.description).toContain("Happy One");
    expect(tools.map((t) => t.name)).toContain("schedule_carousel");
    expect(tools.map((t) => t.name)).toContain("get_media_status");
    expect(toolList(s, true).find((t) => t.name === "generate_media")!.description).not.toContain(
      "Пока выключено",
    );
  });

  it("Happy One: запускает ту же генерацию, что кабинет, и возвращает id, статус и списанные кредиты", async () => {
    const runner = vi.fn(async () => ({
      ok: true as const,
      item: { id: "11111111-1111-4111-8111-111111111111", status: "processing" },
      items: [{ id: "11111111-1111-4111-8111-111111111111", status: "processing" }],
      stub: false,
      creditsBalance: 500,
    }));
    __setMcpMediaRunner(runner as never);
    const res = await handleMcpRequest(
      call("generate_media", {
        prompt: "кот на скейте",
        type: "video",
        model: "Happy One",
        duration: 6,
        aspect: "9:16",
      }),
      { auth: oauthAuth(), scope },
    );
    const b = await body(res);
    expect(b.result.isError).toBeFalsy();
    const out = JSON.parse(b.result.content[0]!.text) as {
      id: string;
      model: string;
      credits: { charged: number; balance: number };
    };
    expect(out.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(out.model).toBe("Happy One");
    expect(out.credits.charged).toBe(contentCost(contentModel("happywan"), { duration: 6 }));
    expect(out.credits.balance).toBe(500);
    expect(runner).toHaveBeenCalledTimes(1);
    const [data, ctx] = runner.mock.calls[0] as unknown as [
      { model: string; params: Record<string, unknown> },
      { userId: string },
    ];
    expect(data.model).toBe("happywan");
    expect(data.params["duration"]).toBe(6);
    expect(ctx.userId).toBe("admin-1");
  });

  it("без права записи в «Мой контент» - отказ, генерация не запускается", async () => {
    const runner = vi.fn();
    __setMcpMediaRunner(runner as never);
    const scopes: McpScopes = { ...oauthScopes(), content: { read: true, write: false } };
    const res = await handleMcpRequest(call("generate_media", { prompt: "кот" }), {
      auth: async () => ({ ok: true as const, userId: "u1", scopes, actionsEnabled: true }),
      scope,
    });
    const b = await body(res);
    expect(b.result.isError).toBe(true);
    expect(b.result.content[0]!.text).toContain("нет права на запись");
    expect(b.result.content[0]!.text).toContain("«Мой контент»");
    expect(runner).not.toHaveBeenCalled();
  });

  it("без переключателя «Действия» - отказ", async () => {
    const runner = vi.fn();
    __setMcpMediaRunner(runner as never);
    const res = await handleMcpRequest(call("generate_media", { prompt: "кот" }), {
      auth: oauthAuth(false),
      scope,
    });
    expect((await body(res)).result.content[0]!.text).toBe(ACTIONS_OFF_TEXT);
    expect(runner).not.toHaveBeenCalled();
  });

  it("валидация параметров: неизвестная модель, неверный формат, длительность вне диапазона, пустой промпт", async () => {
    const runner = vi.fn();
    __setMcpMediaRunner(runner as never);
    const cases: [unknown, string][] = [
      [{ prompt: "кот", model: "Несуществующая" }, "Не знаю модель"],
      [{ prompt: "кот", type: "image", aspect: "21:9" }, "не подходит"],
      [{ prompt: "кот", type: "video", duration: 90 }, "duration"],
      [{ prompt: "кот", type: "image", model: "Happy One" }, "делает видео"],
      [{ prompt: "кот", type: "image", duration: 5 }, "только для видео"],
      [{}, "Неверные параметры"],
      [{ prompt: "кот", model: "kling-avatar" }, "недоступна"],
    ];
    for (const [args, text] of cases) {
      const res = await handleMcpRequest(call("generate_media", args), {
        auth: oauthAuth(),
        scope,
      });
      const b = await body(res);
      expect(b.result.isError, JSON.stringify(args)).toBe(true);
      expect(b.result.content[0]!.text, JSON.stringify(args)).toContain(text);
    }
    expect(runner).not.toHaveBeenCalled();
  });

  it("отказ по кредитам и подписке - понятный текст", async () => {
    __setMcpMediaRunner((async () => ({
      ok: false as const,
      error: "insufficient_credits",
      cost: 40,
    })) as never);
    let b = await body(
      await handleMcpRequest(call("generate_media", { prompt: "кот" }), {
        auth: oauthAuth(),
        scope,
      }),
    );
    expect(b.result.isError).toBe(true);
    expect(b.result.content[0]!.text).toContain("Кредитов не хватает: нужно 40");
    __setMcpMediaRunner((async () => ({ ok: false as const, error: "subscription" })) as never);
    b = await body(
      await handleMcpRequest(call("generate_media", { prompt: "кот" }), {
        auth: oauthAuth(),
        scope,
      }),
    );
    expect(b.result.content[0]!.text).toContain("по подписке");
  });

  it("разбор моделей: Happy One, happywan, Nano Banana Pro, Seedance; значения по умолчанию", () => {
    expect(resolveMcpModel("Happy One")!.id).toBe("happywan");
    expect(resolveMcpModel("happywan")!.id).toBe("happywan");
    expect(resolveMcpModel("Happy One Prime")!.id).toBe("happywan-prime");
    expect(resolveMcpModel("Nano Banana Pro")!.id).toBe("nano-banana-pro");
    expect(resolveMcpModel("Seedance 2.5")!.id).toBe("seedance-2-5");
    const img = buildMcpMediaRequest({ prompt: "кот" });
    expect(img.ok && img.req.model.id).toBe("nano-banana-pro");
    const vid = buildMcpMediaRequest({ prompt: "кот", type: "video" });
    expect(vid.ok && vid.req.model.id).toBe("happywan");
    const two = buildMcpMediaRequest({ prompt: "кот", type: "image", count: 3 });
    expect(two.ok && two.req.count).toBe(3);
  });

  it("кредиты списываются и у админа: общий запуск генерации всегда делает debit до создания задачи", async () => {
    const debit = vi.fn(async () => ({ ok: true as const, balance: 60 }));
    const res = await runLiveContentGeneration(
      {
        userId: "admin-1",
        model: contentModel("happywan"),
        prompt: "кот",
        aspect: "9:16",
        params: { duration: 6 },
        want: 1,
      },
      {
        debit,
        refund: vi.fn(async () => ({ ok: true as const, balance: 100 })),
        createTask: vi.fn(async () => ({ ok: true as const, taskId: "t1" })),
        insertRow: vi.fn(async (row) => ({
          data: {
            id: "g1",
            kind: row.kind,
            model: row.model,
            prompt: row.prompt,
            params: row.params,
            status: row.status,
            file_path: null,
            aspect: row.aspect,
            hidden: false,
            created_at: "2026-12-25T10:00:00.000Z",
            task_id: row.task_id,
          } as never,
          error: null,
        })),
        poll: vi.fn(),
      },
    );
    expect(res.ok).toBe(true);
    expect(debit).toHaveBeenCalledWith(
      "admin-1",
      contentCost(contentModel("happywan"), { duration: 6 }),
      expect.stringContaining("content:happywan"),
    );
  });
});

describe("schedule_carousel через MCP", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  const accounts = [
    { id: "acc-avrora", platform: "instagram", username: "avrora", covered: true },
    { id: "acc-masyana", platform: "instagram", username: "masyana.world", covered: false },
    { id: "acc-tt", platform: "tiktok", username: "avrora", covered: true },
  ];
  const deps = (
    over: Partial<McpScheduleDeps> = {},
  ): McpScheduleDeps & { schedule: ReturnType<typeof vi.fn> } => {
    const schedule = vi.fn(async () => ({
      ok: true as const,
      status: "scheduled",
      scheduledFor: null,
    }));
    return {
      loadCarousel: async (_u: string, id: string) =>
        id === "22222222-2222-4222-8222-222222222222"
          ? { kind: "carousel", status: "ready" }
          : id === "33333333-3333-4333-8333-333333333333"
            ? { kind: "video", status: "ready" }
            : null,
      loadAccounts: async () => accounts,
      schedule,
      nowMs: () => now,
      ...over,
    } as never;
  };

  it("дата и время по Москве переводятся в UTC, ISO с поясом сохраняется", () => {
    expect(zonedToIso("2026-12-30", "18:00")).toBe("2026-12-30T15:00:00.000Z");
    expect(resolveScheduleMoment({ date: "2026-12-30", time: "18:00" }, now)).toEqual({
      ok: true,
      iso: "2026-12-30T15:00:00.000Z",
    });
    expect(resolveScheduleMoment({ scheduledFor: "2026-12-30T20:00:00+05:00" }, now)).toEqual({
      ok: true,
      iso: "2026-12-30T15:00:00.000Z",
    });
  });

  it("валидация даты и времени: прошлое, без пояса, несуществующая дата, ничего не указано", () => {
    expect(resolveScheduleMoment({ date: "2026-12-20", time: "18:00" }, now).ok).toBe(false);
    expect(resolveScheduleMoment({ scheduledFor: "2026-12-30T18:00:00" }, now).ok).toBe(false);
    expect(resolveScheduleMoment({ date: "2026-02-30", time: "18:00" }, now).ok).toBe(false);
    expect(resolveScheduleMoment({ date: "2026-12-30" }, now).ok).toBe(false);
  });

  it("аккаунт: по username с @ и по id; чужой, неактивный и TikTok - отказ", () => {
    expect(pickInstagramAccount(accounts, "@Avrora")).toMatchObject({
      ok: true,
      account: { id: "acc-avrora" },
    });
    expect(pickInstagramAccount(accounts, "acc-avrora")).toMatchObject({ ok: true });
    expect(pickInstagramAccount(accounts, "someone")).toMatchObject({ ok: false });
    expect(pickInstagramAccount(accounts, "masyana.world")).toMatchObject({ ok: false });
    expect(pickInstagramAccount([accounts[2]!], "acc-tt")).toMatchObject({ ok: false });
  });

  it("успешная постановка: проверяет владельца карусели и передаёт один аккаунт", async () => {
    const d = deps();
    const res = await scheduleCarouselForMcp(
      "u1",
      {
        carouselId: "22222222-2222-4222-8222-222222222222",
        account: "@avrora",
        date: "2026-12-30",
        time: "18:00",
        caption: "Текст",
      },
      d,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload["scheduledFor"]).toBe("2026-12-30T15:00:00.000Z");
      expect(res.payload["scheduledMoscow"]).toContain("МСК");
    }
    expect(d.schedule).toHaveBeenCalledWith({
      userId: "u1",
      contentId: "22222222-2222-4222-8222-222222222222",
      scheduledFor: "2026-12-30T15:00:00.000Z",
      accountIds: ["acc-avrora"],
      caption: "Текст",
    });
  });

  it("чужая или несуществующая карусель и не-карусель - отказ без постановки", async () => {
    const d = deps();
    const missing = await scheduleCarouselForMcp(
      "u1",
      {
        carouselId: "44444444-4444-4444-8444-444444444444",
        account: "avrora",
        date: "2026-12-30",
        time: "18:00",
      },
      d,
    );
    expect(missing.ok).toBe(false);
    const video = await scheduleCarouselForMcp(
      "u1",
      {
        carouselId: "33333333-3333-4333-8333-333333333333",
        account: "avrora",
        date: "2026-12-30",
        time: "18:00",
      },
      d,
    );
    expect(video.ok).toBe(false);
    expect(d.schedule).not.toHaveBeenCalled();
  });

  it("без права записи в «Медиаплан» - отказ на уровне MCP", async () => {
    const scopes: McpScopes = { ...oauthScopes(), plan: { read: true, write: false } };
    const res = await handleMcpRequest(
      call("schedule_carousel", {
        carouselId: "22222222-2222-4222-8222-222222222222",
        account: "avrora",
        date: "2026-12-30",
        time: "18:00",
      }),
      {
        auth: async () => ({ ok: true as const, userId: "u1", scopes, actionsEnabled: true }),
        scope,
      },
    );
    const b = await body(res);
    expect(b.result.isError).toBe(true);
    expect(b.result.content[0]!.text).toContain("нет права на запись");
    expect(b.result.content[0]!.text).toContain("«Медиаплан и публикации»");
  });

  it("неверные параметры - отказ до постановки", async () => {
    for (const args of [
      { carouselId: "x", account: "avrora", date: "2026-12-30", time: "18:00" },
      {
        carouselId: "22222222-2222-4222-8222-222222222222",
        account: "avrora",
        date: "30.12.2026",
        time: "18:00",
      },
      { carouselId: "22222222-2222-4222-8222-222222222222", account: "avrora", time: "25:00" },
      { carouselId: "22222222-2222-4222-8222-222222222222" },
    ]) {
      const b = await body(
        await handleMcpRequest(call("schedule_carousel", args), { auth: oauthAuth(), scope }),
      );
      expect(b.result.isError, JSON.stringify(args)).toBe(true);
      expect(b.result.content[0]!.text).toContain("Неверные параметры");
    }
  });
});

describe("401 на /mcp", () => {
  it("понятный текст: «Подключиться» или API-ключ", async () => {
    const res = await handleMcpRequest(post({ jsonrpc: "2.0", id: 1, method: "tools/list" }), {
      auth: async () => ({ ok: false, status: 401 }),
      scope,
    });
    expect(res.status).toBe(401);
    const b = (await res.json()) as { error: { message: string } };
    expect(b.error.message).toContain("«Подключиться»");
    expect(b.error.message).toContain("API-ключ");
  });
});
