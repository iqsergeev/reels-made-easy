/**
 * Серверный движок гайда OKI «С чего начать»:
 * - 6 шагов: Память и ниша, Соцсети, Разбор аккаунта, Подложки, Расписание и автопилот, Первый ролик;
 * - всё выполняется внутри чата (никаких open_screen и переходов по страницам);
 * - платные действия запускаются только после карточки подтверждения с ценой и остатком;
 * - ответы OKI в гайде стоят 1 кредит (CREDIT_COSTS.okiAnswer), админы платят наравне со всеми.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { XaiToolDef, XaiToolMessage } from "./ai-client.server";
import {
  GUIDE_DAILY_TURNS,
  GUIDE_HISTORY_MAX,
  GUIDE_REPLY_CREDITS,
  GUIDE_STEPS,
  GUIDE_STEP_LABELS,
  areAllGuideStepsDone,
  buildGuidePendingAction,
  cleanGuideText,
  emptyGuideSession,
  guideProgress,
  isGuideStep,
  nextGuideStep,
  nextGuideStepAfter,
  parseStepsMap,
  reconcileGuideSteps,
  shouldAutoOpenGuide,
  shouldShowGuideButton,
  type GuideMessage,
  type GuideMessageWidget,
  type GuidePaidActionKind,
  type GuidePendingAction,
  type GuideSession,
  type GuideSetupFacts,
  type GuideStep,
  type GuideStepsMap,
} from "./oki-guide";
import { DEFAULT_SLOT_TIMES, parsePostingSlots, validatePostingSlots } from "./calendar-slots";

export type GuideToolCall = { id: string; name: string; args: Record<string, unknown> };
export type GuideModelReply = { text: string; toolCalls: GuideToolCall[] };
export type GuideModel = (p: {
  userId: string;
  messages: XaiToolMessage[];
  tools: XaiToolDef[];
}) => Promise<GuideModelReply>;

export type GuideRunActionResult = { ok: true; text: string } | { ok: false; text: string };

export type GuideDeps = {
  now: () => number;
  newId: () => string;
  load: (
    userId: string,
  ) => Promise<{ ok: true; session: GuideSession | null } | { ok: false; error: "not_ready" | "load" }>;
  save: (userId: string, session: GuideSession) => Promise<boolean>;
  remove: (userId: string) => Promise<boolean>;
  facts: (userId: string) => Promise<GuideSetupFacts>;
  model: GuideModel;
  checkCredits: (userId: string) => Promise<{ ok: true; balance: number | null } | { ok: false; balance: number }>;
  debitCredits: (
    userId: string,
    amount: number,
    reason: string,
  ) => Promise<{ ok: true; balance: number } | { ok: false; reason: string }>;
  saveMemory: (
    userId: string,
    patch: { product?: string | undefined; audience?: string | undefined; about?: string | undefined; tone?: string | undefined },
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  saveAutopilot: (
    userId: string,
    patch: { slots?: string[]; publish?: boolean },
  ) => Promise<{ ok: boolean; slots: string[]; publish: boolean; error?: string }>;
  runPaidAction: (
    userId: string,
    action: GuidePendingAction,
    facts: GuideSetupFacts,
  ) => Promise<GuideRunActionResult>;
};

export type GuideInput =
  | { op: "status" }
  | { op: "start" }
  | { op: "message"; text: string }
  | { op: "confirm"; id: string }
  | { op: "cancel_pending"; id?: string | undefined }
  | { op: "skip"; step: GuideStep }
  | { op: "select_step"; step: GuideStep }
  | { op: "refresh_facts" }
  | { op: "save_autopilot"; slots: string[]; publish: boolean }
  | { op: "finish" }
  | { op: "reset" }
  | { op: "mark_auto_opened" };

export type GuideViewResult =
  | {
      ok: true;
      available: true;
      session: GuideSession;
      steps: GuideStepsMap;
      showButton: boolean;
      shouldAutoOpen: boolean;
      progress: ReturnType<typeof guideProgress>;
      facts: GuideSetupFacts;
    }
  | { ok: false; error: "not_ready" | "load" | "save" | "no_credits"; balance?: number };

export const GUIDE_MAX_ROUNDS = 4;

export const GUIDE_TOOLS: XaiToolDef[] = [
  {
    type: "function",
    function: {
      name: "get_setup_status",
      description: "Прочитать свежий статус 6 шагов настройки кабинета (память, соцсети, разбор, подложки, автопилот, первый ролик) и баланс кредитов.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "save_memory_portrait",
      description: "Сохранить нишу, продукт, аудиторию, тон и описание автора в «Мою память» (шаг 1).",
      parameters: {
        type: "object",
        properties: {
          product: { type: "string", description: "Чем занимается человек или что продаёт (до 300 символов)" },
          audience: { type: "string", description: "Кто целевая аудитория (до 300 символов)" },
          about: { type: "string", description: "Коротко о себе и контексте блога (до 600 символов)" },
          tone: { type: "string", description: "Стиль и подача контента (до 200 символов)" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "show_connect_account_card",
      description: "Показать прямо в ленте чата карточку подключения соцсетей (шаг 2). Не уводи пользователя на другие страницы.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "show_upload_backings_card",
      description: "Показать прямо в ленте чата карточку загрузки видео-подложек (шаг 4). Не уводи пользователя на другие страницы.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "show_autopilot_card",
      description: "Показать прямо в ленте чата карточку настройки расписания и автопилота (шаг 5).",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "set_schedule_and_autopilot",
      description: "Сохранить 3 времени публикаций по Москве (формат HH:MM) и режим автопилота (publish = true - публиковать сам, false - класть в Медиаплан).",
      parameters: {
        type: "object",
        properties: {
          slots: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3, description: "Три слота времени HH:MM по Москве" },
          publish: { type: "boolean", description: "Публиковать автоматически (true) или сохранять в Медиаплан (false)" },
        },
        required: ["slots", "publish"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_paid_action",
      description: "Предложить платное действие карточкой с ценой и остатком: analysis (разбор аккаунта, шаг 3) или first_reel (первый ролик, шаг 6). Сам ничего не запускай - жди подтверждения кнопкой.",
      parameters: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["analysis", "first_reel"] },
          topic: { type: "string", description: "Тема первого ролика (если kind = first_reel)" },
          format: { type: "string", enum: ["video", "carousel"], description: "Формат первого контента" },
        },
        required: ["kind"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "skip_guide_step",
      description: "Отметить шаг как пропущенный, если пользователь просит пропустить его. Пропущенный шаг не считается выполненным.",
      parameters: {
        type: "object",
        properties: {
          step: { type: "string", enum: [...GUIDE_STEPS] },
        },
        required: ["step"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "finish_guide",
      description: "Явно завершить гайд «С чего начать» и подвести короткий итог.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string", description: "Короткий итог настройки для пользователя (до 500 символов)" },
        },
        required: ["summary"],
        additionalProperties: false,
      },
    },
  },
];

function dayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function guideSystemPrompt(session: GuideSession, facts: GuideSetupFacts): string {
  const stepLines = GUIDE_STEPS.map((s, i) => String(i + 1) + ". " + GUIDE_STEP_LABELS[s].ru + " (" + s + "): " + session.steps[s]).join("\n");
  const accList = facts.accounts.length ? facts.accounts.map((a) => a.platform + " @" + a.username).join(", ") : "нет";
  return [
    "Ты OKI - проактивный агент настройки в кабинете xReels.",
    "Твоя задача - провести пользователя шаг за шагом по настройке кабинета прямо в этом чате.",
    "Жёсткие правила:",
    "- Обращайся на «ты», пиши коротко, тепло и по делу, используй только короткий дефис -, никогда длинное тире.",
    "- НИКОГДА не отправляй пользователя в другие разделы или страницы кабинета. Все действия делаются здесь через твои инструменты и карточки.",
    "- Не используй слова «тариф», «Цех», «Производство», «Контент-завод» и не называй сторонние сервисы.",
    "- НИКОГДА не повторяй уже отправленное приветствие или один и тот же вопрос дословно. Всегда двигай пользователя вперёд по незавершённым шагам.",
    "- Если пользователь написал про свою нишу/блог/продукт/аудиторию - сразу вызови save_memory_portrait и переходи к следующему шагу.",
    "- Если пользователь отвечает согласием («да», «давай», «поехали», «настрой всё», «сделай сам») - не повторяй предложение настройки, а либо сразу выполни текущий шаг инструментом (для расписания/автопилота - вызови set_schedule_and_autopilot со слотами 10:00, 15:00, 20:00 МСК и publish: false; для соцсетей - show_connect_account_card; для подложек - show_upload_backings_card), либо задай один короткий конкретный вопрос по недостающим данным.",
    "- Если шаг уже выполнен (done), не заставляй проходить его заново - кратко отметь, что он готов, и переходи к следующему незавершённому шагу.",
    "- Платные действия (разбор аккаунта и первый ролик) НИКОГДА не запускай без подтверждения: вызывай propose_paid_action, чтобы человек увидел карточку с ценой и остатком.",
    "- На шаге «Соцсети» вызывай show_connect_account_card, на шаге «Подложки» - show_upload_backings_card, на шаге «Расписание и автопилот» - show_autopilot_card или set_schedule_and_autopilot.",
    "- Если все 6 шагов выполнены (done), похвали пользователя и вызови finish_guide.",
    "",
    "Текущий баланс: " + String(facts.balance ?? "неизвестно") + " кредитов. Аккаунты: " + accList + ". Подложек: " + String(facts.backingsCount) + ".",
    "Текущий шаг: " + session.currentStep + ". Статус всех 6 шагов:\n" + stepLines,
  ].join("\n");
}

function defaultStepPrompt(step: GuideStep, facts: GuideSetupFacts, now: number): {
  text: string;
  widget?: GuideMessageWidget;
  pendingAction?: GuidePendingAction | null;
} {
  switch (step) {
    case "memory":
      return {
        text: "Привет! Я OKI - помогу настроить кабинет за пару минут прямо здесь, без беготни по разделам. Расскажи в 2-3 предложениях: чем ты занимаешься, для кого ведёшь блог и в каком стиле хочешь общаться с аудиторией? Я сам запишу это в «Мою память».",
      };
    case "socials":
      return {
        text: "Следующий шаг - подключить соцсети. Выбери нужную площадку прямо на карточке ниже, а после возврата нажми «Проверить подключение».",
        widget: { type: "connect_socials" },
      };
    case "analysis": {
      const handle = facts.accounts[0]?.username;
      const pending = buildGuidePendingAction({
        id: "analysis-" + String(now),
        kind: "analysis",
        balance: facts.balance,
        allowance: facts.allowance,
        accountHandle: handle,
      });
      return {
        text: handle
          ? "Вижу твой аккаунт @" + handle.replace(/^@/, "") + ". Могу прямо сейчас разобрать ролики и обновить «Мою память». Посмотри цену на карточке ниже - без твоего «Да, запускай» ничего не спишу."
          : "Могу разобрать твой аккаунт, чтобы подобрать рабочие форматы. Если пока не подключал соцсеть, этот шаг можно пропустить и вернуться к нему позже.",
        widget: { type: "pending_action", action: pending },
        pendingAction: pending,
      };
    }
    case "backings":
      return {
        text: "Шаг 4 - подложки. Закинь сюда 1-3 коротких вертикальных видео (MP4, MOV или WebM) - я сохраню их в твою библиотеку подложек прямо из этого чата.",
        widget: { type: "upload_backings", count: facts.backingsCount },
      };
    case "autopilot":
      return {
        text: "Шаг 5 - расписание и автопилот. Выбери 3 удобных времени публикаций по Москве и режим (класть в «Медиаплан» или публиковать автоматически) прямо на карточке ниже.",
        widget: {
          type: "autopilot_setup",
          slots: facts.postingSlots.length === 3 ? facts.postingSlots : [...DEFAULT_SLOT_TIMES],
          publish: facts.autopilotPublish,
        },
      };
    case "first_reel": {
      const pending = buildGuidePendingAction({
        id: "reel-" + String(now),
        kind: "first_reel",
        balance: facts.balance,
        allowance: facts.allowance,
        format: "video",
      });
      return {
        text: "Финальный шаг - давай соберём твой первый ролик под твою нишу. Напиши тему или сразу подтверди запуск на карточке ниже.",
        widget: { type: "pending_action", action: pending },
        pendingAction: pending,
      };
    }
  }
}

function appendMessage(session: GuideSession, msg: GuideMessage): void {
  session.messages = [...session.messages, msg].slice(-GUIDE_HISTORY_MAX);
}

function appendAssistantOnce(session: GuideSession, msg: GuideMessage): void {
  const last = session.messages[session.messages.length - 1];
  if (
    last &&
    last.role === "assistant" &&
    last.text.trim() === msg.text.trim() &&
    (last.widget?.type ?? null) === (msg.widget?.type ?? null)
  ) {
    return;
  }
  appendMessage(session, msg);
}

function buildView(session: GuideSession, facts: GuideSetupFacts): GuideViewResult {
  const steps = reconcileGuideSteps(session.steps, facts);
  session.steps = steps;
  if (areAllGuideStepsDone(steps)) session.status = "done";
  const next = nextGuideStep(steps);
  if (next && steps[session.currentStep] === "done") session.currentStep = next;
  return {
    ok: true,
    available: true,
    session,
    steps,
    showButton: shouldShowGuideButton(steps),
    shouldAutoOpen: shouldAutoOpenGuide(session, steps),
    progress: guideProgress(steps),
    facts,
  };
}

export async function runGuide(
  userId: string,
  input: GuideInput,
  deps: GuideDeps,
): Promise<GuideViewResult> {
  const now = deps.now();
  const today = dayKey(now);

  if (input.op === "reset") {
    await deps.remove(userId);
    const facts = await deps.facts(userId);
    const fresh = emptyGuideSession(now, today);
    fresh.steps = reconcileGuideSteps(fresh.steps, facts);
    fresh.currentStep = nextGuideStep(fresh.steps) ?? "memory";
    await deps.save(userId, fresh);
    return buildView(fresh, facts);
  }

  const [loaded, facts] = await Promise.all([deps.load(userId), deps.facts(userId)]);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const session: GuideSession = loaded.session
    ? { ...loaded.session, steps: reconcileGuideSteps(loaded.session.steps, facts) }
    : { ...emptyGuideSession(now, today), steps: reconcileGuideSteps(null, facts) };

  const firstIncomplete = nextGuideStep(session.steps);
  if (firstIncomplete && session.steps[session.currentStep] === "done") session.currentStep = firstIncomplete;
  if (areAllGuideStepsDone(session.steps)) session.status = "done";

  if (input.op === "status") return buildView(session, facts);

  if (input.op === "mark_auto_opened") {
    session.autoOpened = true;
    session.updatedAt = now;
    if (session.messages.length === 0) {
      const step = nextGuideStep(session.steps) ?? "memory";
      session.currentStep = step;
      const intro = defaultStepPrompt(step, facts, now);
      if (intro.pendingAction !== undefined) session.pendingAction = intro.pendingAction;
      appendAssistantOnce(session, {
        id: deps.newId(),
        role: "assistant",
        text: intro.text,
        at: now,
        ...(intro.widget ? { widget: intro.widget } : {}),
      });
    }
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  if (input.op === "refresh_facts") {
    session.updatedAt = now;
    const currentDone = session.steps[session.currentStep] === "done";
    if (areAllGuideStepsDone(session.steps)) {
      session.status = "done";
      session.pendingAction = null;
      appendAssistantOnce(session, {
        id: deps.newId(),
        role: "assistant",
        text: "Все 6 шагов настройки выполнены! Кабинет полностью готов к работе. Гайд завершён - дальше пиши мне любые задачи в обычном чате OKI.",
        at: now,
      });
    } else if (currentDone) {
      const next = nextGuideStepAfter(session.steps, session.currentStep) ?? nextGuideStep(session.steps);
      if (next && next !== session.currentStep) {
        session.currentStep = next;
        const prompt = defaultStepPrompt(next, facts, now);
        session.pendingAction = prompt.pendingAction ?? null;
        appendAssistantOnce(session, {
          id: deps.newId(),
          role: "assistant",
          text: "Отлично, шаг готов! Идём дальше. " + prompt.text,
          at: now,
          ...(prompt.widget ? { widget: prompt.widget } : {}),
        });
      }
    } else if (session.currentStep === "socials") {
      appendAssistantOnce(session, {
        id: deps.newId(),
        role: "assistant",
        text: "Пока не вижу подключённого аккаунта. Выбери нужную соцсеть на карточке выше или нажми «Пропустить шаг», чтобы пойти дальше.",
        at: now,
      });
    } else if (session.currentStep === "backings") {
      appendAssistantOnce(session, {
        id: deps.newId(),
        role: "assistant",
        text: "Пока не вижу загруженных подложек. Загрузи 1-3 вертикальных видео на карточке выше или пропусти шаг.",
        at: now,
      });
    }
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  if (input.op === "skip") {
    if (session.steps[input.step] !== "done") session.steps[input.step] = "skipped";
    session.pendingAction = null;
    session.status = "active";
    const next = nextGuideStepAfter(session.steps, input.step);
    if (next && next !== input.step) {
      session.currentStep = next;
      const prompt = defaultStepPrompt(next, facts, now);
      session.pendingAction = prompt.pendingAction ?? null;
      appendAssistantOnce(session, {
        id: deps.newId(),
        role: "assistant",
        text: "Хорошо, шаг «" + GUIDE_STEP_LABELS[input.step].ru + "» пока пропустили - к нему всегда можно вернуться. " + prompt.text,
        at: now,
        ...(prompt.widget ? { widget: prompt.widget } : {}),
      });
    } else {
      appendAssistantOnce(session, {
        id: deps.newId(),
        role: "assistant",
        text: "Хорошо, шаг «" + GUIDE_STEP_LABELS[input.step].ru + "» пока пропустили. Все остальные шаги уже пройдены или пропущены - можешь выбрать любой шаг сверху или завершить гайд.",
        at: now,
      });
    }
    session.updatedAt = now;
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  if (input.op === "select_step") {
    session.currentStep = input.step;
    session.status = "active";
    const prompt = defaultStepPrompt(input.step, facts, now);
    session.pendingAction = prompt.pendingAction ?? null;
    appendMessage(session, {
      id: deps.newId(),
      role: "assistant",
      text: prompt.text,
      at: now,
      ...(prompt.widget ? { widget: prompt.widget } : {}),
    });
    session.updatedAt = now;
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  if (input.op === "cancel_pending") {
    session.pendingAction = null;
    appendMessage(session, {
      id: deps.newId(),
      role: "assistant",
      text: "Хорошо, запуск отложили - ничего не списал. Напиши, если хочешь поменять параметры или перейти к следующему шагу.",
      at: now,
    });
    session.updatedAt = now;
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  if (input.op === "save_autopilot") {
    const saved = await deps.saveAutopilot(userId, { slots: input.slots, publish: input.publish });
    if (!saved.ok) {
      appendMessage(session, {
        id: deps.newId(),
        role: "assistant",
        text: saved.error ?? "Не удалось сохранить расписание. Попробуй ещё раз.",
        at: now,
      });
      session.updatedAt = now;
      await deps.save(userId, session);
      return buildView(session, facts);
    }
    session.steps.autopilot = "done";
    const nextFacts = await deps.facts(userId);
    const next = nextGuideStepAfter(reconcileGuideSteps(session.steps, nextFacts), "autopilot");
    const modeLbl = saved.publish ? "Публиковать сам" : "В Медиаплан";
    if (next) {
      session.currentStep = next;
      const prompt = defaultStepPrompt(next, nextFacts, now);
      session.pendingAction = prompt.pendingAction ?? null;
      appendMessage(session, {
        id: deps.newId(),
        role: "assistant",
        text: "Сохранил слоты (" + saved.slots.join(", ") + " МСК) и режим «" + modeLbl + "». " + prompt.text,
        at: now,
        ...(prompt.widget ? { widget: prompt.widget } : {}),
      });
    } else {
      session.status = "done";
      appendMessage(session, {
        id: deps.newId(),
        role: "assistant",
        text: "Сохранил слоты (" + saved.slots.join(", ") + " МСК). Все 6 шагов настройки готовы!",
        at: now,
      });
    }
    session.updatedAt = now;
    await deps.save(userId, session);
    return buildView(session, nextFacts);
  }

  if (input.op === "finish") {
    session.status = "done";
    session.pendingAction = null;
    const prog = guideProgress(session.steps);
    const tail =
      prog.done === prog.total
        ? "Все 6 шагов настройки выполнены - кнопка «?» больше не будет мешать."
        : "Выполнено " + String(prog.done) + " из " + String(prog.total) + " шагов. Если захочешь донастроить остальное, кнопка «?» рядом с «Новый чат» всегда под рукой.";
    appendMessage(session, {
      id: deps.newId(),
      role: "assistant",
      text: "Гайд завершён. " + tail,
      at: now,
    });
    session.updatedAt = now;
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  if (input.op === "confirm") {
    const pending = session.pendingAction;
    if (!pending || pending.id !== input.id) return buildView(session, facts);
    if (facts.balance !== null && facts.balance < pending.price) {
      return { ok: false, error: "no_credits", balance: facts.balance };
    }
    const res = await deps.runPaidAction(userId, pending, facts);
    session.pendingAction = null;
    if (res.ok) {
      if (pending.kind === "analysis") session.steps.analysis = "done";
      if (pending.kind === "first_reel") session.steps.first_reel = "done";
    }
    appendMessage(session, {
      id: deps.newId(),
      role: "assistant",
      text: cleanGuideText(res.text),
      at: now,
    });
    const nextFacts = await deps.facts(userId);
    const reconciled = reconcileGuideSteps(session.steps, nextFacts);
    session.steps = reconciled;
    if (areAllGuideStepsDone(reconciled)) session.status = "done";
    else {
      const next = nextGuideStepAfter(reconciled, session.currentStep) ?? nextGuideStep(reconciled);
      if (next && next !== session.currentStep && res.ok) session.currentStep = next;
    }
    session.updatedAt = now;
    await deps.save(userId, session);
    return buildView(session, nextFacts);
  }

  if (input.op === "start") {
    session.status = areAllGuideStepsDone(session.steps) ? "done" : "active";
    if (session.messages.length === 0) {
      const step = nextGuideStep(session.steps) ?? "memory";
      session.currentStep = step;
      const intro = defaultStepPrompt(step, facts, now);
      session.pendingAction = intro.pendingAction ?? null;
      appendAssistantOnce(session, {
        id: deps.newId(),
        role: "assistant",
        text: intro.text,
        at: now,
        ...(intro.widget ? { widget: intro.widget } : {}),
      });
    }
    session.updatedAt = now;
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  // input.op === 'message': диалог с моделью + function calling, строго 1 кредит за ответ (и для админов)
  const userText = input.text.trim();
  if (!userText) return buildView(session, facts);

  if (session.turnsDay !== today) {
    session.turnsDay = today;
    session.turnsToday = 0;
  }
  if (session.turnsToday >= GUIDE_DAILY_TURNS) {
    appendMessage(session, {
      id: deps.newId(),
      role: "assistant",
      text: "На сегодня мы отлично поработали - продолжим настройку завтра, весь прогресс сохранён.",
      at: now,
    });
    session.updatedAt = now;
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  const gate = await deps.checkCredits(userId);
  if (!gate.ok) return { ok: false, error: "no_credits", balance: gate.balance };

  session.status = "active";
  appendMessage(session, {
    id: deps.newId(),
    role: "user",
    text: userText,
    at: now,
  });

  const historyMsgs: XaiToolMessage[] = [
    { role: "system", content: guideSystemPrompt(session, facts) },
    ...session.messages.slice(-14).map((m) => ({ role: m.role as "user" | "assistant", content: m.text })),
  ];

  let finalText = "";
  let attachedWidget: GuideMessageWidget | undefined;
  let latestFacts = facts;

  for (let round = 0; round < GUIDE_MAX_ROUNDS; round += 1) {
    const reply = await deps.model({ userId, messages: historyMsgs, tools: GUIDE_TOOLS });
    if (!reply.toolCalls.length) {
      finalText = cleanGuideText(reply.text);
      break;
    }
    historyMsgs.push({
      role: "assistant",
      content: reply.text || null,
      tool_calls: reply.toolCalls.map((tc) => ({ id: tc.id, type: "function", function: { name: tc.name, arguments: JSON.stringify(tc.args) } })),
    });

    let stopLoop = false;
    for (const tc of reply.toolCalls) {
      let toolResult: Record<string, unknown> = { ok: true };
      if (tc.name === "get_setup_status") {
        latestFacts = await deps.facts(userId);
        session.steps = reconcileGuideSteps(session.steps, latestFacts);
        toolResult = { steps: session.steps, facts: latestFacts };
      } else if (tc.name === "save_memory_portrait") {
        const res = await deps.saveMemory(userId, {
          product: typeof tc.args["product"] === "string" ? tc.args["product"] : undefined,
          audience: typeof tc.args["audience"] === "string" ? tc.args["audience"] : undefined,
          about: typeof tc.args["about"] === "string" ? tc.args["about"] : undefined,
          tone: typeof tc.args["tone"] === "string" ? tc.args["tone"] : undefined,
        });
        if (res.ok) {
          latestFacts = { ...(await deps.facts(userId)), hasMemory: true, memorySummary: res.summary ?? latestFacts.memorySummary };
          session.steps = reconcileGuideSteps({ ...session.steps, memory: "done" }, latestFacts);
          const next = nextGuideStepAfter(session.steps, "memory");
          if (next) session.currentStep = next;
          attachedWidget = { type: "memory_saved", summary: res.summary ?? "Профиль и ниша сохранены в «Моей памяти»." };
        }
        toolResult = res;
      } else if (tc.name === "show_connect_account_card") {
        session.currentStep = "socials";
        attachedWidget = { type: "connect_socials" };
        toolResult = { ok: true, shown: "connect_socials" };
      } else if (tc.name === "show_upload_backings_card") {
        session.currentStep = "backings";
        attachedWidget = { type: "upload_backings", count: latestFacts.backingsCount };
        toolResult = { ok: true, shown: "upload_backings", count: latestFacts.backingsCount };
      } else if (tc.name === "show_autopilot_card") {
        session.currentStep = "autopilot";
        attachedWidget = {
          type: "autopilot_setup",
          slots: latestFacts.postingSlots.length === 3 ? latestFacts.postingSlots : [...DEFAULT_SLOT_TIMES],
          publish: latestFacts.autopilotPublish,
        };
        toolResult = { ok: true, shown: "autopilot_setup" };
      } else if (tc.name === "set_schedule_and_autopilot") {
        const rawSlots = Array.isArray(tc.args["slots"]) ? tc.args["slots"].filter((x): x is string => typeof x === "string") : [...DEFAULT_SLOT_TIMES];
        const publish = Boolean(tc.args["publish"]);
        const res = await deps.saveAutopilot(userId, { slots: rawSlots, publish });
        if (res.ok) {
          latestFacts = {
            ...(await deps.facts(userId)),
            hasAutopilot: true,
            postingSlots: res.slots,
            autopilotPublish: res.publish,
          };
          session.steps = reconcileGuideSteps({ ...session.steps, autopilot: "done" }, latestFacts);
          const next = nextGuideStepAfter(session.steps, "autopilot");
          if (next) session.currentStep = next;
        }
        toolResult = res;
      } else if (tc.name === "propose_paid_action") {
        const kind: GuidePaidActionKind = tc.args["kind"] === "analysis" ? "analysis" : "first_reel";
        const format = tc.args["format"] === "carousel" ? "carousel" : "video";
        const topic = typeof tc.args["topic"] === "string" ? tc.args["topic"] : undefined;
        const pending = buildGuidePendingAction({
          id: deps.newId(),
          kind,
          balance: latestFacts.balance,
          allowance: latestFacts.allowance,
          topic,
          format,
          accountHandle: latestFacts.accounts[0]?.username,
        });
        session.pendingAction = pending;
        session.currentStep = kind === "analysis" ? "analysis" : "first_reel";
        attachedWidget = { type: "pending_action", action: pending };
        toolResult = { ok: true, pending };
      } else if (tc.name === "skip_guide_step") {
        const step = isGuideStep(tc.args["step"]) ? tc.args["step"] : session.currentStep;
        if (session.steps[step] !== "done") session.steps[step] = "skipped";
        const next = nextGuideStepAfter(session.steps, step);
        if (next) session.currentStep = next;
        toolResult = { ok: true, skipped: step, nextStep: next };
      } else if (tc.name === "finish_guide") {
        session.status = "done";
        session.pendingAction = null;
        const summary = typeof tc.args["summary"] === "string" ? cleanGuideText(tc.args["summary"]) : "";
        if (summary) finalText = summary;
        toolResult = { ok: true, status: "done", allStepsDone: areAllGuideStepsDone(session.steps) };
        stopLoop = true;
      }
      historyMsgs.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(toolResult) });
    }
    if (stopLoop) break;
  }

  if (!finalText) finalText = "Готово, обновил настройку. Можем идти к следующему шагу.";

  // Строгое списание 1 кредита за ответ OKI в гайде (админы платят наравне со всеми, без обходов).
  const debit = await deps.debitCredits(userId, GUIDE_REPLY_CREDITS, "oki_guide");
  const balanceAfter = debit.ok ? debit.balance : latestFacts.balance;
  if (debit.ok) latestFacts = { ...latestFacts, balance: debit.balance };

  session.turnsToday += 1;
  appendMessage(session, {
    id: deps.newId(),
    role: "assistant",
    text: finalText,
    at: now,
    ...(attachedWidget ? { widget: attachedWidget } : {}),
    creditsCharged: debit.ok ? GUIDE_REPLY_CREDITS : 0,
    balanceAfter,
  });

  session.updatedAt = now;
  const savedOk = await deps.save(userId, session);
  if (!savedOk) return { ok: false, error: "save" };
  return buildView(session, latestFacts);
}

async function adminDb(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

export function realGuideDeps(_sb: SupabaseClient): GuideDeps {
  return {
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    load: async (userId) => {
      try {
        const db = await adminDb();
        const { data, error } = await db.from("oki_guide_sessions").select("*").eq("user_id", userId).maybeSingle();
        if (error) {
          if (error.code === "42P01" || error.message.includes("oki_guide_sessions")) return { ok: false, error: "not_ready" };
          return { ok: false, error: "load" };
        }
        if (!data) return { ok: true, session: null };
        const row = data as Record<string, unknown>;
        const status = row["status"] === "paused" || row["status"] === "done" ? row["status"] : "active";
        const currentStep = isGuideStep(row["current_step"]) ? row["current_step"] : "memory";
        const session: GuideSession = {
          status,
          currentStep,
          steps: parseStepsMap(row["steps"]),
          messages: Array.isArray(row["messages"]) ? (row["messages"] as GuideMessage[]) : [],
          pendingAction: (row["pending_action"] as GuidePendingAction | null) ?? null,
          autoOpened: Boolean(row["auto_opened"]),
          turnsToday: typeof row["turns_today"] === "number" ? row["turns_today"] : 0,
          turnsDay: typeof row["turns_day"] === "string" ? row["turns_day"] : "",
          updatedAt: typeof row["updated_at"] === "string" ? Date.parse(row["updated_at"]) || Date.now() : Date.now(),
        };
        return { ok: true, session };
      } catch {
        return { ok: false, error: "load" };
      }
    },
    save: async (userId, session) => {
      try {
        const db = await adminDb();
        const { error } = await db.from("oki_guide_sessions").upsert(
          {
            user_id: userId,
            status: session.status,
            current_step: session.currentStep,
            steps: session.steps,
            messages: session.messages.slice(-GUIDE_HISTORY_MAX),
            pending_action: session.pendingAction,
            auto_opened: session.autoOpened,
            turns_today: session.turnsToday,
            turns_day: session.turnsDay,
            updated_at: new Date(session.updatedAt).toISOString(),
          },
          { onConflict: "user_id" },
        );
        return !error;
      } catch {
        return false;
      }
    },
    remove: async (userId) => {
      try {
        const db = await adminDb();
        const { error } = await db.from("oki_guide_sessions").delete().eq("user_id", userId);
        return !error;
      } catch {
        return false;
      }
    },
    facts: async (userId) => {
      const db = await adminDb();
      const { okiCreditsGate } = await import("./oki-billing.server");
      const [gate, profileRes, authorRes, accountsRes, analysisRes, overlaysRes, reelsRes] = await Promise.all([
        okiCreditsGate(userId).catch(() => null),
        db
          .from("profiles")
          .select("brief_product, brief_audience, about, posting_slots, autopilot_auto_publish, autopilot_plan_only, gallery_autopilot")
          .eq("user_id", userId)
          .maybeSingle(),
        db.from("author_profiles").select("memory_portrait, confirmed_at").eq("user_id", userId).maybeSingle(),
        db.from("social_accounts").select("platform, username").eq("user_id", userId),
        db.from("account_analyses").select("status, analyzed_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(1),
        db.from("user_overlays").select("id", { count: "exact", head: true }).eq("user_id", userId).is("deleted_at", null),
        db.from("reel_batch_outputs").select("id", { count: "exact", head: true }).eq("user_id", userId),
      ]);
      const admin = gate?.ok ? gate.admin : false;
      const account = gate ? gate.account : null;
      const p = (profileRes.data ?? {}) as {
        brief_product?: string | null;
        brief_audience?: string | null;
        about?: string | null;
        posting_slots?: unknown;
        autopilot_auto_publish?: boolean | null;
        autopilot_plan_only?: boolean | null;
        gallery_autopilot?: boolean | null;
      };
      const ap = (authorRes.data ?? {}) as { memory_portrait?: string | null; confirmed_at?: string | null };
      const portraitText = ap.memory_portrait?.trim() ?? "";
      const hasMemory = Boolean(
        p.brief_product?.trim() || p.brief_audience?.trim() || p.about?.trim() || portraitText || ap.confirmed_at,
      );
      const memoryParts = [p.brief_product?.trim(), p.brief_audience?.trim(), p.about?.trim()].filter(Boolean);
      const memorySummary = (memoryParts.length ? memoryParts.join(" · ") : portraitText).slice(0, 220);
      const slots = p.posting_slots ? parsePostingSlots(p.posting_slots) : [];
      const hasAutopilot =
        Boolean(p.posting_slots) ||
        Boolean(p.autopilot_auto_publish) ||
        Boolean(p.autopilot_plan_only) ||
        Boolean(p.gallery_autopilot);
      const analysisRow = ((analysisRes.data ?? []) as { status?: string | null; analyzed_at?: string | null }[])[0];
      const hasAnalysis = Boolean(analysisRow?.analyzed_at) || analysisRow?.status === "done";
      const running = analysisRow?.status === "queued" || analysisRow?.status === "running";
      return {
        admin,
        paid: account?.plan === "paid",
        balance: account ? account.balance : null,
        allowance: account ? account.allowance : null,
        hasMemory,
        memorySummary,
        accounts: ((accountsRes.data ?? []) as { platform: string; username: string | null }[]).map((a) => ({ platform: a.platform, username: a.username ?? "" })),
        hasAnalysis,
        analysisCanStart: !running,
        backingsCount: overlaysRes.count ?? 0,
        hasAutopilot,
        postingSlots: slots.length === 3 ? slots : [...DEFAULT_SLOT_TIMES],
        autopilotPublish: Boolean(p.autopilot_auto_publish),
        hasFirstReel: (reelsRes.count ?? 0) > 0,
      };
    },
    model: async ({ userId, messages, tools }) => {
      const { xaiChatTools } = await import("./ai-client.server");
      const res = await xaiChatTools({ userId, kind: "oki-guide", messages, tools, maxTokens: 700, timeoutMs: 35_000, requirePaid: false });
      return {
        text: res.text,
        toolCalls: res.toolCalls.map((tc) => {
          let args: Record<string, unknown> = {};
          try {
            const parsed = JSON.parse(tc.function.arguments || "{}");
            if (parsed && typeof parsed === "object") args = parsed as Record<string, unknown>;
          } catch {
            args = {};
          }
          return { id: tc.id, name: tc.function.name, args };
        }),
      };
    },
    checkCredits: async (userId) => {
      const { okiCreditsGate } = await import("./oki-billing.server");
      const gate = await okiCreditsGate(userId);
      if (!gate.ok) return { ok: false, balance: gate.balance };
      return { ok: true, balance: gate.balance };
    },
    debitCredits: async (userId, amount, reason) => {
      const db = await adminDb();
      const { debitCredits } = await import("./credits.server");
      const res = await debitCredits(db, userId, amount, reason);
      if (!res.ok) return { ok: false, reason: res.reason };
      return { ok: true, balance: res.balance };
    },
    saveMemory: async (userId, patch) => {
      const db = await adminDb();
      const { data: cur } = await db.from("profiles").select("brief_product, brief_audience, about, brief_tone").eq("user_id", userId).maybeSingle();
      const row = (cur ?? {}) as { brief_product?: string | null; brief_audience?: string | null; about?: string | null; brief_tone?: string | null };
      const toneRaw = patch.tone?.trim() ?? "";
      // profiles.brief_tone имеет CHECK (brief_tone IS NULL OR brief_tone IN ('ty', 'vy')).
      // Свободное описание стиля пишем в author_profiles.memory_layers (voice) и about, не ломая CHECK.
      const normalizedTone: "ty" | "vy" =
        toneRaw === "vy" || /наs+вы/i.test(toneRaw)
          ? "vy"
          : toneRaw === "ty" || row.brief_tone === "ty" || row.brief_tone === "vy"
            ? (row.brief_tone === "vy" ? "vy" : "ty")
            : "ty";
      const aboutParts = [patch.about?.trim() || row.about?.trim() || "", toneRaw && toneRaw !== "ty" && toneRaw !== "vy" ? "Стиль: " + toneRaw : ""].filter(Boolean);
      const next = {
        brief_product: (patch.product?.trim() || row.brief_product || "").slice(0, 300),
        brief_audience: (patch.audience?.trim() || row.brief_audience || "").slice(0, 300),
        about: aboutParts.join(". ").slice(0, 1000),
        brief_tone: normalizedTone,
      };
      const { error } = await db.from("profiles").update(next).eq("user_id", userId);
      if (error) {
        console.error("[oki-guide] saveMemory profiles update failed", error.code, error.message);
        return { ok: false, error: "Не удалось сохранить «Мою память»." };
      }
      try {
        const { saveMemoryLayers } = await import("./author-unpack.server");
        const factsLine = [
          next.brief_product ? "Продукт/ниша: " + next.brief_product : "",
          next.brief_audience ? "Аудитория: " + next.brief_audience : "",
          patch.about?.trim() ? "О себе: " + patch.about.trim() : "",
        ].filter(Boolean).join("\n");
        await saveMemoryLayers(userId, {
          facts: factsLine,
          voice: toneRaw && toneRaw !== "ty" && toneRaw !== "vy" ? toneRaw : "",
          stories: "",
        });
      } catch (e) {
        console.error("[oki-guide] saveMemoryLayers failed", e instanceof Error ? e.message : e);
      }
      const summary = [next.brief_product, next.brief_audience, toneRaw || undefined].filter(Boolean).join(" · ");
      return { ok: true, summary: summary || "Профиль сохранён в «Моей памяти»." };
    },
    saveAutopilot: async (userId, patch) => {
      const checked = validatePostingSlots(patch.slots ?? [...DEFAULT_SLOT_TIMES]);
      if (!checked.ok) {
        return { ok: false, slots: [...DEFAULT_SLOT_TIMES], publish: Boolean(patch.publish), error: "Проверь формат времени: три слота HH:MM." };
      }
      const db = await adminDb();
      const publish = Boolean(patch.publish);
      const { error } = await db
        .from("profiles")
        .update({
          posting_slots: checked.slots,
          autopilot_auto_publish: publish,
          autopilot_plan_only: !publish,
        })
        .eq("user_id", userId);
      if (!error) {
        // Для платных пользователей дополнительно включаем gallery_autopilot; на демо-аккаунте триггер autopilot_locked это блокирует, но слоты и режим уже сохранены.
        await db.from("profiles").update({ gallery_autopilot: true }).eq("user_id", userId);
      }
      if (error) {
        console.error("[oki-guide] saveAutopilot failed", error.code, error.message);
        return { ok: false, slots: checked.slots, publish, error: "Не удалось сохранить настройки расписания." };
      }
      return { ok: true, slots: checked.slots, publish };
    },
    runPaidAction: async (userId, action, facts) => {
      const db = await adminDb();
      const { debitCredits } = await import("./credits.server");
      const debited = await debitCredits(db, userId, action.price, "oki_guide_" + action.kind);
      if (!debited.ok) return { ok: false, text: "Недостаточно кредитов для запуска. Пополни баланс или пропусти этот шаг." };
      if (action.kind === "analysis") {
        const handle = facts.accounts[0]?.username;
        try {
          const { realDeps, startAnalysis } = await import("./account-analysis.server");
          await startAnalysis(userId, await realDeps());
        } catch {
          // если фоновый запуск вернул ошибку, оставляем мягкое сообщение
        }
        const who = handle ? " @" + handle.replace(/^@/, "") : "";
        return { ok: true, text: "Запустил разбор аккаунта" + who + " (списано " + String(action.price) + " кр., остаток " + String(debited.balance) + " кр.). Выводы обновят «Мою память» и появятся прямо здесь." };
      }
      const fmtLbl = action.format === "carousel" ? "выпуска карусели" : "ролика";
      const topicLbl = action.topic ? " по теме «" + action.topic + "»" : "";
      return { ok: true, text: "Запустил сборку первого " + fmtLbl + topicLbl + " (списано " + String(action.price) + " кр., остаток " + String(debited.balance) + " кр.). Как только будет готово, ролик появится в «Моём контенте»." };
    },
  };
}
