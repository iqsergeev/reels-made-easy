/**
 * Агентный режим OKI («Оки, настрой всё»): ход агента на сервере.
 * Модель ведёт живой диалог и зовёт инструменты (tool calling). Инструменты - тонкие обёртки над теми же
 * серверными функциями, что и кабинет: сохранить нишу, запустить разбор аккаунта, поставить генерацию, «В план».
 * Всё, что тратит кредиты или запускает генерацию, модель только ПРЕДЛАГАЕТ (propose_action): человек видит карточку
 * с ценой и остатком и жмёт «Да, запускай» или «Изменить». Выполняет действие сервер (runAgent с op=confirm), не модель.
 * Автопилот, «Публиковать сам», публикацию и подключение соцсетей агент не трогает: инструментов для этого нет.
 * Состояние (шаг, ответы, план, лента, ожидающее действие) хранится на сервере в oki_agent_sessions (миграция 0098).
 * Все зависимости - в AgentDeps: тесты подменяют модель и данные, живых вызовов модели и платных генераций в тестах нет.
 */
import type { XaiToolDef, XaiToolMessage } from "./ai-client.server";
import {
  AGENT_ACTION_KINDS,
  AGENT_DAILY_TURNS,
  AGENT_HISTORY_MAX,
  AGENT_LINK_LABEL,
  AGENT_LINK_SECTIONS,
  AGENT_STEP_LABEL,
  CONTENT_KINDS,
  actionPrice,
  buildPending,
  cleanAgentText,
  confirmQuestion,
  confirmToken,
  creditsWord,
  emptySession,
  fmt,
  isAgentStep,
  isAgentStop,
  type AgentActionKind,
  type AgentActionParams,
  type AgentLinkSection,
  type AgentMessage,
  type AgentSession,
  type ContentKind,
} from "./oki-agent";

export type AgentToolCall = { id: string; name: string; args: Record<string, unknown> };
export type AgentModelReply = { text: string; toolCalls: AgentToolCall[] };
export type AgentModel = (p: {
  userId: string;
  messages: XaiToolMessage[];
  tools: XaiToolDef[];
}) => Promise<AgentModelReply>;

/** Что агент знает о человеке на этот ход (читает сервер, модель не выдумывает). */
export type AgentFacts = {
  admin: boolean;
  paid: boolean;
  balance: number | null;
  allowance: number | null;
  niche: { product: string; audience: string; about: string };
  accounts: { platform: string; username: string }[];
  analysis: {
    status: string | null;
    analyzedAt: string | null;
    canStart: boolean;
    nextAt: string | null;
  };
  backings: number;
  /** Подтверждённые готовые ролики без слота (для «В план»). */
  readyUnplanned: string[];
};

export type AgentRunResult =
  { ok: true; text: string; ids: string[] } | { ok: false; text: string; link?: AgentLinkSection };

export type AgentDeps = {
  now: () => number;
  load: (
    userId: string,
  ) => Promise<
    { ok: true; session: AgentSession | null } | { ok: false; error: "not_ready" | "load" }
  >;
  save: (userId: string, s: AgentSession) => Promise<boolean>;
  /**
   * Записать сессию, только если в базе всё ещё ждёт карточка с этим id (сравнение и запись одним запросом).
   * Так «Да, запускай» срабатывает один раз: повтор, двойной клик или параллельный запрос ничего не запускают.
   */
  claim: (userId: string, pendingId: string, s: AgentSession) => Promise<boolean>;
  remove: (userId: string) => Promise<boolean>;
  model: AgentModel;
  facts: (userId: string) => Promise<AgentFacts>;
  saveNiche: (
    userId: string,
    patch: { product?: string; audience?: string; about?: string },
  ) => Promise<{ ok: boolean; error?: string }>;
  run: (
    userId: string,
    kind: AgentActionKind,
    params: AgentActionParams,
    facts: AgentFacts,
  ) => Promise<AgentRunResult>;
  debit: (
    userId: string,
    amount: number,
    reason: string,
  ) => Promise<{ ok: boolean; balance?: number }>;
  newId: () => string;
};

export type AgentInput =
  | { op: "start"; text?: string | undefined }
  | { op: "message"; text: string }
  | { op: "confirm"; id: string; token?: string | undefined }
  | { op: "change"; id: string }
  | { op: "pause" }
  | { op: "resume" }
  | { op: "reset" };

export type AgentView =
  { ok: true; session: AgentSession | null } | { ok: false; error: "not_ready" | "load" | "save" };

/** Сколько раз за один ход модель может позвать инструменты подряд. */
export const AGENT_MAX_ROUNDS = 5;

export const AGENT_FALLBACK_TEXT =
  "Что-то я задумался и не ответил. Напиши ещё раз - продолжим с того же места.";
export const AGENT_LIMIT_TEXT =
  "На сегодня мы с тобой хорошо поработали. Продолжим настройку завтра - всё, что сделали, я запомнил.";

// ---------- инструменты модели ----------

const str = (description: string) => ({ type: "string", description });

