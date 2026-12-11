import { describe, expect, it, vi } from "vitest";
import {
  OKI_MEMORY_MAX_FACTS,
  mayContainSelfFacts,
  memoryPromptBlock,
  parseExtracted,
  planMemoryUpdate,
  sameFact,
  type OkiMemoryFact,
} from "./oki-memory";
import { rememberFromMessage, type MemoryDeps } from "./oki-memory.server";
import { voiceGuideRu } from "./cabinet-help.server";

const fact = (id: string, kind: OkiMemoryFact["kind"], text: string, updatedAt = "2026-12-01T00:00:00Z"): OkiMemoryFact => ({ id, kind, text, updatedAt });

/** Фейковая таблица oki_memory в памяти: те же цепочки вызовов, что у клиента Supabase. */
function fakeDb(rows: Array<Record<string, unknown>>) {
  const from = (_t: string) => {
    const filters: Array<(r: Record<string, unknown>) => boolean> = [];
    let op: "select" | "delete" | "update" = "select";
    let patch: Record<string, unknown> = {};
    const q: any = {
      select: () => ((op = "select"), q),
      delete: () => ((op = "delete"), q),
      update: (p: Record<string, unknown>) => ((op = "update"), (patch = p), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      order: () => q,
      limit: () => q,
      upsert: async (list: Array<Record<string, unknown>>) => {
        for (const r of list) {
          const i = rows.findIndex((x) => x["user_id"] === r["user_id"] && x["norm"] === r["norm"]);
          if (i >= 0) rows[i] = { ...rows[i], ...r };
          else rows.push({ id: `n${rows.length + 1}`, ...r });
        }
        return { data: null, error: null };
      },
      then: (res: (v: unknown) => unknown) => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (op === "delete") for (const h of hit) rows.splice(rows.indexOf(h), 1);
        if (op === "update") for (const h of hit) Object.assign(h, patch);
        return Promise.resolve(res({ data: op === "select" ? hit : null, error: null }));
      },
    };
    return q;
  };
  return { from };
}

describe("oki-memory: чистая логика", () => {
  it("видит рассказ о себе и пропускает вопросы к OKI", () => {
    expect(mayContainSelfFacts("я веду блог про кофе, не люблю длинные ролики")).toBe(true);
    expect(mayContainSelfFacts("как загрузить подложки?")).toBe(false);
    expect(mayContainSelfFacts("что ты обо мне знаешь?")).toBe(false);
    expect(mayContainSelfFacts("ок")).toBe(false);
  });

  it("дедуплицирует перефразы", () => {
    expect(sameFact("Не любит длинные ролики", "не любит длинных роликов")).toBe(true);
    expect(sameFact("Ведёт блог про кофе", "Ведет блог про кофе.")).toBe(true);
    expect(sameFact("Ведёт блог про кофе", "Не любит длинные ролики")).toBe(false);
    expect(sameFact("Ведёт блог про кофе", "Ведёт блог про чай")).toBe(false);
    expect(sameFact("Любит длинные ролики", "Не любит длинные ролики")).toBe(false);
  });

  it("разбирает ответ модели, отбрасывает мусор, длинное тире меняет на короткое", () => {
    const r = parseExtracted(
      JSON.stringify({ add: [{ kind: "niche", text: "Ведёт блог про кофе \u2014 для новичков" }, { kind: "bad", text: "Любит юмор" }, { kind: "like", text: "" }], drop: [1, 9, 1] }),
      2,
    );
    expect(r.add).toEqual([
      { kind: "niche", text: "Ведёт блог про кофе - для новичков" },
      { kind: "fact", text: "Любит юмор" },
    ]);
    expect(r.drop).toEqual([1]);
    expect(parseExtracted("not json", 0)).toEqual({ add: [], drop: [] });
  });

  it("новая ниша заменяет старую, дубль только обновляет, лимит держится", () => {
    const existing = [fact("a", "niche", "Ведёт блог про чай"), fact("b", "dislike", "Не любит длинные ролики")];
    const plan = planMemoryUpdate(existing, {
      add: [
        { kind: "niche", text: "Ведёт блог про кофе" },
        { kind: "dislike", text: "не любит длинных роликов" },
      ],
      drop: [],
    });
    expect(plan.insert).toEqual([{ kind: "niche", text: "Ведёт блог про кофе" }]);
    expect(plan.remove).toEqual(["a"]);
    expect(plan.touch).toEqual(["b"]);

    const full = Array.from({ length: OKI_MEMORY_MAX_FACTS }, (_, i) =>
      fact(`f${i}`, "fact", `Тема${i} особая${i} уникальная${i}`, `2026-12-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`),
    );
    const p2 = planMemoryUpdate(full, { add: [{ kind: "goal", text: "Хочет 10 тысяч подписчиков" }], drop: [] });
    expect(p2.insert).toHaveLength(1);
    expect(full.length - p2.remove.length + p2.insert.length).toBe(OKI_MEMORY_MAX_FACTS);
  });

  it("блок памяти сжат и не пустой", () => {
    expect(memoryPromptBlock([], [])).toBeNull();
    const b = memoryPromptBlock([fact("a", "dislike", "Не любит длинные ролики"), fact("b", "niche", "Ведёт блог про кофе")], ["Собирал ролики в «Цехе»: 2 сборок с хуками-заголовками"])!;
    expect(b.indexOf("Ниша: Ведёт блог про кофе")).toBeLessThan(b.indexOf("Не нравится: Не любит длинные ролики"));
    expect(b).toContain("Цехе");
    const big = memoryPromptBlock([], Array.from({ length: 100 }, (_, i) => `Строка ${i} `.repeat(5)))!;
    expect(big.length).toBeLessThanOrEqual(1400);
  });

  it("голосовой промпт получает память", () => {
    expect(voiceGuideRu(null, null, "ПАМЯТЬ-ТЕСТ")).toContain("ПАМЯТЬ-ТЕСТ");
  });
});

