import { describe, expect, it, vi } from "vitest";
import {
  AGENT_DAILY_TURNS,
  AGENT_IMAGE_CREDITS,
  actionPrice,
  buildPending,
  confirmQuestion,
  confirmToken,
  cleanAgentText,
  isAgentStop,
  isAgentTrigger,
  priceLine,
  stepCaption,
  type AgentSession,
} from "@/lib/oki-agent";
import {
  AGENT_FALLBACK_TEXT,
  AGENT_TOOLS,
  runAgent,
  type AgentDeps,
  type AgentFacts,
  type AgentModelReply,
  type AgentToolCall,
} from "@/lib/oki-agent.server";
import { CREDIT_COSTS } from "@/lib/credits";

// Все тесты - с подменённой моделью: живых вызовов модели и платных генераций нет.

function facts(over: Partial<AgentFacts> = {}): AgentFacts {
  return {
    admin: false,
    paid: true,
    balance: 2500,
    allowance: 2500,
    niche: { product: "", audience: "", about: "" },
    accounts: [{ platform: "instagram", username: "anna.fit" }],
    analysis: { status: null, analyzedAt: null, canStart: true, nextAt: null },
    backings: 3,
    readyUnplanned: [],
    ...over,
  };
}

const tc = (name: string, args: Record<string, unknown> = {}): AgentToolCall => ({
  id: `c-${name}-${Math.random().toString(36).slice(2, 6)}`,
  name,
  args,
});

/** Ключ подтверждения текущей карточки - его шлёт кнопка «Да, запускай». */
const tok = (h: { session: AgentSession | null }) => h.session?.pending?.token ?? "";

function harness(replies: AgentModelReply[], f: AgentFacts = facts()) {
  let stored: AgentSession | null = null;
  let n = 0;
  const state = { facts: f };
  const model = vi.fn(async () => {
    const r = replies.shift();
    if (!r) throw new Error("no more replies");
    return r;
  });
  const deps: AgentDeps = {
    now: () => Date.parse("2026-12-15T10:00:00Z"),
    newId: () => `id${++n}`,
    load: async () => ({ ok: true, session: stored ? structuredClone(stored) : null }),
    save: async (_u, s) => {
      stored = structuredClone(s);
      return true;
    },
    claim: async (_u, pendingId, s) => {
      if (stored?.pending?.id !== pendingId) return false;
      stored = structuredClone(s);
      return true;
    },
    remove: async () => {
      stored = null;
      return true;
    },
    model,
    facts: vi.fn(async () => state.facts),
    saveNiche: vi.fn(async () => ({ ok: true })),
    run: vi.fn(async () => ({ ok: true as const, text: "Собираю 2 видео", ids: ["b1"] })),
    debit: vi.fn(async (_u: string, amount: number) => ({ ok: true, balance: 2500 - amount })),
  };
  return {
    deps,
    model,
    state,
    get session() {
      return stored;
    },
  };
}

describe("oki-agent: запуск и чистые правила", () => {
  it("распознаёт «Оки, настрой всё» и похожие, но не обычные вопросы", () => {
    for (const t of [
      "Оки, настрой всё",
      "настрой всё за меня",
      "Оки, настрой все",
      "Настрой мне всё",
      "сделай всё за меня",
      "OKI, set everything up for me",
    ])
      expect(isAgentTrigger(t), t).toBe(true);
    for (const t of ["как настроить слоты?", "настрой время публикации", "что такое подложка", ""])
      expect(isAgentTrigger(t), t).toBe(false);
    expect(isAgentStop("стоп")).toBe(true);
    expect(isAgentStop("пауза!")).toBe(true);
    expect(isAgentStop("стоп-кадр в ролике")).toBe(false);
  });

  it("цены берутся из CREDIT_COSTS, медиаплан бесплатный", () => {
    expect(actionPrice("analysis")).toBe(CREDIT_COSTS.analysis);
    expect(actionPrice("reels", { count: 2 })).toBe(CREDIT_COSTS.video * 2);
    expect(actionPrice("carousel", { count: 3 })).toBe(CREDIT_COSTS.carousel * 3);
    expect(actionPrice("ai_video", { count: 1, duration: 6 })).toBe(CREDIT_COSTS.video);
    expect(actionPrice("mediaplan")).toBe(0);
    expect(actionPrice("reels", { count: 99 })).toBe(CREDIT_COSTS.video * 5);
  });

  it("карточка: цена, остаток из пакета, хватает ли кредитов; админ не упирается в баланс", () => {
    const p = buildPending(
      "x",
      "reels",
      { count: 2, topic: "Утренние тренировки — дома" },
      { balance: 80, allowance: 2500, admin: false },
    );
    expect(p.price).toBe(100);
    expect(p.enough).toBe(false);
    expect(p.params.topic).not.toContain("—");
    expect(priceLine(p)).toBe("Стоит 100 кредитов · Осталось 80 из 2\u00a0500");
    expect(
      buildPending("y", "reels", { count: 2 }, { balance: 0, allowance: 100, admin: true }).enough,
    ).toBe(true);
  });

  it("чистка текста: короткое тире, без сторонних названий, «подписка», без «Цеха» и «продюсера»", () => {
    const t = cleanAgentText("Я продюсер на Grok — смени тариф и зайди в Цех, Zernio подключим");
    expect(t).not.toMatch(/—|Grok|Zernio|тариф|Цех|продюсер/i);
    expect(t).toContain("подписк");
    expect(t).toContain("«Производство»");
  });

  it("у агента нет инструментов автопилота, публикации и подключения соцсетей", () => {
    const names = AGENT_TOOLS.map((t) => t.function.name).join(" ");
    expect(names).not.toMatch(/autopilot|publish|connect|schedule/i);
    expect(stepCaption({ step: "niche", status: "active" })).toBe("Шаг 2 из 5: Ниша");
  });
});