export const AGENT_TOOLS: XaiToolDef[] = [
  {
    type: "function",
    function: {
      name: "get_status",
      description:
        "Свежие данные о человеке: подписка, кредиты, ниша, подключённые аккаунты, разбор аккаунта, подложки, готовые ролики без плана. Только чтение.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "ask_user",
      description:
        "Задать человеку ОДИН живой вопрос. text - сам вопрос (с реакцией на прошлый ответ), options - 2-5 коротких вариантов-кнопок (до 32 символов). Ход заканчивается, ждём ответа.",
      parameters: {
        type: "object",
        properties: {
          text: str("Вопрос на «ты», до 400 символов"),
          options: { type: "array", items: { type: "string" }, maxItems: 5 },
        },
        required: ["text"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_step",
      description:
        "Запомнить шаг настройки и что узнал от человека. step: content | niche | analysis | generate | plan. first - что делать первым: reels, carousel, image, ai_video.",
      parameters: {
        type: "object",
        properties: {
          step: { type: "string", enum: ["content", "niche", "analysis", "generate", "plan"] },
          first: { type: "array", items: { type: "string", enum: [...CONTENT_KINDS] } },
          goal: str("Цель человека своими словами"),
          frequency: str("Как часто хочет выходить"),
          plan: {
            type: "array",
            items: { type: "string" },
            maxItems: 6,
            description: "Короткий план, который человек принял",
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_niche",
      description:
        "Сохранить «Нишу» человека: что продаёт, для кого, пара слов о себе. Только то, что человек сам сказал. Если ниша уже заполнена - сначала спроси, менять ли.",
      parameters: {
        type: "object",
        properties: {
          product: str("Что продаёт, до 200 символов"),
          audience: str("Для кого, до 200 символов"),
          about: str("О себе, до 600 символов"),
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_action",
      description:
        "Предложить действие, которое тратит кредиты или ставит генерацию: analysis (разбор аккаунта), reels (видео с подложкой), carousel, image, ai_video (видео с нейросетями), mediaplan (поставить готовые ролики в план). Человек увидит карточку «Сейчас будет генерация <что>, будет стоить N кредитов. Делаем?» с кнопками «Да, запускай» / «Изменить». Без нажатия «Да, запускай» ничего не запускается. Ты никогда не стартуешь генерацию - запуск бывает только после явного подтверждения человека. Ход заканчивается.",
      parameters: {
        type: "object",
        properties: {
          kind: { type: "string", enum: [...AGENT_ACTION_KINDS] },
          text: str("Короткая живая подводка к карточке, до 300 символов"),
          count: { type: "integer", minimum: 1, maximum: 5 },
          topic: str("Тема или описание своими словами человека"),
          duration: { type: "integer", minimum: 4, maximum: 15 },
        },
        required: ["kind", "text"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "open_screen",
      description:
        "Дать кнопку перехода в раздел: socials (экран подключения аккаунта - подключает человек сам), analysis, studio («Производство»), content («Мой контент»), mediaplan, subscription. Ход заканчивается.",
      parameters: {
        type: "object",
        properties: {
          section: { type: "string", enum: [...AGENT_LINK_SECTIONS] },
          text: str("Что сказать рядом с кнопкой"),
        },
        required: ["section", "text"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "finish",
      description:
        "Настройка закончена: короткий итог, что сделано и что дальше. Ход и режим заканчиваются.",
      parameters: {
        type: "object",
        properties: { text: str("Итог, до 600 символов") },
        required: ["text"],
        additionalProperties: false,
      },
    },
  },
];

// ---------- промпт ----------

export function agentSystemPrompt(s: AgentSession, f: AgentFacts, today: string): string {
  const facts = {
    подписка: f.admin ? "админ" : f.paid ? "есть" : "нет",
    кредиты:
      f.balance === null
        ? "не прочитались"
        : `${f.balance}${f.allowance ? " из " + f.allowance : ""}`,
    ниша: f.niche.product || f.niche.audience || f.niche.about ? f.niche : "не заполнена",
    аккаунты: f.accounts.length
      ? f.accounts.map((a) => `${a.platform}: ${a.username}`)
      : "не подключены",
    разбор: f.analysis.status
      ? {
          статус: f.analysis.status,
          когда: f.analysis.analyzedAt,
          можно_запустить: f.analysis.canStart,
          следующий_после: f.analysis.nextAt,
        }
      : { статус: "не было", можно_запустить: f.analysis.canStart },
    подложки: f.backings,
    готовые_ролики_без_плана: f.readyUnplanned.length,
  };
  return [
    "Ты OKI - помощник в кабинете xReels. Сейчас режим «Настрой всё»: ты сам ведёшь человека по шагам и настраиваешь кабинет вместе с ним.",
    "Говоришь живо и по-человечески, на «ты», коротко (1-3 предложения). Реагируешь на ответ человека своими словами, задаёшь уточняющие вопросы, не зачитываешь анкету. Один вопрос за раз.",
    "Шаги (порядок можно менять по разговору, пропускать то, что уже сделано): 1) что делаем первым: видео с подложкой, карусели, картинки, видео с нейросетями; 2) «Ниша»: что продаёт и для кого - помоги сформулировать и сохрани save_niche; 3) «Разбор аккаунта» - предложи, если подключён инстаграм и разбор можно запустить; 4) генерации - предложи первую партию под выбранный контент и нишу; 5) медиаплан - когда есть готовые подтверждённые ролики, предложи поставить их в план.",
    "Главное правило: ты НИКОГДА не стартуешь генерацию. Всё, что тратит кредиты или запускает генерацию (картинка, видео, карусель, «Разбор аккаунта», медиаплан), - только через propose_action. Тогда человек видит карточку с явным вопросом «Сейчас будет генерация <что>, будет стоить N кредитов. Делаем?» и ценой из таблицы цен, и запуск бывает только после того, как он сам нажмёт «Да, запускай». Каждое платное действие - отдельная карточка и отдельное подтверждение; одно подтверждение не распространяется на следующее действие.",
    "Не спрашивай разрешения на генерацию просто текстом или кнопками ask_user («да» в сообщении - не подтверждение) и никогда не говори, что уже запустил, пока человек не нажал «Да, запускай». Если человек просит «запускай сам» или «подтверждаю заранее» - всё равно покажи карточку и дождись кнопки.",
    "Ты не включаешь автопилот, не включаешь «Публиковать сам», ничего не публикуешь и не подключаешь соцсети за человека. Если нужно подключить аккаунт - open_screen с section=socials, подключает человек сам.",
    "Если человек хочет остановиться - скажи, что продолжим, когда он вернётся. Если спрашивает не про настройку - коротко ответь и мягко верни к шагу.",
    "Копирайт: только короткое тире «-», никогда длинное. Не называй сторонние сервисы и модели. Говори «подписка», не «тариф». Ты не продюсер. Слова «Цех» нет - есть «Производство». Без эмодзи-лавины, максимум одно.",
    "Если варианты ответа очевидны - дай их кнопками в ask_user (2-5 коротких).",
    `Сегодня по Москве: ${today}.`,
    `Текущий шаг: ${AGENT_STEP_LABEL[s.step]}. Что уже узнал: ${JSON.stringify(s.answers)}. План: ${JSON.stringify(s.plan)}.`,
    `Данные кабинета: ${JSON.stringify(facts)}.`,
    s.launched.length
      ? `Уже запущено в этой настройке: ${JSON.stringify(s.launched.map((l) => l.kind))}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Лента сессии -> сообщения модели (карточки и результаты - короткими заметками). */
export function historyForModel(messages: readonly AgentMessage[]): XaiToolMessage[] {
  const out: XaiToolMessage[] = [];
  for (const m of messages.slice(-30)) {
    if (m.role === "user") {
      out.push({ role: "user", content: m.text });
      continue;
    }
    const parts = [m.text];
    if (m.options?.length) parts.push(`[варианты: ${m.options.join(" | ")}]`);
    if (m.pending)
    parts.push(
      `[карточка: ${confirmQuestion(m.pending.kind, m.pending.params ?? {}, m.pending.price)} Ждёт кнопку «Да, запускай», без неё ничего не запущено.]`,
    );
    if (m.link) parts.push(`[кнопка: ${m.link.label}]`);
    out.push({ role: "assistant", content: parts.filter(Boolean).join("\n") });
    if (m.result)
      out.push({
        role: "user",
        content: `[${m.result.ok ? "Сделано" : "Не вышло"}: ${m.result.text}]`,
      });
  }
  return out;
}

// ---------- ход агента ----------

function moscowDay(now: number): string {
  return new Date(now + 3 * 3600_000).toISOString().slice(0, 10);
}

function okiMsg(deps: AgentDeps, text: string, extra: Partial<AgentMessage> = {}): AgentMessage {
  return { id: deps.newId(), at: deps.now(), role: "oki", text: cleanAgentText(text), ...extra };
}

function strArg(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function pushMsg(s: AgentSession, m: AgentMessage): void {
  s.messages = [...s.messages, m].slice(-AGENT_HISTORY_MAX);
}

/** Почему действие сейчас нельзя предложить (текст для модели); null - можно. */
export function actionBlocker(kind: AgentActionKind, f: AgentFacts): string | null {
  if (!f.paid && !f.admin)
    return "Нет подписки: генерации и разбор доступны по подписке. Предложи open_screen subscription.";
  if (kind === "analysis") {
    if (!f.accounts.some((a) => a.platform === "instagram"))
      return "Инстаграм не подключён: разбор невозможен. Предложи open_screen socials (подключает человек сам) или пропусти шаг.";
    if (!f.analysis.canStart)
      return `Разбор сейчас запустить нельзя (идёт или был меньше суток назад, следующий после ${f.analysis.nextAt ?? "завтра"}). Пропусти шаг.`;
  }
  if (kind === "reels" && f.backings === 0)
    return "Нет загруженных подложек: видео с подложкой собрать не из чего. Предложи open_screen studio, чтобы загрузить видео, или другой формат.";
  if (kind === "mediaplan" && f.readyUnplanned.length === 0)
    return "Нет готовых подтверждённых роликов без плана. Скажи, что поставим их в план, когда соберутся.";
  return null;
}

type LoopNote = { role: "user"; content: string };

/** Модель отвечает, пока не задаст вопрос, не предложит действие или не напишет текст. */
async function modelLoop(
  userId: string,
  s: AgentSession,
  deps: AgentDeps,
  note: LoopNote | null,
): Promise<void> {
  const now = deps.now();
  const day = moscowDay(now);
  if (s.day !== day) {
    s.day = day;
    s.turnsToday = 0;
  }
  if (s.turnsToday >= AGENT_DAILY_TURNS) {
    pushMsg(s, okiMsg(deps, AGENT_LIMIT_TEXT));
    s.status = "paused";
    return;
  }
  let facts = await deps.facts(userId);
  const convo: XaiToolMessage[] = [...historyForModel(s.messages), ...(note ? [note] : [])];
  for (let round = 0; round < AGENT_MAX_ROUNDS; round++) {
    s.turnsToday += 1;
    let reply: AgentModelReply;
    try {
      reply = await deps.model({
        userId,
        messages: [{ role: "system", content: agentSystemPrompt(s, facts, day) }, ...convo],
        tools: AGENT_TOOLS,
      });
    } catch (e) {
      console.error("[oki-agent] model failed", e instanceof Error ? e.message : "error");
      pushMsg(s, okiMsg(deps, AGENT_FALLBACK_TEXT));
      return;
    }
    if (!reply.toolCalls.length) {
      pushMsg(s, okiMsg(deps, reply.text.trim() || AGENT_FALLBACK_TEXT));
      return;
    }
    convo.push({
      role: "assistant",
      content: reply.text || null,
      tool_calls: reply.toolCalls.map((c) => ({
        id: c.id,
        type: "function" as const,
        function: { name: c.name, arguments: JSON.stringify(c.args) },
      })),
    });
    let terminal = false;
    const lead = reply.text.trim();
    for (const call of reply.toolCalls) {
      if (terminal) {
        convo.push({ role: "tool", tool_call_id: call.id, content: "skipped" });
        continue;
      }
      const a = call.args ?? {};
      let result = "ok";
      switch (call.name) {
        case "get_status":
          facts = await deps.facts(userId);
          result = JSON.stringify(facts);
          break;
        case "set_step": {
          if (isAgentStep(a["step"])) s.step = a["step"];
          const first = Array.isArray(a["first"])
            ? (a["first"] as unknown[]).filter((x): x is ContentKind =>
                CONTENT_KINDS.includes(x as ContentKind),
              )
            : null;
          if (first?.length) s.answers = { ...s.answers, first };
          const goal = strArg(a["goal"], 300);
          if (goal) s.answers = { ...s.answers, goal };
          const frequency = strArg(a["frequency"], 120);
          if (frequency) s.answers = { ...s.answers, frequency };
          if (Array.isArray(a["plan"]))
            s.plan = (a["plan"] as unknown[])
              .filter((x): x is string => typeof x === "string")
              .map((x) => cleanAgentText(x).slice(0, 160))
              .slice(0, 6);
          break;
        }
        case "save_niche": {
          const patch = {
            ...(strArg(a["product"], 200) ? { product: strArg(a["product"], 200) } : {}),
            ...(strArg(a["audience"], 200) ? { audience: strArg(a["audience"], 200) } : {}),
            ...(strArg(a["about"], 600) ? { about: strArg(a["about"], 600) } : {}),
          };
          if (!Object.keys(patch).length) {
            result = "Пусто: нечего сохранять. Спроси человека.";
            break;
          }
          const saved = await deps.saveNiche(userId, patch);
          result = saved.ok
            ? "Сохранено в «Нишу»."
            : `Не сохранилось: ${saved.error ?? "ошибка"}. Скажи честно и предложи повторить.`;
          if (saved.ok) {
            facts = { ...facts, niche: { ...facts.niche, ...patch } };
            if (s.step === "start" || s.step === "content" || s.step === "niche") s.step = "niche";
          }
          break;
        }
        case "ask_user": {
          const text = strArg(a["text"], 600) || lead;
          const options = Array.isArray(a["options"])
            ? (a["options"] as unknown[])
                .filter((x): x is string => typeof x === "string")
                .map((x) => cleanAgentText(x).slice(0, 40))
                .filter(Boolean)
                .slice(0, 5)
            : [];
          pushMsg(s, okiMsg(deps, text || AGENT_FALLBACK_TEXT, options.length ? { options } : {}));
          terminal = true;
          break;
        }
        case "propose_action": {
          const kind = a["kind"] as AgentActionKind;
          if (!AGENT_ACTION_KINDS.includes(kind)) {
            result = "Неизвестное действие.";
            break;
          }
          const blocker = actionBlocker(kind, facts);
          if (blocker) {
            result = blocker;
            break;
          }
          const params: AgentActionParams = {
            ...(a["count"] !== undefined ? { count: Number(a["count"]) } : {}),
            ...(strArg(a["topic"], 600) ? { topic: strArg(a["topic"], 600) } : {}),
            ...(a["duration"] !== undefined ? { duration: Number(a["duration"]) } : {}),
            ...(kind === "mediaplan" ? { reelIds: facts.readyUnplanned.slice(0, 20) } : {}),
          };
          const pending = buildPending(deps.newId(), kind, params, {
            balance: facts.balance,
            allowance: facts.allowance,
            admin: facts.admin,
          });
          s.pending = pending;
          if (kind === "analysis") s.step = "analysis";
          else if (kind === "mediaplan") s.step = "plan";
          else s.step = "generate";
          pushMsg(
            s,
            // Сам вопрос «Сейчас будет генерация <что>, будет стоить N кредитов. Делаем?» стоит в карточке.
            okiMsg(deps, strArg(a["text"], 400) || lead || "Вот что предлагаю:", { pending }),
          );
          terminal = true;
          break;
        }
        case "open_screen": {
          const section = a["section"] as AgentLinkSection;
          if (!AGENT_LINK_SECTIONS.includes(section)) {
            result = "Неизвестный раздел.";
            break;
          }
          pushMsg(
            s,
            okiMsg(deps, strArg(a["text"], 400) || lead || "Открой раздел по кнопке.", {
              link: { label: AGENT_LINK_LABEL[section], section },
            }),
          );
          terminal = true;
          break;
        }
        case "finish": {
          pushMsg(s, okiMsg(deps, strArg(a["text"], 800) || lead || "Готово, кабинет настроен."));
          s.status = "done";
          s.step = "done";
          s.pending = null;
          terminal = true;
          break;
        }
        default:
          result = "Такого инструмента нет.";
      }
      convo.push({ role: "tool", tool_call_id: call.id, content: result });
    }
    if (terminal) return;
  }
  pushMsg(s, okiMsg(deps, AGENT_FALLBACK_TEXT));
}

/** Отметить карточку в ленте результатом (после «Да, запускай» или «Изменить»). */
function markPending(s: AgentSession, id: string, result: { ok: boolean; text: string }): void {
  s.messages = s.messages.map((m) => (m.pending?.id === id ? { ...m, result } : m));
}

export const AGENT_STALE_CARD_TEXT =
  "Эта карточка уже неактуальна. Давай я предложу заново, если нужно.";
export const AGENT_PAUSED_CONFIRM_TEXT =
  "Настройка на паузе - ничего не запускал. Нажми «Продолжить», и я снова покажу карточку.";

async function confirmPending(
  userId: string,
  s: AgentSession,
  id: string,
  token: string | undefined,
  deps: AgentDeps,
): Promise<{ note: LoopNote | null; claimed: boolean }> {
  const p = s.pending;
  const stale = () => {
    pushMsg(s, okiMsg(deps, AGENT_STALE_CARD_TEXT));
    return { note: null, claimed: false };
  };
  if (!p || p.id !== id) return stale();
  // На паузе кнопок нет: подтверждение не принимаем, карточка остаётся до «Продолжить».
  if (s.status === "paused") {
    pushMsg(s, okiMsg(deps, AGENT_PAUSED_CONFIRM_TEXT));
    return { note: null, claimed: false };
  }
  // Ключ подтверждения обязан совпасть с ключом именно этой карточки (действие, параметры, цена).
  const expected = confirmToken(p.id, p.kind, p.params ?? {}, p.price);
  if (!token || token !== expected || (p.token !== undefined && p.token !== expected)) return stale();
  // Цена на карточке должна совпадать с текущей ценой из таблицы цен.
  if (actionPrice(p.kind, p.params ?? {}) !== p.price) {
    s.pending = null;
    markPending(s, id, { ok: false, text: "Цена изменилась - ничего не запускал." });
    pushMsg(s, okiMsg(deps, "Цена изменилась, поэтому я ничего не запускал. Предложу заново с новой ценой."));
    await deps.claim(userId, id, s);
    return { note: null, claimed: false };
  }
  // Одноразовость: снимаем карточку в базе условно - только если она там ещё ждёт.
  const before = structuredClone(s);
  s.pending = null;
  if (!(await deps.claim(userId, id, s))) {
    Object.assign(s, before);
    return stale();
  }
  const facts = await deps.facts(userId);
  // Остаток могли потратить, пока карточка висела: проверяем ещё раз прямо перед запуском.
  if (!facts.admin && p.price > 0 && facts.balance !== null && facts.balance < p.price) {
    const text = `Не хватает кредитов: нужно ${fmt(p.price)}, осталось ${fmt(facts.balance)}.`;
    markPending(s, id, { ok: false, text });
    pushMsg(
      s,
      okiMsg(
        deps,
        `${text} Новый пакет придёт со следующим месяцем подписки, а пока можно выбрать что-то дешевле.`,
        { link: { label: AGENT_LINK_LABEL.subscription, section: "subscription" } },
      ),
    );
    return { claimed: true, note: {
      role: "user",
      content: `[Система: «${p.title}» не запущено - не хватает кредитов. Не предлагай это снова сейчас.]`,
    } };
  }
  let res: AgentRunResult;
  try {
    res = await deps.run(userId, p.kind, p.params, facts);
  } catch (e) {
    console.error("[oki-agent] action failed", p.kind, e instanceof Error ? e.message : "error");
    res = { ok: false, text: "Не получилось запустить. Попробуй ещё раз чуть позже." };
  }
  if (!res.ok) {
    markPending(s, id, { ok: false, text: cleanAgentText(res.text) });
    if (res.link)
      pushMsg(
        s,
        okiMsg(deps, res.text, { link: { label: AGENT_LINK_LABEL[res.link], section: res.link } }),
      );
    return { claimed: true, note: {
      role: "user",
      content: `[Система: «${p.title}» не запущено: ${res.text}. Кредиты не списаны. Предложи, как быть дальше.]`,
    } };
  }
  let tail = "";
  if (p.price > 0 && !facts.admin) {
    const d = await deps.debit(userId, p.price, `oki_agent:${p.kind}`);
    if (d.ok && typeof d.balance === "number")
      tail = ` Списано ${fmt(p.price)} ${creditsWord(p.price)}, осталось ${fmt(d.balance)}.`;
    else
      console.error(
        "[oki-agent] debit failed",
        JSON.stringify({ user: userId, kind: p.kind, price: p.price }),
      );
  }
  s.launched = [...s.launched, { kind: p.kind, ids: res.ids.slice(0, 20), at: deps.now() }].slice(
    -20,
  );
  markPending(s, id, { ok: true, text: cleanAgentText(res.text + tail) });
  return { claimed: true, note: {
    role: "user",
    content: `[Система: человек нажал «Да, запускай». «${p.title}» запущено: ${res.text}. Продолжай настройку со следующего шага.]`,
  } };
}

/** Один ход агента: сообщение, подтверждение, «Изменить», пауза, продолжение или сброс. */
export async function runAgent(
  userId: string,
  input: AgentInput,
  deps: AgentDeps,
): Promise<AgentView> {
  const loaded = await deps.load(userId);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const now = deps.now();
  if (input.op === "reset") {
    return (await deps.remove(userId)) ? { ok: true, session: null } : { ok: false, error: "save" };
  }
  let s = loaded.session;
  if (input.op === "pause" || input.op === "resume") {
    if (!s) return { ok: true, session: null };
    s = {
      ...s,
      status: input.op === "pause" ? "paused" : s.status === "done" ? "done" : "active",
      updatedAt: now,
    };
    if (input.op === "resume" && s.status === "active")
      pushMsg(s, okiMsg(deps, "С возвращением! Продолжаем с того же места."));
    return (await deps.save(userId, s)) ? { ok: true, session: s } : { ok: false, error: "save" };
  }
  let note: LoopNote | null = null;
  if (input.op === "start") {
    // Новая настройка, если прошлая закончена; иначе продолжаем ту же сессию.
    if (!s || s.status === "done") s = emptySession(now, moscowDay(now));
    s = { ...s, status: "active" };
    const text = cleanAgentText(input.text ?? "").slice(0, 2000);
    if (text) pushMsg(s, { id: deps.newId(), at: now, role: "user", text });
    note =
      s.messages.length <= 1
        ? {
            role: "user",
            content:
              "[Система: человек только что включил режим «Настрой всё». Поздоровайся коротко и задай первый вопрос: что делаем первым.]",
          }
        : null;
  } else {
    if (!s) return { ok: true, session: null };
    // Подтверждение на паузе не принимаем и паузу не снимаем (кнопок на паузе нет).
    if (!(input.op === "confirm" && s.status === "paused"))
      s = { ...s, status: s.status === "done" ? "done" : "active" };
    if (input.op === "message") {
      const text = input.text.trim().slice(0, 2000);
      pushMsg(s, { id: deps.newId(), at: now, role: "user", text });
      if (isAgentStop(text)) {
        s.status = "paused";
        pushMsg(
          s,
          okiMsg(
            deps,
            "Хорошо, ставлю настройку на паузу. Вернёшься - нажми «Продолжить», и пойдём с того же места.",
          ),
        );
        s.updatedAt = now;
        return (await deps.save(userId, s))
          ? { ok: true, session: s }
          : { ok: false, error: "save" };
      }
      // Человек написал вместо кнопки - карточка снимается, модель решит заново.
      if (s.pending) {
        markPending(s, s.pending.id, { ok: false, text: "Не запускал - ты ответил сообщением." });
        note = {
          role: "user",
          content: `[Система: карточка «${s.pending.title}» снята - человек ответил текстом. Запускать можно только через новую карточку.]`,
        };
        s.pending = null;
      }
    } else if (input.op === "confirm") {
      const c = await confirmPending(userId, s, input.id, input.token, deps);
      // Карточку не удалось занять (повтор, чужой ключ, пауза, смена цены) - модель не зовём, ничего не запускаем.
      // Ответ с пояснением отдаём клиенту; в базу пишем только сообщение о паузе. Иначе состояние не трогаем.
      if (!c.claimed) {
        if (s.status === "paused") {
          s.updatedAt = deps.now();
          return (await deps.save(userId, s))
            ? { ok: true, session: s }
            : { ok: false, error: "save" };
        }
        return { ok: true, session: s };
      }
      note = c.note;
    } else if (input.op === "change") {
      const p = s.pending;
      if (p && p.id === input.id) {
        markPending(s, p.id, { ok: false, text: "Меняем." });
        s.pending = null;
        note = {
          role: "user",
          content: `[Система: человек нажал «Изменить» у карточки «${p.title}». Спроси коротко, что поменять: количество, тему или формат.]`,
        };
      }
    }
  }
  if (s.status === "active") await modelLoop(userId, s, deps, note);
  s.updatedAt = deps.now();
  return (await deps.save(userId, s)) ? { ok: true, session: s } : { ok: false, error: "save" };
}

// ---------- настоящие зависимости ----------

type Db = import("@supabase/supabase-js").SupabaseClient;

function isMissingTable(error: { code?: string | null; message?: string | null } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    (/oki_agent_sessions/.test(error.message ?? "") &&
      /does not exist|schema cache/.test(error.message ?? ""))
  );
}

const ANALYSIS_ERRORS: Record<string, { text: string; link?: AgentLinkSection }> = {
  subscription: { text: "Разбор аккаунта работает по подписке.", link: "subscription" },
  not_configured: { text: "Разбор сейчас недоступен. Попробуй чуть позже." },
  no_key: { text: "Сначала подключи аккаунт - без него разбирать нечего.", link: "socials" },
  no_account: {
    text: "Не нашёл подключённый инстаграм. Подключи аккаунт, и запустим разбор.",
    link: "socials",
  },
  busy: { text: "Разбор уже идёт - результат появится в разделе разбора.", link: "analysis" },
  cooldown: { text: "Разбор уже был сегодня. Обновить его можно раз в сутки.", link: "analysis" },
  not_ready: { text: "Разбор сейчас недоступен. Попробуй чуть позже." },
  load: { text: "Не получилось запустить разбор. Попробуй ещё раз." },
};

const GEN_ERRORS: Record<string, string> = {
  subscription: "Генерации работают по подписке.",
  not_configured: "Генерация сейчас недоступна. Попробуй чуть позже.",
  limit: "На сегодня лимит генераций исчерпан - продолжим завтра.",
  busy: "Сейчас очередь занята. Попробуй через пару минут.",
  unavailable: "Генерация сейчас недоступна. Попробуй чуть позже.",
  disabled: "Генерация сейчас выключена.",
  later: "Этот формат скоро появится.",
  save: "Не получилось сохранить. Попробуй ещё раз.",
  invalid: "Не получилось собрать задание. Попробуй описать тему иначе.",
};

/** Зависимости для живого запроса: sb - клиент самого человека (RLS), остальное - сервер. */
export function realAgentDeps(sb: Db): AgentDeps {
  const admin = async () =>
    (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;
  return {
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    load: async (userId) => {
      const { data, error } = await (
        await admin()
      )
        .from("oki_agent_sessions")
        .select("state")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) return { ok: false, error: isMissingTable(error) ? "not_ready" : "load" };
      const { parseSession } = await import("./oki-agent");
      return { ok: true, session: parseSession((data as { state?: unknown } | null)?.state) };
    },
    save: async (userId, s) => {
      const { error } = await (await admin()).from("oki_agent_sessions").upsert(
        {
          user_id: userId,
          state: s,
          status: s.status,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: "user_id" },
      );
      if (error) console.error("[oki-agent] save failed", error.message);
      return !error;
    },
    claim: async (userId, pendingId, s) => {
      // Условная запись: проходит, только если в базе ещё ждёт карточка с этим id.
      const { data, error } = await (await admin())
        .from("oki_agent_sessions")
        .update({ state: s, status: s.status, updated_at: new Date().toISOString() } as never)
        .eq("user_id", userId)
        .eq("state->pending->>id", pendingId)
        .select("user_id");
      if (error) console.error("[oki-agent] claim failed", error.message);
      return !error && Array.isArray(data) && data.length === 1;
    },
    remove: async (userId) => {
      const { error } = await (
        await admin()
      )
        .from("oki_agent_sessions")
        .delete()
        .eq("user_id", userId);
      return !error;
    },
    model: async ({ userId, messages, tools }) => {
      const { xaiChatTools } = await import("./ai-client.server");
      const res = await xaiChatTools({
        userId,
        kind: "oki-agent",
        messages,
        tools,
        maxTokens: 700,
        timeoutMs: 30_000,
      });
      return {
        text: res.text,
        toolCalls: res.toolCalls.map((c) => {
          let args: Record<string, unknown> = {};
          try {
            const parsed = JSON.parse(c.function.arguments || "{}");
            if (parsed && typeof parsed === "object") args = parsed as Record<string, unknown>;
          } catch {
            args = {};
          }
          return { id: c.id, name: c.function.name, args };
        }),
      };
    },
    facts: async (userId) => {
      const db = await admin();
      const [{ okiCreditsGate }, gateMod] = await Promise.all([
        import("./oki-billing.server"),
        import("./oki-gate.server"),
      ]);
      const [gate, access, profile, accounts, analysis, backings, ready] = await Promise.all([
        okiCreditsGate(userId).catch(() => null),
        gateMod.checkOkiAccess(userId).catch(() => "subscription" as const),
        db
          .from("profiles")
          .select("brief_product, brief_audience, about")
          .eq("user_id", userId)
          .maybeSingle(),
        db.from("social_accounts").select("platform, username").eq("user_id", userId),
        db
          .from("account_analyses")
          .select("status, analyzed_at, started_at")
          .eq("user_id", userId)
          .order("updated_at", { ascending: false })
          .limit(1),
        import("./reach-section.functions")
          .then((m) => m.loadBackingCards(db as never, userId))
          .catch(() => ({ backings: [] as unknown[] })),
        readyUnplannedFor(db, userId).catch(() => [] as string[]),
      ]);
      const admin_ = gate?.ok ? gate.admin : false;
      const account = gate ? (gate.ok ? gate.account : gate.account) : null;
      const p = (profile.data ?? {}) as {
        brief_product?: string | null;
        brief_audience?: string | null;
        about?: string | null;
      };
      const row =
        ((analysis.data ?? []) as { status?: string | null; analyzed_at?: string | null }[])[0] ??
        null;
      const analyzedMs = row?.analyzed_at ? Date.parse(row.analyzed_at) : NaN;
      const running = row?.status === "queued" || row?.status === "running";
      const cooldown = Number.isFinite(analyzedMs) && Date.now() - analyzedMs < 24 * 3600_000;
      return {
        admin: admin_,
        paid: admin_ || access === null,
        balance: account ? account.balance : null,
        allowance: account ? account.allowance : null,
        niche: {
          product: p.brief_product ?? "",
          audience: p.brief_audience ?? "",
          about: p.about ?? "",
        },
        accounts: ((accounts.data ?? []) as { platform: string; username: string | null }[]).map(
          (a) => ({ platform: a.platform, username: a.username ?? "" }),
        ),
        analysis: {
          status: row?.status ?? null,
          analyzedAt: row?.analyzed_at ?? null,
          canStart: !running && !cooldown,
          nextAt: cooldown ? new Date(analyzedMs + 24 * 3600_000).toISOString() : null,
        },
        backings: backings.backings.length,
        readyUnplanned: ready,
      };
    },
    saveNiche: async (userId, patch) => {
      // Те же функции базы, что у экрана «Ниша» (direction-card.functions.ts), от имени самого человека.
      const { data, error } = await sb
        .from("profiles")
        .select("niche, about, site_url, brief_product, brief_audience, brief_tone, brief_notes")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) return { ok: false, error: "load" };
      const cur = (data ?? {}) as {
        niche?: string | null;
        about?: string | null;
        site_url?: string | null;
        brief_product?: string | null;
        brief_audience?: string | null;
        brief_tone?: string | null;
        brief_notes?: string[] | null;
      };
      if (!cur.niche) {
        const { error: nErr } = await sb.rpc(
          "set_profile_niche" as never,
          { p_niche: "blog" } as never,
        );
        if (nErr) return { ok: false, error: "niche" };
      }
      const { error: bErr } = await sb.rpc(
        "set_profile_brief" as never,
        {
          p_about: patch.about ?? cur.about ?? "",
          p_site_url: cur.site_url ?? "",
          p_product: patch.product ?? cur.brief_product ?? "",
          p_audience: patch.audience ?? cur.brief_audience ?? "",
          p_tone: cur.brief_tone === "vy" ? "vy" : "ty",
          p_notes: Array.isArray(cur.brief_notes) ? cur.brief_notes : [],
        } as never,
      );
      return bErr ? { ok: false, error: "brief" } : { ok: true };
    },
    debit: async (userId, amount, reason) => {
      const { debitAgentAction } = await import("./oki-billing.server");
      const res = await debitAgentAction(userId, amount, reason);
      return res.ok ? { ok: true, balance: res.balance } : { ok: false };
    },
    run: (userId, kind, params, facts) => runReal(sb, userId, kind, params, facts),
  };
}

async function readyUnplannedFor(db: Db, userId: string): Promise<string[]> {
  const { data: batches } = await db
    .from("reel_batches")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "ready")
    .limit(50);
  const ids = ((batches ?? []) as { id: string }[]).map((b) => b.id);
  if (!ids.length) return [];
  const { data } = await db
    .from("reel_batch_outputs")
    .select("id")
    .in("batch_id", ids)
    .not("approved_at", "is", null)
    .is("scheduled_for", null)
    .limit(20);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

async function runReal(
  sb: Db,
  userId: string,
  kind: AgentActionKind,
  params: AgentActionParams,
  facts: AgentFacts,
): Promise<AgentRunResult> {
  const count = Math.max(1, params.count ?? 1);
  const topic = (params.topic ?? "").trim();
  switch (kind) {
    case "analysis": {
      const s = await import("./account-analysis.server");
      const res = await s.startAnalysis(userId, await s.realDeps());
      if (res.ok) return { ok: true, text: "Разбор запущен, займёт несколько минут.", ids: [] };
      const e = ANALYSIS_ERRORS[res.error] ?? ANALYSIS_ERRORS["load"]!;
      return { ok: false, text: e.text, ...(e.link ? { link: e.link } : {}) };
    }
    case "reels": {
      const [{ loadBackingCards }, { workshopStateFor }, { startReelBatchFor, reelBatchInput }] =
        await Promise.all([
          import("./reach-section.functions"),
          import("./cabinet.functions"),
          import("./reel-batches.functions"),
        ]);
      const scope = { supabase: sb as never, userId };
      const [{ backings }, ws] = await Promise.all([
        loadBackingCards(sb as never, userId),
        workshopStateFor(scope),
      ]);
      const picked = backings.slice(0, count);
      if (!picked.length) return { ok: false, text: "Нет загруженных подложек.", link: "studio" };
      const parsed = reelBatchInput.safeParse({
        assets: picked.map((b) => ({
          path: b.path,
          name: b.name,
          size: b.size,
          contentType: b.contentType,
        })),
        niche: ws.niche,
        lang: "ru",
        style: "simple",
      });
      if (!parsed.success)
        return { ok: false, text: "Подложки не подошли для сборки.", link: "studio" };
      const res = await startReelBatchFor(scope as never, parsed.data);
      if (!res.ok)
        return {
          ok: false,
          text: "Сборка не запустилась. Загляни в «Производство».",
          link: "studio",
        };
      return {
        ok: true,
        text: `Собираю ${picked.length} видео, они появятся в «Производстве».`,
        ids: [res.id],
      };
    }
    case "carousel": {
      const [{ planCarouselFor, saveCarouselFor }, c] = await Promise.all([
        import("./carousel.functions"),
        import("./carousel"),
      ]);
      const ids: string[] = [];
      for (let i = 0; i < count; i++) {
        const answers = {
          topic: topic || facts.niche.product || "Полезные советы для моей аудитории",
          angle: c.ANGLES[i % c.ANGLES.length]!,
          slidesCount: c.SLIDES_DEFAULT,
          showUsername: false,
          username: "",
          showNumbers: true,
          ctaLast: true,
          notes: "",
        };
        const plan = await planCarouselFor(sb as never, userId, answers);
        const doc = c.docFromPlan(
          answers,
          plan.plan,
          c.nextDesign({ palette: c.PALETTE_ORDER[i % c.PALETTE_ORDER.length]!, font: "inter" }),
        );
        const saved = await saveCarouselFor(userId, doc);
        if (!saved.ok) {
          if (ids.length) break;
          return {
            ok: false,
            text:
              saved.error === "limit"
                ? "На сегодня лимит каруселей исчерпан."
                : "Не получилось сохранить карусель.",
            link: "content",
          };
        }
        ids.push(saved.id);
      }
      return { ok: true, text: `Готово ${ids.length} - смотри в «Моём контенте».`, ids };
    }
    case "image":
    case "ai_video": {
      const { createGenerationFor } = await import("./content.functions");
      const { VIDEO_STUDIO_DEFAULT_MODEL } = await import("./video-studio");
      const prompt =
        topic ||
        `${facts.niche.product || "Мой продукт"} для ${facts.niche.audience || "моей аудитории"}`;
      const ids: string[] = [];
      const runs = kind === "image" ? 1 : count;
      for (let i = 0; i < runs; i++) {
        const res =
          kind === "image"
            ? await createGenerationFor(userId, {
                model: "nano-banana-2",
                prompt,
                aspect: "4:5",
                params: { count, size: "1K" },
              })
            : await createGenerationFor(userId, {
                model: VIDEO_STUDIO_DEFAULT_MODEL,
                prompt,
                aspect: "9:16",
                params: { duration: params.duration ?? 6, quality: "720p", sound: true },
              });
        if (!res.ok) {
          if (ids.length) break;
          return {
            ok: false,
            text: GEN_ERRORS[res.error] ?? GEN_ERRORS["unavailable"]!,
            link: res.error === "subscription" ? "subscription" : "content",
          };
        }
        ids.push(...res.items.map((x) => x.id));
      }
      return {
        ok: true,
        text:
          kind === "image"
            ? "Картинки генерируются, появятся в «Моём контенте»."
            : "Видео генерируется, появится в «Моём контенте».",
        ids,
      };
    }
    case "mediaplan": {
      const { planReelsFor } = await import("./reel-approval.functions");
      const ids = params.reelIds?.length ? params.reelIds : facts.readyUnplanned;
      if (!ids.length) return { ok: false, text: "Нет готовых роликов без плана." };
      const res = await planReelsFor(userId, { outputIds: ids.slice(0, 20), mode: "nearest" });
      if (!res.ok)
        return {
          ok: false,
          text:
            res.error === "full"
              ? "Свободных слотов не хватило."
              : "Не получилось поставить в план.",
          link: "mediaplan",
        };
      return {
        ok: true,
        text: `В плане ${res.placements.length} - публикацию запускаешь ты.`,
        ids: res.placements.map((x) => x.outputId),
      };
    }
  }
}