describe("oki-memory: извлечение с замоканным провайдером", () => {
  const deps = (rows: Array<Record<string, unknown>>, paid: boolean, reply: string) => {
    const callModel = vi.fn(async () => reply);
    const d: MemoryDeps = { allowed: async () => paid, callModel, db: async () => fakeDb(rows) as never };
    return { d, callModel };
  };

  it("платный: факт сохраняется один раз", async () => {
    const rows: Array<Record<string, unknown>> = [];
    const reply = JSON.stringify({ add: [{ kind: "niche", text: "Ведёт блог про кофе" }, { kind: "dislike", text: "Не любит длинные ролики" }], drop: [] });
    const { d, callModel } = deps(rows, true, reply);
    const r = await rememberFromMessage("u1", "я веду блог про кофе, не люблю длинные ролики", "chat", d);
    expect(r).toEqual({ added: 2, removed: 0, touched: 0 });
    expect(callModel).toHaveBeenCalledTimes(1);
    expect(rows.map((x) => x["text"])).toEqual(["Ведёт блог про кофе", "Не любит длинные ролики"]);
    await rememberFromMessage("u1", "я веду блог про кофе", "chat", d);
    expect(rows).toHaveLength(2);
  });

  it("бесплатный: модель не вызывается", async () => {
    const rows: Array<Record<string, unknown>> = [];
    const { d, callModel } = deps(rows, false, "{}");
    expect(await rememberFromMessage("u1", "я веду блог про кофе", "chat", d)).toBeNull();
    expect(callModel).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  it("вопрос без фактов о себе - модель не вызывается", async () => {
    const { d, callModel } = deps([], true, "{}");
    expect(await rememberFromMessage("u1", "как загрузить подложки?", "chat", d)).toBeNull();
    expect(callModel).not.toHaveBeenCalled();
  });

  it("сбой модели не ломает ответ", async () => {
    const d: MemoryDeps = { allowed: async () => true, callModel: async () => { throw new Error("down"); }, db: async () => fakeDb([]) as never };
    expect(await rememberFromMessage("u1", "я веду блог про кофе", "chat", d)).toBeNull();
  });
});