describe("oki-agent: живой диалог с подменённой моделью", () => {
  it("старт: модель здоровается и спрашивает, что делаем первым, с кнопками", async () => {
    const h = harness([
      {
        text: "",
        toolCalls: [
          tc("ask_user", {
            text: "Привет! С чего начнём — видео или карусели?",
            options: ["Видео с подложкой", "Карусели"],
          }),
        ],
      },
    ]);
    const res = await runAgent("u1", { op: "start", text: "Оки, настрой всё" }, h.deps);
    expect(res.ok).toBe(true);
    const s = h.session!;
    expect(s.status).toBe("active");
    expect(s.messages.map((m) => m.role)).toEqual(["user", "oki"]);
    expect(s.messages[1]!.text).not.toContain("—");
    expect(s.messages[1]!.options).toEqual(["Видео с подложкой", "Карусели"]);
    // Первая подводка модели - системная заметка о запуске режима.
    const first = (
      h.model.mock.calls[0] as unknown as [{ messages: { role: string; content: string }[] }]
    )[0];
    expect(first.messages[0]!.role).toBe("system");
    expect(first.messages.at(-1)!.content).toContain("Настрой всё");
  });

  it("ответ про нишу: сохраняет «Нишу» и задаёт уточняющий вопрос", async () => {
    const h = harness([
      { text: "", toolCalls: [tc("ask_user", { text: "Что делаем первым?" })] },
      {
        text: "",
        toolCalls: [
          tc("set_step", { step: "niche", first: ["reels"] }),
          tc("save_niche", { product: "онлайн-тренировки", audience: "мамы в декрете" }),
        ],
      },
      {
        text: "",
        toolCalls: [
          tc("ask_user", { text: "Записал. А сколько у тебя времени на съёмку в неделю?" }),
        ],
      },
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    await runAgent(
      "u1",
      { op: "message", text: "Я тренер, онлайн-тренировки для мам в декрете" },
      h.deps,
    );
    expect(h.deps.saveNiche).toHaveBeenCalledWith("u1", {
      product: "онлайн-тренировки",
      audience: "мамы в декрете",
    });
    expect(h.session!.answers.first).toEqual(["reels"]);
    expect(h.session!.messages.at(-1)!.text).toContain("сколько у тебя времени");
  });

  it("генерация - только карточкой: без «Да, запускай» ничего не запускается и не списывается", async () => {
    const h = harness([
      {
        text: "",
        toolCalls: [
          tc("propose_action", { kind: "reels", count: 2, text: "Соберу два первых ролика?" }),
        ],
      },
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const s = h.session!;
    expect(s.pending?.kind).toBe("reels");
    expect(s.pending?.price).toBe(100);
    expect(s.messages.at(-1)!.pending?.id).toBe(s.pending!.id);
    expect(h.deps.run).not.toHaveBeenCalled();
    expect(h.deps.debit).not.toHaveBeenCalled();
  });

  it("«Да, запускай»: сервер запускает, списывает цену и диалог идёт дальше", async () => {
    const h = harness([
      {
        text: "",
        toolCalls: [tc("propose_action", { kind: "reels", count: 2, text: "Соберу два ролика?" })],
      },
      {
        text: "",
        toolCalls: [
          tc("ask_user", { text: "Пока собирается - сделаем карусель?", options: ["Да", "Потом"] }),
        ],
      },
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const id = h.session!.pending!.id;
    const usedToken = tok(h);
    await runAgent("u1", { op: "confirm", id, token: usedToken }, h.deps);
    expect(h.deps.run).toHaveBeenCalledWith("u1", "reels", { count: 2 }, expect.anything());
    expect(h.deps.debit).toHaveBeenCalledWith("u1", 100, "oki_agent:reels");
    const s = h.session!;
    expect(s.pending).toBeNull();
    const card = s.messages.find((m) => m.pending?.id === id)!;
    expect(card.result?.ok).toBe(true);
    expect(card.result?.text).toContain("осталось 2\u00a0400");
    expect(s.launched[0]!.kind).toBe("reels");
    expect(s.messages.at(-1)!.text).toContain("карусель");
    // Повторное нажатие по той же карточке ничего не запускает.
    await runAgent("u1", { op: "confirm", id, token: usedToken }, h.deps).catch(() => undefined);
    expect(h.deps.run).toHaveBeenCalledTimes(1);
  });

  it("баланс упал, пока висела карточка: не запускает и ведёт в «Подписку»", async () => {
    const h = harness([
      { text: "", toolCalls: [tc("propose_action", { kind: "reels", count: 2, text: "Соберу?" })] },
      { text: "Понял, тогда начнём с каруселей - они дешевле.", toolCalls: [] },
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    h.state.facts = facts({ balance: 30 });
    await runAgent("u1", { op: "confirm", id: h.session!.pending!.id, token: tok(h) }, h.deps);
    expect(h.deps.run).not.toHaveBeenCalled();
    expect(h.deps.debit).not.toHaveBeenCalled();
    expect(h.session!.messages.some((m) => m.link?.section === "subscription")).toBe(true);
  });

  it("ошибка запуска: кредиты не списываются, честный текст и кнопка", async () => {
    const h = harness([
      {
        text: "",
        toolCalls: [tc("propose_action", { kind: "analysis", text: "Разберу твой инстаграм?" })],
      },
      { text: "Ок, вернёмся к разбору позже.", toolCalls: [] },
    ]);
    (h.deps.run as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      text: "Разбор уже был сегодня.",
      link: "analysis",
    });
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    await runAgent("u1", { op: "confirm", id: h.session!.pending!.id, token: tok(h) }, h.deps);
    expect(h.deps.debit).not.toHaveBeenCalled();
    expect(h.session!.messages.find((m) => m.pending)!.result?.ok).toBe(false);
  });

  it("«Изменить»: карточка снимается, модель спрашивает, что поменять", async () => {
    const h = harness([
      {
        text: "",
        toolCalls: [
          tc("propose_action", { kind: "carousel", count: 3, text: "Сделаю три карусели?" }),
        ],
      },
      {
        text: "",
        toolCalls: [
          tc("ask_user", {
            text: "Что поменяем - количество или тему?",
            options: ["Количество", "Тему"],
          }),
        ],
      },
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    await runAgent("u1", { op: "change", id: h.session!.pending!.id }, h.deps);
    expect(h.session!.pending).toBeNull();
    expect(h.deps.run).not.toHaveBeenCalled();
    const note = (
      h.model.mock.calls[1] as unknown as [{ messages: { content: string }[] }]
    )[0].messages.at(-1)!.content;
    expect(note).toContain("Изменить");
  });

  it("ответ текстом вместо кнопки не запускает действие", async () => {
    const h = harness([
      { text: "", toolCalls: [tc("propose_action", { kind: "reels", count: 1, text: "Соберу?" })] },
      { text: "Хорошо, понял.", toolCalls: [] },
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    await runAgent("u1", { op: "message", text: "да, запускай" }, h.deps);
    expect(h.deps.run).not.toHaveBeenCalled();
    expect(h.session!.pending).toBeNull();
  });

  it("нет инстаграма: разбор не предлагается, модель получает причину и даёт кнопку подключения", async () => {
    const h = harness(
      [
        {
          text: "",
          toolCalls: [tc("propose_action", { kind: "analysis", text: "Разберу аккаунт?" })],
        },
        {
          text: "",
          toolCalls: [
            tc("open_screen", {
              section: "socials",
              text: "Подключи инстаграм - и я сразу его разберу.",
            }),
          ],
        },
      ],
      facts({ accounts: [] }),
    );
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const s = h.session!;
    expect(s.pending).toBeNull();
    expect(s.messages.at(-1)!.link).toEqual({ label: "Подключи аккаунт", section: "socials" });
    const toolMsg = (
      h.model.mock.calls[1] as unknown as [{ messages: { role: string; content: string }[] }]
    )[0].messages.at(-1)!;
    expect(toolMsg.role).toBe("tool");
    expect(toolMsg.content).toContain("Инстаграм не подключён");
  });

  it("без подписки генерации не предлагаются", async () => {
    const h = harness(
      [
        {
          text: "",
          toolCalls: [tc("propose_action", { kind: "carousel", text: "Сделаю карусель?" })],
        },
        {
          text: "",
          toolCalls: [
            tc("open_screen", { section: "subscription", text: "Генерации работают по подписке." }),
          ],
        },
      ],
      facts({ paid: false, admin: false }),
    );
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    expect(h.session!.pending).toBeNull();
    expect(h.session!.messages.at(-1)!.link?.section).toBe("subscription");
  });

  it("«стоп» ставит на паузу без вызова модели; продолжить и сбросить", async () => {
    const h = harness([
      { text: "", toolCalls: [tc("ask_user", { text: "Что делаем первым?" })] },
      { text: "Продолжаем: что делаем первым?", toolCalls: [] },
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    await runAgent("u1", { op: "message", text: "стоп" }, h.deps);
    expect(h.session!.status).toBe("paused");
    expect(h.model).toHaveBeenCalledTimes(1);
    await runAgent("u1", { op: "resume" }, h.deps);
    expect(h.session!.status).toBe("active");
    const res = await runAgent("u1", { op: "reset" }, h.deps);
    expect(res).toEqual({ ok: true, session: null });
    expect(h.session).toBeNull();
  });

  it("сбой модели: дружелюбный текст, сессия не теряется", async () => {
    const h = harness([]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    expect(h.session!.messages.at(-1)!.text).toBe(AGENT_FALLBACK_TEXT);
    expect(h.session!.status).toBe("active");
  });

  it("finish закрывает режим; дневной лимит ходов ставит на паузу", async () => {
    const h = harness([
      {
        text: "",
        toolCalls: [tc("finish", { text: "Готово! Ниша заполнена, ролики собираются." })],
      },
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    expect(h.session!.status).toBe("done");
    const h2 = harness([]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h2.deps);
    const s = { ...h2.session!, turnsToday: AGENT_DAILY_TURNS, day: "2026-12-15" };
    await h2.deps.save("u1", s);
    await runAgent("u1", { op: "message", text: "дальше" }, h2.deps);
    expect(h2.session!.status).toBe("paused");
  });

  it("таблицы ещё нет - not_ready, ничего не зовём", async () => {
    const h = harness([]);
    h.deps.load = async () => ({ ok: false, error: "not_ready" });
    expect(await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps)).toEqual({
      ok: false,
      error: "not_ready",
    });
    expect(h.model).not.toHaveBeenCalled();
  });
});

describe("oki-agent: подтверждение обязательно для каждого платного действия", () => {
  const propose = (kind: string, count = 1) => ({
    text: "",
    toolCalls: [tc("propose_action", { kind, count, text: "Предлагаю." })],
  });
  const ask = { text: "Что дальше?", toolCalls: [] };

  it("карточка и сообщение несут явный вопрос с ценой из таблицы цен", async () => {
    const h = harness([propose("image", 2)]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const p = h.session!.pending!;
    expect(p.price).toBe(AGENT_IMAGE_CREDITS * 2);
    expect(confirmQuestion(p.kind, p.params, p.price)).toBe(
      "Сейчас будет генерация 2 картинок, будет стоить 34 кредита. Делаем?",
    );
    expect(h.session!.messages.at(-1)!.pending?.id).toBe(p.id);
    expect(confirmQuestion("analysis", {}, actionPrice("analysis"))).toBe(
      "Сейчас будет генерация разбора аккаунта, будет стоить 20 кредитов. Делаем?",
    );
    expect(p.token).toBe(confirmToken(p.id, p.kind, p.params, p.price));
  });

  it("подтверждение без ключа или с чужим ключом сервер отклоняет: ничего не запущено, кредиты не списаны", async () => {
    const h = harness([propose("reels", 2)]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const id = h.session!.pending!.id;
    await runAgent("u1", { op: "confirm", id }, h.deps);
    await runAgent("u1", { op: "confirm", id, token: "чужой" }, h.deps);
    // Ключ другой карточки (другое действие) тоже не подходит.
    await runAgent(
      "u1",
      { op: "confirm", id, token: confirmToken(id, "carousel", { count: 2 }, 100) },
      h.deps,
    );
    expect(h.deps.run).not.toHaveBeenCalled();
    expect(h.deps.debit).not.toHaveBeenCalled();
    expect(h.session!.pending?.id).toBe(id);
  });

  it("модель не может запустить генерацию вызовом инструмента: инструмента запуска нет", async () => {
    const h = harness([
      {
        text: "",
        toolCalls: [
          tc("run_action", { kind: "image", confirmed: true }),
          tc("start_generation", { kind: "reels" }),
          tc("confirm", { id: "any" }),
        ],
      },
      ask,
    ]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    expect(AGENT_TOOLS.map((t) => t.function.name)).toEqual([
      "get_status",
      "ask_user",
      "set_step",
      "save_niche",
      "propose_action",
      "open_screen",
      "finish",
    ]);
    expect(h.deps.run).not.toHaveBeenCalled();
    expect(h.deps.debit).not.toHaveBeenCalled();
  });

  it("«да» текстом - не подтверждение: карточка снимается, ничего не запускается", async () => {
    const h = harness([propose("carousel", 1), ask]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const p = h.session!.pending!;
    await runAgent("u1", { op: "message", text: "да" }, h.deps);
    await runAgent("u1", { op: "confirm", id: p.id, token: p.token }, h.deps);
    expect(h.deps.run).not.toHaveBeenCalled();
    expect(h.deps.debit).not.toHaveBeenCalled();
  });

  it("повтор и двойной клик: одно подтверждение запускает и списывает один раз", async () => {
    const h = harness([propose("reels", 1), ask, ask]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const p = h.session!.pending!;
    await Promise.all([
      runAgent("u1", { op: "confirm", id: p.id, token: p.token }, h.deps),
      runAgent("u1", { op: "confirm", id: p.id, token: p.token }, h.deps),
    ]);
    await runAgent("u1", { op: "confirm", id: p.id, token: p.token }, h.deps);
    expect(h.deps.run).toHaveBeenCalledTimes(1);
    expect(h.deps.debit).toHaveBeenCalledTimes(1);
  });

  it("подтверждение одной карточки не подходит к следующей", async () => {
    const h = harness([propose("image", 1), propose("image", 1), ask]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const first = h.session!.pending!;
    await runAgent("u1", { op: "confirm", id: first.id, token: first.token }, h.deps);
    const second = h.session!.pending!;
    expect(second.id).not.toBe(first.id);
    await runAgent("u1", { op: "confirm", id: second.id, token: first.token }, h.deps);
    await runAgent("u1", { op: "confirm", id: first.id, token: first.token }, h.deps);
    expect(h.deps.run).toHaveBeenCalledTimes(1);
    expect(h.deps.debit).toHaveBeenCalledTimes(1);
    await runAgent("u1", { op: "confirm", id: second.id, token: second.token }, h.deps);
    expect(h.deps.run).toHaveBeenCalledTimes(2);
    expect(h.deps.debit).toHaveBeenCalledTimes(2);
  });

  it("пауза и «Продолжить» ничего не запускают; подтверждение на паузе отклоняется, после «Продолжить» карточка ждёт кнопку", async () => {
    const h = harness([propose("analysis")]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const p = h.session!.pending!;
    await runAgent("u1", { op: "pause" }, h.deps);
    await runAgent("u1", { op: "confirm", id: p.id, token: p.token }, h.deps);
    expect(h.session!.status).toBe("paused");
    await runAgent("u1", { op: "resume" }, h.deps);
    expect(h.session!.status).toBe("active");
    expect(h.session!.pending?.id).toBe(p.id);
    expect(h.deps.run).not.toHaveBeenCalled();
    expect(h.deps.debit).not.toHaveBeenCalled();
    await runAgent("u1", { op: "confirm", id: p.id, token: p.token }, h.deps);
    expect(h.deps.run).toHaveBeenCalledTimes(1);
  });

  it("цена на карточке разошлась с таблицей цен: не запускаем и не списываем", async () => {
    const h = harness([propose("reels", 2)]);
    await runAgent("u1", { op: "start", text: "настрой всё" }, h.deps);
    const s = structuredClone(h.session!);
    s.pending!.price = 1;
    s.pending!.token = confirmToken(s.pending!.id, s.pending!.kind, s.pending!.params, 1);
    await h.deps.save("u1", s);
    await runAgent("u1", { op: "confirm", id: s.pending!.id, token: s.pending!.token }, h.deps);
    expect(h.deps.run).not.toHaveBeenCalled();
    expect(h.deps.debit).not.toHaveBeenCalled();
  });
});
