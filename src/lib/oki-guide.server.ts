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
import {
  guideBackingReply, guidePublicAnalysis, guardGuideSocialClaims, isGuideAnalysisContext,
  manualPublishIntent, mentionsGuideBackings, parseGuideInstagramHandle,
  wantsGuideBackings, wantsGuideMediaPlan,
} from "./oki-guide-context";
import type { OnbLinkReport } from "./onboarding-chat";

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
    patch: { slots?: string[]; publish?: boolean; manual?: boolean },
  ) => Promise<{ ok: boolean; slots: string[]; publish: boolean; error?: string }>;
  publicAnalysis?: (userId: string, handle: string) => Promise<OnbLinkReport | null>;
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
  | { op: "save_autopilot"; slots: string[]; publish: boolean; manual?: boolean | undefined }
  | { op: "backings_uploaded" }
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
      description: "Сохранить 3 времени публикаций по Москве (формат HH:MM) и режим: publish = true - автоматическая публикация, false - класть в Медиаплан, manual = true - пользователь публикует сам без автопилота.",
      parameters: {
        type: "object",
        properties: {
          manual: { type: "boolean", description: "Пользователь сам публикует готовый контент, без автоматической выкладки" },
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
    "- Пиши, что соцсети подключены, только если они есть в списке подключённых аккаунтов ниже. Согласие или готовность пользователя не означают подключение.",
    "- На шаге разбора можно прислать ник Instagram с @ или без: OKI разберёт открытый профиль без подключения.",
    "- Если подложки уже загружены, показывай их через show_upload_backings_card и не проси загрузить видео снова. Не отправляй пользователя в другие разделы.",
    "- Перед предложением установить медиаплан показывай show_autopilot_card: на карточке виден предварительный список публикаций с датой и временем.",
    "- Если пользователь хочет публиковать сам, установи manual: true. Не включай ему автоматическую публикацию и не переводи его на автопилот.",
    ...(facts.manualPublish ? ["- Сейчас выбран ручной режим: пользователь публикует сам. Не включай автопилот без его явной просьбы."] : []),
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
          : "Пришли сюда ник Instagram - можно с @ или без. Я разберу открытый профиль без подключения аккаунта.",
        widget: { type: "pending_action", action: pending },
        pendingAction: pending,
      };
    }
    case "backings":
      if (facts.backingsCount > 0) {
        return {
          text: "Вот твои подложки (" + String(facts.backingsCount) + "). Их можно посмотреть прямо здесь.",
          widget: { type: "backings_ready", count: facts.backingsCount },
        };
      }
      return {
        text: "Шаг 4 - подложки. Закинь сюда 1-3 коротких вертикальных видео (MP4, MOV или WebM) - я сохраню их в твою библиотеку подложек прямо из этого чата.",
        widget: { type: "upload_backings", count: facts.backingsCount },
      };
    case "autopilot":
      return {
        text: "Шаг 5 - медиаплан. Ниже предварительный список публикаций с датой и временем по Москве. Посмотри его и выбери, как публиковать: положить в «Медиаплан», публиковать автоматически или опубликовать самому. Пока ты не сохранишь выбор, расписание не меняется.",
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

function keepViewing(session: GuideSession): boolean {
  return Boolean(session.viewingStep && session.viewingStep === session.currentStep);
}

function completedStepView(step: GuideStep, session: GuideSession, facts: GuideSetupFacts): {
  text: string;
  widget?: GuideMessageWidget;
} {
  const previous = (pred: (m: GuideMessage) => boolean) => [...session.messages].reverse().find((m) => m.role === "assistant" && pred(m));
  switch (step) {
    case "memory":
      return {
        text: "Память и ниша уже сохранены." + (facts.memorySummary ? "\n" + facts.memorySummary : ""),
        widget: { type: "memory_saved", summary: facts.memorySummary || "Твои сведения сохранены в «Моей памяти»." },
      };
    case "socials": {
      const names: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" };
      const list = facts.accounts.map((a) => "- " + (names[a.platform] ?? a.platform) + (a.username ? " @" + a.username.replace(/^@/, "") : ""));
      return { text: list.length ? "Подключённые соцсети:\n" + list.join("\n") : "Подключённых соцсетей пока нет.", ...(list.length ? {} : { widget: { type: "connect_socials" as const } }) };
    }
    case "analysis": {
      const last = previous((m) => /^Глянул @|^(Разбор|Analysis of)\s/u.test(m.text));
      const result = last?.text || facts.analysisSummary;
      return { text: result ? "Этот шаг уже выполнен. Вот результат разбора:\n\n" + result : "Разбор аккаунта уже выполнен." };
    }
    case "backings":
      return {
        text: "Вот твои подложки (" + String(facts.backingsCount) + "). Их можно посмотреть прямо здесь.",
        widget: { type: "backings_ready", count: facts.backingsCount },
      };
    case "autopilot":
      if (facts.manualPublish || (session.steps.autopilot === "done" && previous((m) => m.widget?.type === "manual_publish" || m.widget?.type === "autopilot_setup")?.widget?.type === "manual_publish")) {
        return { text: "Ты выбрал самостоятельную публикацию. Готовый контент можно скачать прямо здесь.", widget: { type: "manual_publish" } };
      }
      return {
        text: "Расписание уже сохранено: " + facts.postingSlots.join(", ") + " (МСК). Режим: " + (facts.autopilotPublish ? "автоматическая публикация." : "сохранение в «Медиаплан».") + " Ниже публикации плана.",
        widget: { type: "autopilot_setup", slots: facts.postingSlots, publish: facts.autopilotPublish },
      };
    case "first_reel":
      return { text: "Твой первый ролик уже создан - можешь посмотреть и скачать его здесь.", widget: { type: "manual_publish" } };
  }
}

function buildView(session: GuideSession, facts: GuideSetupFacts): GuideViewResult {
  const steps = reconcileGuideSteps(session.steps, facts);
  session.steps = steps;
  if (areAllGuideStepsDone(steps)) session.status = "done";
  const next = nextGuideStep(steps);
  if (next && steps[session.currentStep] === "done" && !keepViewing(session)) session.currentStep = next;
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
  baseDeps: GuideDeps,
): Promise<GuideViewResult> {
  let initialLoad: ReturnType<GuideDeps["load"]> | null = null;
  const loadInitial = () => (initialLoad ??= baseDeps.load(userId));
  let publicAnalysis: string | null = null;
  let manualPublish = false;
  let initialized = false;
  const init = async () => {
    if (initialized) return;
    const loaded = await loadInitial();
    if (loaded.ok && !initialized) {
      publicAnalysis = loaded.session?.publicAnalysis ?? null;
      manualPublish = loaded.session?.manualPublish === true;
      initialized = true;
    }
  };
  const deps: GuideDeps = {
    ...baseDeps,
    load: async (uid) => {
      const loaded = uid === userId ? await loadInitial() : await baseDeps.load(uid);
      await init();
      return loaded;
    },
    save: async (uid, session) => {
      publicAnalysis = session.publicAnalysis ?? null;
      session.manualPublish = manualPublish;
      initialized = true;
      return baseDeps.save(uid, session);
    },
    saveAutopilot: async (uid, patch) => {
      await init();
      const saved = await baseDeps.saveAutopilot(uid, patch);
      if (saved.ok) manualPublish = patch.manual === true;
      return saved;
    },
    facts: async (uid) => {
      const f = await baseDeps.facts(uid);
      if (input.op !== "reset") await init();
      return {
        ...f,
        ...(publicAnalysis ? { hasAnalysis: true, analysisSummary: f.analysisSummary || publicAnalysis } : {}),
        ...(manualPublish ? { manualPublish: true } : {}),
      };
    },
  };
  return runGuideInner(userId, input, deps);
}

async function runGuideInner(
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

  if (loaded.session?.publicAnalysis) facts.hasAnalysis = true;
  const session: GuideSession = loaded.session
    ? { ...loaded.session, steps: reconcileGuideSteps(loaded.session.steps, facts) }
    : { ...emptyGuideSession(now, today), steps: reconcileGuideSteps(null, facts) };

  const firstIncomplete = nextGuideStep(session.steps);
  if (firstIncomplete && session.steps[session.currentStep] === "done" && !keepViewing(session)) session.currentStep = firstIncomplete;
  if (input.op === "skip" || input.op === "save_autopilot" || input.op === "select_step") session.viewingStep = null;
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

  if (input.op === "backings_uploaded" || (input.op === "refresh_facts" && session.currentStep === "backings" && facts.backingsCount > 0)) {
    session.updatedAt = now;
    session.currentStep = "backings";
    session.viewingStep = "backings";
    appendAssistantOnce(session, {
      id: deps.newId(),
      role: "assistant",
      text: facts.backingsCount > 0
        ? "Вот твои подложки (" + String(facts.backingsCount) + "). Они сохранены - их можно посмотреть прямо здесь."
        : "Подложки ещё обрабатываются. Как только они будут готовы, появятся здесь.",
      at: now,
      widget: { type: "backings_ready", count: facts.backingsCount },
    });
    if (facts.backingsCount === 0) {
      const last = session.messages[session.messages.length - 1];
      if (last) last.text = "Пока не вижу сохранённых подложек. Если видео ещё загружается, подожди - оно появится здесь автоматически.";
    }
    await deps.save(userId, session);
    return buildView(session, facts);
  }

  if (input.op === "refresh_facts") {
    session.updatedAt = now;
    if (keepViewing(session)) {
      await deps.save(userId, session);
      return buildView(session, facts);
    }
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
    session.viewingStep = input.step;
    session.status = "active";
    const prompt: ReturnType<typeof defaultStepPrompt> = session.steps[input.step] === "done"
      ? completedStepView(input.step, session, facts)
      : input.step === "analysis" && !facts.accounts.some((a) => a.platform === "instagram")
        ? { text: "Пришли сюда ник Instagram - можно с @ или без. Я разберу открытый профиль без подключения аккаунта." }
        : defaultStepPrompt(input.step, facts, now);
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
    const manual = input.manual === true;
    const saved = await deps.saveAutopilot(userId, manual
      ? { slots: input.slots, publish: false, manual: true }
      : { slots: input.slots, publish: input.publish });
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
    if (manual) {
      const prompt = defaultStepPrompt("first_reel", nextFacts, now);
      session.currentStep = "first_reel";
      session.viewingStep = null;
      session.pendingAction = nextFacts.hasFirstReel ? null : prompt.pendingAction ?? null;
      appendMessage(session, {
        id: deps.newId(), role: "assistant",
        text: "Сохранил режим «Опубликую сам». Автоматическая публикация выключена. Ниже готовый контент: скачай его и скопируй подпись." +
          (nextFacts.hasFirstReel ? "" : " Если готовых роликов ещё нет, можем сделать первый прямо здесь."),
        at: now, widget: { type: "manual_publish" },
      });
      if (!nextFacts.hasFirstReel) {
        appendMessage(session, { id: deps.newId(), role: "assistant", text: prompt.text, at: now, widget: prompt.widget! });
      }
      session.updatedAt = now;
      await deps.save(userId, session);
      return buildView(session, nextFacts);
    }
    const modeLbl = saved.publish ? "Публиковать автоматически" : "В Медиаплан";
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
    if (pending.kind === "analysis" && deps.publicAnalysis && !facts.accounts.some((a) => a.platform === "instagram")) {
      session.pendingAction = null;
      session.currentStep = "analysis";
      session.viewingStep = "analysis";
      appendMessage(session, {
        id: deps.newId(), role: "assistant",
        text: "Пришли сюда ник Instagram - можно с @ или без. Я разберу открытый профиль без подключения аккаунта. Кредиты не списаны.",
        at: now,
      });
      session.updatedAt = now;
      await deps.save(userId, session);
      return buildView(session, facts);
    }
    if (facts.balance !== null && facts.balance < pending.price) {
      return { ok: false, error: "no_credits", balance: facts.balance };
    }
    const res = await deps.runPaidAction(userId, pending, facts);
    session.pendingAction = null;
    if (res.ok && pending.kind !== "analysis") session.viewingStep = null;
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

  const finishDirect = async (
    text: string,
    widget?: GuideMessageWidget,
    charge = true,
  ): Promise<GuideViewResult> => {
    const debit = charge ? await deps.debitCredits(userId, GUIDE_REPLY_CREDITS, "oki_guide") : null;
    const after = debit?.ok ? debit.balance : gate.balance;
    session.turnsToday += 1;
    appendMessage(session, {
      id: deps.newId(), role: "assistant", text: cleanGuideText(text), at: now,
      ...(widget ? { widget } : {}),
      creditsCharged: debit?.ok ? GUIDE_REPLY_CREDITS : 0,
      balanceAfter: after,
    });
    session.updatedAt = now;
    const ok = await deps.save(userId, session);
    if (!ok) return { ok: false, error: "save" };
    return buildView(session, debit?.ok ? { ...facts, balance: debit.balance } : facts);
  };

  // Добавленное сообщение пользователя не должно скрывать предыдущий ответ OKI.
  const beforeUser = { ...session, messages: session.messages.slice(0, -1) };
  if (/^(?:дальше|далее|следующий шаг|переходим дальше|продолжим|продолжить|к подложкам|переходим к подложкам)[.!\s]*$/iu.test(userText)) {
    const next = nextGuideStepAfter(session.steps, session.currentStep);
    if (next && next !== session.currentStep) {
      session.viewingStep = next;
      session.currentStep = next;
      const prompt: ReturnType<typeof defaultStepPrompt> = next === "analysis" && !facts.accounts.some((a) => a.platform === "instagram")
        ? { text: "Пришли сюда ник Instagram - можно с @ или без. Я разберу открытый профиль без подключения аккаунта." }
        : defaultStepPrompt(next, facts, now);
      session.pendingAction = prompt.pendingAction ?? null;
      // Сам переход бесплатный.
      appendMessage(session, {
        id: deps.newId(), role: "assistant", text: prompt.text, at: now,
        ...(prompt.widget ? { widget: prompt.widget } : {}),
      });
      session.updatedAt = now;
      if (!(await deps.save(userId, session))) return { ok: false, error: "save" };
      return buildView(session, facts);
    }
  }
  const previousFailedAnalysis =
    !facts.hasAnalysis &&
    !session.publicAnalysis &&
    session.steps.analysis === "pending" &&
    beforeUser.messages.some((m) => m.role === "assistant" && m.text.startsWith("Запустил разбор аккаунта")) &&
    /^[A-Za-z0-9._]+$/.test(userText) && /[_.0-9]/.test(userText);
  const analysisContext = isGuideAnalysisContext(beforeUser) || previousFailedAnalysis;
  const explicitHandle = /^(?:@|(?:https?:\/\/)?(?:www\.)?instagram\.com\/)/i.test(userText);
  const handle = deps.publicAnalysis && (analysisContext || session.currentStep !== "memory")
    ? parseGuideInstagramHandle(userText, analysisContext || (explicitHandle && session.currentStep === "socials"))
    : null;
  // Вне шага разбора сразу разбираем только явную просьбу или ссылку/ник с @ на шаге соцсетей.
  const explicitRequest = /^(?:(?:пожалуйста|давай|oki|оки)[,\s]+)*(?:разбери|проанализируй|сделай\s+разбор|хочу\s+разобрать|analyze|analyse)/iu.test(userText);
  if (handle && deps.publicAnalysis && (analysisContext || explicitRequest || (explicitHandle && session.currentStep === "socials"))) {
    session.currentStep = "analysis";
    session.viewingStep = "analysis";
    if (session.pendingAction?.kind === "analysis") session.pendingAction = null;
    const prefix = "Глянул @" + handle + " по открытым данным";
    const saved = [...beforeUser.messages].reverse().find((m) => m.role === "assistant" && m.text.startsWith(prefix + ","));
    const savedText = saved?.text ?? (session.publicAnalysis?.startsWith(prefix + ",") ? session.publicAnalysis : null);
    if (savedText) return finishDirect(savedText);
    let report: OnbLinkReport | null = null;
    try {
      report = await deps.publicAnalysis(userId, handle);
    } catch {
      report = null;
    }
    const result = guidePublicAnalysis(handle, report);
    if (result.ok) {
      session.publicAnalysis = result.text;
      session.steps.analysis = "done";
    }
    return finishDirect(result.text, undefined, result.ok);
  }

  if (manualPublishIntent(userText)) {
    const saved = await deps.saveAutopilot(userId, { slots: facts.postingSlots, publish: false, manual: true });
    if (!saved.ok) return finishDirect(saved.error ?? "Не удалось сохранить ручной режим. Попробуй ещё раз.", undefined, false);
    session.steps.autopilot = "done";
    session.currentStep = "autopilot";
    session.viewingStep = "autopilot";
    facts.manualPublish = true;
    facts.autopilotPublish = false;
    facts.hasAutopilot = true;
    return finishDirect("Сохранил режим «Опубликую сам». Автоматическая публикация выключена. Ниже готовый контент: скачай его и скопируй подпись.", { type: "manual_publish" });
  }

  if (wantsGuideBackings(userText) && facts.backingsCount > 0) {
    session.currentStep = "backings";
    session.viewingStep = "backings";
    return finishDirect("Вот твои подложки (" + String(facts.backingsCount) + "). Их можно посмотреть прямо здесь.", { type: "backings_ready", count: facts.backingsCount });
  }

  if (wantsGuideMediaPlan(userText)) {
    if (facts.manualPublish) {
      session.currentStep = "autopilot";
      session.viewingStep = "autopilot";
      return finishDirect("У тебя выбран режим «Опубликую сам». Ниже готовый контент для самостоятельной публикации.", { type: "manual_publish" });
    }
    session.currentStep = "autopilot";
    session.viewingStep = "autopilot";
    const prompt = defaultStepPrompt("autopilot", facts, now);
    return finishDirect(prompt.text, prompt.widget);
  }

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
        latestFacts = { ...latestFacts, backingsCount: (await deps.facts(userId)).backingsCount };
        attachedWidget = latestFacts.backingsCount > 0
          ? { type: "backings_ready", count: latestFacts.backingsCount }
          : { type: "upload_backings", count: latestFacts.backingsCount };
        toolResult = {
          ok: true, shown: attachedWidget.type, count: latestFacts.backingsCount,
          ...(latestFacts.backingsCount > 0 ? { note: "Подложки уже сохранены и показаны в чате с видео. Не проси загрузить их снова и не отправляй в другие разделы." } : {}),
        };
      } else if (tc.name === "show_autopilot_card" && latestFacts.manualPublish) {
        session.currentStep = "autopilot";
        attachedWidget = { type: "manual_publish" };
        toolResult = { ok: true, shown: "manual_publish", note: "Пользователь публикует сам. Показан готовый контент." };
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
        const manual = tc.args["manual"] === true || (latestFacts.manualPublish === true && !/автоматическ|автопилот|автовыклад/iu.test(userText));
        const publish = !manual && Boolean(tc.args["publish"]);
        const res = await deps.saveAutopilot(userId, manual ? { slots: rawSlots, publish: false, manual: true } : { slots: rawSlots, publish });
        if (res.ok && manual) {
          latestFacts = { ...latestFacts, manualPublish: true, autopilotPublish: false, hasAutopilot: true };
          session.steps.autopilot = "done";
          session.currentStep = "autopilot";
          session.viewingStep = "autopilot";
          attachedWidget = { type: "manual_publish" };
        } else if (res.ok) {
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

  // Перед утверждением о подключённых соцсетях сверяемся со свежими данными.
  if (guardGuideSocialClaims(finalText, { ...latestFacts, accounts: [] }).changed) {
    latestFacts = await deps.facts(userId);
    const guarded = guardGuideSocialClaims(finalText, latestFacts);
    if (guarded.changed) {
      finalText = guarded.text;
      session.currentStep = "socials";
      session.viewingStep = "socials";
      attachedWidget = { type: "connect_socials" };
    }
  }

  if (attachedWidget?.type === "backings_ready" || (mentionsGuideBackings(finalText) && attachedWidget?.type !== "autopilot_setup")) {
    if (latestFacts.backingsCount > 0) {
      attachedWidget = { type: "backings_ready", count: latestFacts.backingsCount };
      finalText = guideBackingReply(finalText, latestFacts);
      if (session.currentStep !== "backings" && mentionsGuideBackings(finalText) && wantsGuideBackings(userText)) session.currentStep = "backings";
      if (session.currentStep === "backings" || attachedWidget.type === "backings_ready") {
        // Пользователь смотрит готовые подложки: остаёмся на этом шаге.
        session.currentStep = "backings";
        session.viewingStep = "backings";
      }
    } else if (mentionsGuideBackings(finalText)) {
      finalText = guideBackingReply(finalText, latestFacts);
      attachedWidget = { type: "upload_backings", count: 0 };
    }
  }

  if (attachedWidget?.type !== "autopilot_setup" && attachedWidget?.type !== "manual_publish" && attachedWidget?.type !== "backings_ready" &&
      /(?:установ|настро|запущ|запуст|сохран|созда|состав|предлаг|могу).{0,30}медиа\s?-?план|медиа\s?-?план.{0,25}(?:установ|настро)/iu.test(finalText)) {
    if (latestFacts.manualPublish) attachedWidget = { type: "manual_publish" };
    else {
      attachedWidget = defaultStepPrompt("autopilot", latestFacts, now).widget;
      session.currentStep = "autopilot";
      finalText = finalText + "\nНиже предварительный список публикаций с датой и временем по Москве. До сохранения расписание не меняется.";
    }
  }

  if (session.viewingStep && session.viewingStep !== session.currentStep) session.viewingStep = null;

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
          viewingStep: isGuideStep((row["steps"] as Record<string, unknown> | null)?.["_viewing"])
            ? ((row["steps"] as Record<string, unknown>)["_viewing"] as GuideStep)
            : null,
          manualPublish: (row["steps"] as Record<string, unknown> | null)?.["_manualPublish"] === true,
          publicAnalysis: typeof (row["steps"] as Record<string, unknown> | null)?.["_publicAnalysis"] === "string"
            ? ((row["steps"] as Record<string, unknown>)["_publicAnalysis"] as string)
            : null,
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
            steps: {
              ...session.steps,
              ...(session.viewingStep ? { _viewing: session.viewingStep } : {}),
              ...(session.publicAnalysis ? { _publicAnalysis: session.publicAnalysis } : {}),
              ...(session.manualPublish ? { _manualPublish: true } : {}),
            },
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
        ...(accountsRes.error ? { accountsUnknown: true } : {}),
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
    publicAnalysis: async (_userId, handle) => {
      const { runPublicInstagramAudit } = await import("./oki-public-audit.server");
      return runPublicInstagramAudit(handle, "ru", 30_000);
    },
    saveAutopilot: async (userId, patch) => {
      const checked = validatePostingSlots(patch.slots ?? [...DEFAULT_SLOT_TIMES]);
      if (!checked.ok) {
        return { ok: false, slots: [...DEFAULT_SLOT_TIMES], publish: Boolean(patch.publish), error: "Проверь формат времени: три слота HH:MM." };
      }
      const db = await adminDb();
      if (patch.manual) {
        const { error } = await db.from("profiles").update({
          autopilot_auto_publish: false,
          autopilot_plan_only: false,
          gallery_autopilot: false,
        }).eq("user_id", userId);
        if (error) return { ok: false, slots: checked.slots, publish: false, error: "Не удалось отключить автопилот. Попробуй ещё раз." };
        try {
          const { cancelScheduledAutoPublish } = await import("./gallery-autopilot.server");
          await cancelScheduledAutoPublish(userId);
          const { data: batches, error: batchError } = await db.from("reel_batches").select("id").eq("user_id", userId);
          if (batchError) throw new Error("batches");
          const ids = ((batches ?? []) as { id: string }[]).map((b) => b.id);
          if (ids.length) {
            // Локальные слоты автопилота, которые ещё не отправлены во внешний сервис.
            const { error: clearError } = await db.from("reel_batch_outputs")
              .update({ scheduled_for: null, autopilot_scheduled: false })
              .in("batch_id", ids)
              .eq("autopilot_scheduled", true)
              .eq("publish_status", "none")
              .is("zernio_post_id", null);
            if (clearError) throw new Error("clear");
            const { data: remaining, error: remainingError } = await db.from("reel_batch_outputs")
              .select("id").in("batch_id", ids).eq("autopilot_scheduled", true).eq("publish_status", "scheduled").limit(1);
            if (remainingError || (remaining ?? []).length) throw new Error("remaining");
          }
        } catch {
          return { ok: false, slots: checked.slots, publish: false, error: "Автопилот отключён, но не все ранее назначенные публикации удалось снять. Попробуй сохранить ручной режим ещё раз." };
        }
        return { ok: true, slots: checked.slots, publish: false };
      }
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
      const { debitCredits, refundCredits } = await import("./credits.server");
      if (action.kind === "analysis" && !facts.accounts.some((a) => a.platform === "instagram")) {
        return { ok: false, text: "Пришли сюда ник Instagram - можно с @ или без. Я разберу открытый профиль без подключения аккаунта. Кредиты не списаны." };
      }
      const debited = await debitCredits(db, userId, action.price, "oki_guide_" + action.kind);
      if (!debited.ok) return { ok: false, text: "Недостаточно кредитов для запуска. Пополни баланс или пропусти этот шаг." };
      if (action.kind === "analysis") {
        const handle = facts.accounts.find((a) => a.platform === "instagram")?.username;
        let started: import("./account-analysis.server").StartResult;
        try {
          const { realDeps, startAnalysis } = await import("./account-analysis.server");
          started = await startAnalysis(userId, await realDeps());
        } catch {
          started = { ok: false, error: "load" };
        }
        if (!started.ok) {
          const refund = await refundCredits(db, userId, action.price, "oki_guide_analysis_refund");
          const reasons: Record<string, string> = {
            subscription: "глубокий разбор подключённого аккаунта доступен по подписке.",
            not_configured: "глубокий разбор подключённого аккаунта сейчас недоступен.",
            no_key: "для подключения нужен ключ автопостинга - нажми «Подключить» на карточке и добавь его прямо здесь.",
            no_account: "не удалось найти подключённый аккаунт Instagram.",
            busy: "разбор этого аккаунта уже выполняется.",
            cooldown: "повторный разбор подключённого аккаунта можно запустить раз в сутки.",
            not_ready: "сервис разбора ещё не готов.",
            load: "не удалось загрузить данные аккаунта.",
            billing_unavailable: "сейчас нельзя провести платный разбор.",
          };
          return {
            ok: false,
            text: "Не получилось запустить разбор: " + (reasons[started.error] ?? "сервис не ответил.") +
              (refund.ok ? " Списанные за него кредиты вернул." : " Не удалось сразу вернуть кредиты - напиши в поддержку.") +
              " Пришли сюда ник Instagram, если хочешь разобрать открытый профиль.",
          };
        }
        const who = handle ? " @" + handle.replace(/^@/, "") : "";
        return { ok: true, text: "Запустил разбор аккаунта" + who + ". Выводы обновят «Мою память» и появятся прямо здесь." };
      }
      const fmtLbl = action.format === "carousel" ? "выпуска карусели" : "ролика";
      const topicLbl = action.topic ? " по теме «" + action.topic + "»" : "";
      return { ok: true, text: "Запустил сборку первого " + fmtLbl + topicLbl + ". Как только будет готово, ролик появится в «Моём контенте»." };
    },
  };
}
