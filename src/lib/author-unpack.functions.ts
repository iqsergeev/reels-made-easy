/**
 * «Распаковка» с OKI: серверные функции раздела ?section=unpack.
 * Пишет только сервер (service_role) после проверки сессии, человек читает своё.
 * Прогресс сохраняется после каждого ответа: распаковку можно бросить и продолжить.
 */
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  SCENARIO_TYPES,
  cleanAnswer,
  deepLeft,
  firstToShoot,
  goalFromAnswers,
  isExpressMode,
  maxFollowups,
  pickFollowup,
  mergeEdited,
  nextDeepBatch,
  nextTopic,
  nicheFromAuthor,
  parseAuthorProfile,
  parseCurrent,
  presentCurrentQuestion,
  parseScenarios,
  parseTopics,
  unpackQuestionLang,
  shouldSeedInterviewQuestion,
  stageProgress,
  topicById,
  topicQuestion,
  heuristicReplyCheck,
  decideTurnAction,
  clarifyReply,
  reactionOnly,
  looksLikeSkip,
  EXPRESS_MARK,
  EXPRESS_TOPICS,
  DEEP_SCENARIOS_ONLY_FULL_RU,
  type ExpressKit,
  FULL_UNPACK_NEEDS_PLAN_EN,
  FULL_UNPACK_NEEDS_PLAN_RU,
  type AuthorProfile,
  type CurrentQuestion,
  type Scenario,
  type BlogGoal,
  type Topics,
} from "./author-unpack";

export type AuthorUnpackState = {
  ok: true;
  /** false - таблиц ещё нет: раздел показывает «скоро». */
  available: boolean;
  started: boolean;
  stage: "quick" | "deep";
  /** express - 6 быстрых вопросов (~5 минут), full - обычная распаковка. */
  mode: "express" | "full";
  /** Профиль собран экспрессом: черновик без полной привязки к нише. */
  draft: boolean;
  /** Сколько вопросов в экспрессе у этого человека: бесплатный - 5, подписчик и владелец - 6. */
  expressLimit: number;
  /** Можно дойти до полной распаковки из экспресса (подписка или владелец); иначе - карточка подписки. */
  canFull: boolean;
  status: "interview" | "review" | "confirmed";
  current: CurrentQuestion | null;
  progress: { done: number; total: number };
  history: { topic: string; question: string; answer: string; followup: boolean }[];
  profile: AuthorProfile | null;
  confirmed: boolean;
  /** Профиль надо собрать (интервью этапа закончено, а профиля по нему ещё нет). */
  needsProfile: boolean;
  deepLeft: number;
  scenarios: Scenario[];
  firstScenario: number;
  scenariosAt: string | null;
  /** Результат экспресса: хуки-заголовки, текст на подложку и призыв (пока не собран - null). */
  kit: ExpressKit | null;
  /** Сколько подложек загружено в «Цехе» (null - неизвестно). */
  backings: number | null;
};

export type AuthorUnpackResult = AuthorUnpackState | { ok: false; error: string };

const FAIL = "Не получилось. Попробуй ещё раз через минуту.";
const langSchema = z.enum(["ru", "en"]).default("ru");

async function server() {
  return import("./author-unpack.server");
}

/** Состояние распаковки: его же читает MCP-сервер. */
export async function buildState(userId: string): Promise<AuthorUnpackResult> {
  const s = await server();
  const res = await s.loadAuthorRow(userId);
  if (!res) {
    return {
      ok: true,
      available: false,
      started: false,
      stage: "quick",
      mode: "full",
      draft: false,
      expressLimit: EXPRESS_TOPICS.length,
      canFull: true,
      status: "interview",
      current: null,
      progress: { done: 0, total: 7 },
      history: [],
      profile: null,
      confirmed: false,
      needsProfile: false,
      deepLeft: 0,
      scenarios: [],
      firstScenario: 0,
      scenariosAt: null,
      kit: null,
      backings: null,
    };
  }
  const row = res.row;
  const answers = row ? await s.loadAnswers(userId) : [];
  const topics = parseTopics(row?.topics);
  const batch = Array.isArray(row?.batch) ? (row?.batch as string[]) : [];
  const stage = row?.stage === "deep" ? "deep" : "quick";
  const status = row?.status ?? "interview";
  const stored = parseCurrent(row?.current);
  const profile = parseAuthorProfile(row?.profile);
  const scenarios = parseScenarios(row?.scenarios);
  const plan = await s.loadExpressPlan(userId);
  const goal = goalFromAnswers(answers);
  const express = isExpressMode(stage, batch);
  const current =
    stored && status === "interview"
      ? presentCurrentQuestion(stored, unpackQuestionLang(stored.text), express, goal)
      : stored;
  return {
    ok: true,
    available: true,
    started: Boolean(row),
    stage,
    mode: express ? "express" : "full",
    draft: Boolean(profile?.draft),
    expressLimit: plan.limit,
    canFull: plan.canFull,
    status,
    current: status === "interview" ? current : null,
    progress: stageProgress(stage, topics, batch, plan.limit, goal),
    history: answers.map((a) => ({
      topic: a.topic,
      question: a.question,
      answer: a.answer,
      followup: a.followup,
    })),
    profile,
    confirmed: Boolean(row?.confirmed_at),
    needsProfile: Boolean(row) && status === "interview" && !current && answers.length > 0,
    deepLeft: deepLeft(topics, goal),
    scenarios,
    firstScenario: firstToShoot(scenarios),
    scenariosAt: row?.scenarios_at ?? null,
    kit: profile?.draft ? (profile.kit ?? null) : null,
    backings: status === "confirmed" ? await s.countUserBackings(userId) : null,
  };
}

function questionFor(
  topicId: string,
  lang: "ru" | "en",
  express = false,
  goal: BlogGoal = "unknown",
): string {
  const t = topicById(topicId);
  if (!t) return "";
  return topicQuestion(t, lang, express, goal);
}

export const getAuthorUnpack = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AuthorUnpackResult> => {
    try {
      return await buildState(context.userId);
    } catch (e) {
      console.error("author unpack get failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

export type MemoryPortraitResult =
  | {
      ok: true;
      /** Есть профиль, из которого можно собрать портрет. */
      hasProfile: boolean;
      /** Портрет, собранный из профиля сейчас. */
      built: string;
      /** Сохранённый человеком портрет или null. */
      saved: string | null;
      savedAt: string | null;
      builtLayers: { facts: string; voice: string; stories: string };
      savedLayers: { facts: string; voice: string; stories: string } | null;
      scope?: "base" | "account";
      accountId?: string | null;
      inheritedFromBase?: boolean;
      canPullBase?: boolean;
    }
  | { ok: false; error: string };

/** «База знаний о тебе»: портрет автора - сохранённый или собранный из профиля. */
export const getMemoryPortrait = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ lang: langSchema, accountId: z.string().max(120).nullable().optional() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<MemoryPortraitResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      if (!res) return { ok: false, error: FAIL };
      const profile = res.row ? parseAuthorProfile(res.row.profile) : null;
      const { buildMemoryPortrait, buildMemoryLayers, splitMemoryPortrait, joinMemoryLayers } = await import("./memory-portrait");
      const builtLayers = buildMemoryLayers(profile, data.lang);
      if (data.accountId) {
        const resolved = await s.loadMemoryForAccount(context.userId, data.accountId, data.lang);
        const hasAccountData = Boolean(resolved.layers.facts || resolved.layers.voice || resolved.layers.stories || resolved.portrait);
        return {
          ok: true,
          hasProfile: Boolean(profile) || hasAccountData || resolved.canPullBase,
          built: buildMemoryPortrait(profile, data.lang) || joinMemoryLayers(builtLayers, data.lang),
          saved: resolved.portrait,
          savedAt: resolved.savedAt,
          builtLayers,
          savedLayers: resolved.layers,
          scope: resolved.scope,
          accountId: resolved.accountId,
          inheritedFromBase: resolved.inheritedFromBase,
          canPullBase: resolved.canPullBase,
        };
      }
      const saved = await s.loadMemoryPortrait(context.userId);
      const layers = await s.loadMemoryLayers(context.userId);
      const savedLayers = layers.layered
        ? { facts: layers.facts, voice: layers.voice, stories: layers.stories }
        : saved.text
          ? splitMemoryPortrait(saved.text, data.lang)
          : null;
      return {
        ok: true,
        hasProfile: Boolean(profile) || Boolean(saved.text) || Boolean(savedLayers),
        built: buildMemoryPortrait(profile, data.lang) || joinMemoryLayers(builtLayers, data.lang),
        saved: saved.text,
        savedAt: saved.savedAt,
        builtLayers,
        savedLayers,
        scope: "base",
        accountId: null,
        inheritedFromBase: false,
        canPullBase: false,
      };
    } catch (e) {
      console.error("memory portrait get failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/** «База знаний о тебе»: «Сохранить» - портрет в одном поле до 10 000 символов. */
export const saveMemoryPortrait = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        text: z.string().max(20000).optional(),
        facts: z.string().max(4000).optional(),
        voice: z.string().max(4000).optional(),
        stories: z.string().max(4000).optional(),
        accountId: z.string().max(120).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; saved: string | null; savedAt: string | null } | { ok: false; error: string }> => {
    try {
      const { clampPortrait, MEMORY_PORTRAIT_MAX, joinMemoryLayers } = await import("./memory-portrait");
      const layered = data.facts !== undefined || data.voice !== undefined || data.stories !== undefined;
      const text = layered
        ? joinMemoryLayers({ facts: data.facts ?? "", voice: data.voice ?? "", stories: data.stories ?? "" }).trim()
        : clampPortrait(data.text ?? "").trim();
      if (text.length > MEMORY_PORTRAIT_MAX)
        return { ok: false, error: "Слишком длинно: в базе знаний о тебе до 10 000 символов." };
      const s = await server();
      if (data.accountId) {
        const layers = layered
          ? { facts: data.facts ?? "", voice: data.voice ?? "", stories: data.stories ?? "" }
          : (await import("./memory-portrait")).splitMemoryPortrait(text);
        const saved = await s.saveMemoryLayersForAccount(context.userId, data.accountId, layers);
        if (!saved.ok) return { ok: false, error: FAIL };
        return { ok: true, saved: saved.saved, savedAt: saved.savedAt };
      }
      // Пустые поля - сброс: память снова собирается из профиля.
      const done = layered
        ? await s.saveMemoryLayers(context.userId, { facts: data.facts ?? "", voice: data.voice ?? "", stories: data.stories ?? "" })
        : await s.saveMemoryPortrait(context.userId, text || null);
      if (!done) return { ok: false, error: FAIL };
      const saved = await s.loadMemoryPortrait(context.userId);
      return { ok: true, saved: saved.text, savedAt: saved.savedAt };
    } catch (e) {
      console.error("memory portrait save failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/**
 * Сохраняет отредактированные пункты «Экспресс-распаковки» из чата OKI прямо в «Базу знаний о тебе»
 * (общая база экспертности или память выбранного аккаунта при переданном accountId)
 * с аккуратным слиянием без дублей и сбросом кеша памяти OKI.
 */
export const saveExpressUnpackToKnowledgeBase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        occupation: z.string().max(1500).default(""),
        audience: z.string().max(1500).default(""),
        strength: z.string().max(1500).default(""),
        voice: z.string().max(1500).default(""),
        pains: z.string().max(1500).default(""),
        stories: z.string().max(1500).default(""),
        extra: z.string().max(2000).default(""),
        accountId: z.string().max(120).nullable().optional(),
        lang: langSchema,
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<
      | { ok: true; savedAt: string | null; layers: { facts: string; voice: string; stories: string } }
      | { ok: false; error: string }
    > => {
      try {
        const s = await server();
        const existing = await s.loadMemoryForAccount(context.userId, data.accountId ?? null, data.lang);
        const { mergeExpressUnpackIntoLayers } = await import("./oki-unpack-kb");
        const next = mergeExpressUnpackIntoLayers(
          { facts: existing.layers.facts, voice: existing.layers.voice, stories: existing.layers.stories },
          {
            occupation: data.occupation,
            audience: data.audience,
            strength: data.strength,
            voice: data.voice,
            pains: data.pains,
            stories: data.stories,
            extra: data.extra,
          },
          data.lang,
        );
        if (!next.facts && !next.voice && !next.stories) {
          return {
            ok: false,
            error:
              data.lang === "en"
                ? "Fill in at least one field to save."
                : "Заполни хотя бы одно поле, чтобы сохранить.",
          };
        }
        const saved = await s.saveMemoryLayersForAccount(context.userId, data.accountId ?? null, next, data.lang);
        if (!saved.ok) return { ok: false, error: FAIL };
        (await import("./oki-memory.server")).forgetMemoryCache(context.userId);
        return { ok: true, savedAt: saved.savedAt, layers: next };
      } catch (e) {
        console.error("express unpack kb save failed", e instanceof Error ? e.message : "error");
        return { ok: false, error: FAIL };
      }
    },
  );

/** Подтянуть базовую экспертность в выбранный аккаунт одной кнопкой. */
export const pullBaseExpertiseToAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ accountId: z.string().min(1).max(120), lang: langSchema }).parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<
      | { ok: true; layers: { facts: string; voice: string; stories: string }; saved: string | null; savedAt: string | null }
      | { ok: false; error: string }
    > => {
      try {
        const s = await server();
        const res = await s.pullBaseExpertiseForAccount(context.userId, data.accountId, data.lang);
        if (!res.ok) return { ok: false, error: FAIL };
        return { ok: true, layers: res.layers, saved: res.saved, savedAt: res.savedAt };
      } catch (e) {
        console.error("pull base expertise failed", e instanceof Error ? e.message : "error");
        return { ok: false, error: FAIL };
      }
    },
  );

/** Реакция на хук дописывается в слой голоса; при «Мимо» или «Слишком официально» сразу возвращает переписанный вариант. */
export const saveHookReaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        hook: z.string().min(1).max(180),
        reaction: z.enum(["hit", "miss", "formal"]),
        lang: langSchema,
        angle: z.enum(["pain", "myth", "story"]).optional(),
        triedHooks: z.array(z.string().max(180)).max(12).optional(),
        accountId: z.string().max(120).nullable().optional(),
      })
      .parse(d),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; reply: string; rewrittenHook?: string } | { ok: false }> => {
      try {
        const s = await server();
        const current = data.accountId
          ? (await s.loadMemoryForAccount(context.userId, data.accountId, data.lang)).layers
          : await s.loadMemoryLayers(context.userId);
        const { hookReactionLine, hookReactionReply } = await import("./oki-hook-triple");
        const line = hookReactionLine(data.hook, data.reaction, data.lang);
        const voice = [current.voice, line].filter(Boolean).join("\n").slice(0, 4000);
        const nextLayers = { facts: current.facts, voice, stories: current.stories };
        const done = data.accountId
          ? (await s.saveMemoryLayersForAccount(context.userId, data.accountId, nextLayers, data.lang)).ok
          : await s.saveMemoryLayers(context.userId, nextLayers);
        const reply = hookReactionReply(data.reaction, data.lang);
        if (data.reaction === "miss" || data.reaction === "formal") {
          const { rewriteChatHook } = await import("./oki-hook-triple.server");
          const rewrittenHook = await rewriteChatHook(context.userId, {
            angle: data.angle ?? "pain",
            hook: data.hook,
            reaction: data.reaction,
            triedHooks: data.triedHooks,
            lang: data.lang,
          });
          return done ? { ok: true, reply, rewrittenHook } : { ok: false };
        }
        return done ? { ok: true, reply } : { ok: false };
      } catch {
        return { ok: false };
      }
    },
  );

/** Начать быструю распаковку (или вернуть текущий вопрос, если уже идёт). */
export const startAuthorUnpack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ lang: langSchema, mode: z.enum(["express", "full"]).optional() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      if (!res) return { ok: false, error: FAIL };
      const row = res.row;
      const status = row?.status ?? "interview";
      const current = parseCurrent(row?.current);
      const answers = row ? await s.loadAnswers(context.userId) : [];
      const goal = goalFromAnswers(answers);
      // Режим выбран на старте и ответов ещё нет: сеем первый вопрос выбранного режима (повторный выбор меняет режим).
      if (data.mode && status === "interview" && answers.length === 0) {
        const express = data.mode === "express";
        const batch = express ? [EXPRESS_MARK] : [];
        const first = nextTopic("quick", {}, batch);
        if (first) {
          await s.saveAuthorRow(context.userId, {
            stage: "quick",
            status: "interview",
            topics: { [first.id]: { status: "asked", followups: 0 } },
            current: {
              topic: first.id,
              text: questionFor(first.id, data.lang, express),
              followup: false,
            },
            batch,
          });
          return await buildState(context.userId);
        }
      }
      // Пустая строка профиля или старт без вопроса раньше оставляли экран на одном приветствии.
      if (shouldSeedInterviewQuestion(status, current, answers.length)) {
        const topics = parseTopics(row?.topics);
        const batch = Array.isArray(row?.batch) ? (row.batch as string[]) : [];
        const stage = row?.stage === "deep" ? "deep" : "quick";
        const first = nextTopic(stage, topics, batch, undefined, goal) ?? nextTopic("quick", {}, []);
        if (first)
          await s.saveAuthorRow(context.userId, {
            stage,
            status: "interview",
            topics: { ...topics, [first.id]: topics[first.id] ?? { status: "asked", followups: 0 } },
            current: {
              topic: first.id,
              text: questionFor(first.id, data.lang, isExpressMode(stage, batch), goal),
              followup: false,
            },
            batch,
          });
      }
      return await buildState(context.userId);
    } catch (e) {
      console.error("author unpack start failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/** Следующий вопрос после темы: по порядку этапа; тем нет - интервью этапа закончено (current null). */
function advance(
  topics: Topics,
  stage: "quick" | "deep",
  batch: string[],
  lang: "ru" | "en",
  ack?: string,
  limit?: number,
  goal: BlogGoal = "unknown",
) {
  const next = nextTopic(stage, topics, batch, limit, goal);
  if (!next) return { topics, current: null };
  const express = isExpressMode(stage, batch);
  const nextTopics: Topics = {
    ...topics,
    [next.id]: topics[next.id] ?? { status: "asked", followups: 0 },
  };
  const current: CurrentQuestion = {
    topic: next.id,
    text: questionFor(next.id, lang, express, goal),
    followup: false,
    ...(ack ? { ack } : {}),
  };
  return { topics: nextTopics, current };
}

/** Ответ на текущий вопрос: сохраняем сразу, судья решает - переспросить или дальше. */
export const answerAuthorUnpack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        answer: z.string().max(OKI_INPUT_MAX),
        skip: z.boolean().default(false),
        lang: langSchema,
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      const row = res?.row;
      if (!row || row.status !== "interview") return await buildState(context.userId);
      const stored = parseCurrent(row.current);
      if (!stored) return await buildState(context.userId);
      const topics = parseTopics(row.topics);
      const batch = Array.isArray(row.batch) ? (row.batch as string[]) : [];
      const stageEarly = row.stage === "deep" ? "deep" : "quick";
      const answersPreview = await s.loadAnswers(context.userId);
      const current = presentCurrentQuestion(
        stored,
        data.lang,
        isExpressMode(stageEarly, batch),
        goalFromAnswers(answersPreview),
      );
      if (current.text !== stored.text) {
        await s.saveAuthorRow(context.userId, { current });
      }
      const topic = topicById(current.topic);
      if (!topic) return await buildState(context.userId);
      const stage = row.stage === "deep" ? "deep" : "quick";
      // Экспресс на бесплатном тарифе - максимум 5 вопросов: дальше интервью заканчивается, лимит проверяется здесь.
      const expressLimit = isExpressMode(stage, batch)
        ? (await s.loadExpressPlan(context.userId)).limit
        : undefined;
      const st = topics[topic.id] ?? { status: "asked" as const, followups: 0 };
      const answer = cleanAnswer(data.answer);
      const answersBefore = await s.loadAnswers(context.userId);
      const goalBefore = goalFromAnswers(answersBefore);

      if (data.skip || !answer) {
        // Уточнение пропустили - тема всё равно засчитана, если по ней уже был ответ.
        topics[topic.id] = { ...st, status: current.followup ? "done" : "skipped" };
        const next = advance(topics, stage, batch, data.lang, undefined, expressLimit, goalBefore);
        await s.saveAuthorRow(context.userId, { topics: next.topics, current: next.current });
        return await buildState(context.userId);
      }

      // Один ход OKI (1.355): модель определяет, ответ ли это, и пишет живую реплику. Решение о сохранении
      // и переходе принимает код ДО записи ответа: «Что делаем?» / «чё делаем» не попадают в ответы.
      const express = isExpressMode(stage, batch);
      const progress = stageProgress(stage, topics, batch, expressLimit, goalBefore);
      const stepN = Math.min(progress.done + 1, progress.total);
      const hint = heuristicReplyCheck(answer);
      const allowFollowup = !express && st.followups < maxFollowups(topic);
      // Явный вопрос к OKI или «пропустить» быстрая проверка ловит сама - модель не зовём.
      const skipModel = hint === "not_answer" || looksLikeSkip(answer);
      const turn = skipModel
        ? null
        : await s.unpackTurn({
            mode: express ? "express" : stage,
            step: stepN,
            total: progress.total,
            topic,
            question: current.text,
            reply: answer,
            history: answersBefore.map((a) => ({ question: a.question, answer: a.answer })),
            hint,
            allowFollowup,
            lang: data.lang,
            goal: goalBefore,
          });
      const action = decideTurnAction(answer, hint, turn);

      if (action === "skip") {
        topics[topic.id] = { ...st, status: current.followup ? "done" : "skipped" };
        const next = advance(topics, stage, batch, data.lang, undefined, expressLimit, goalBefore);
        await s.saveAuthorRow(context.userId, { topics: next.topics, current: next.current });
        return await buildState(context.userId);
      }

      if (action === "clarify") {
        const ack = clarifyReply({
          reply: answer,
          modelReply: turn?.reply,
          topic: topic.id,
          n: stepN,
          total: progress.total,
          lang: data.lang,
        });
        await s.saveAuthorRow(context.userId, {
          current: {
            topic: current.topic,
            text: current.text,
            followup: current.followup,
            ack,
            aside: answer,
          },
        });
        return await buildState(context.userId);
      }

      // answer / answer_plus_question: сохраняем отвечающую часть словами автора (если модель её выделила).
      const saved =
        turn?.intent === "answer_plus_question" && turn.field_value && answer.includes(turn.field_value)
          ? turn.field_value
          : answer;
      await s.insertAnswer(context.userId, {
        topic: topic.id,
        question: current.text,
        answer: saved,
        followup: current.followup,
      });

      // Реакция без вопроса: спрашивает только следующий вопрос или уточнение (1.356).
      const ack = reactionOnly(turn?.reply ?? "", data.lang);
      const goal = goalFromAnswers([...answersBefore, { topic: topic.id, answer: saved }]);
      const followup = pickFollowup({
        topic,
        answer: saved,
        lang: data.lang,
        allowFollowup,
        turn,
        goal,
      });

      if (followup) {
        topics[topic.id] = { status: "asked", followups: st.followups + 1 };
        await s.saveAuthorRow(context.userId, {
          topics,
          current: { topic: topic.id, text: followup, followup: true, ...(ack ? { ack } : {}) },
        });
      } else {
        topics[topic.id] = { status: "done", followups: st.followups };
        const next = advance(topics, stage, batch, data.lang, ack, expressLimit, goal);
        await s.saveAuthorRow(context.userId, { topics: next.topics, current: next.current });
      }
      return await buildState(context.userId);
    } catch (e) {
      console.error("author unpack answer failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/** Собрать профиль из ответов (после быстрого этапа или порции глубокого). Подтверждение - отдельно. */
export const buildAuthorProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      if (!res?.row) return { ok: false, error: FAIL };
      const answers = await s.loadAnswers(context.userId);
      const prev = parseAuthorProfile(res.row.profile);
      const built = await s.extractProfile(answers, prev);
      if (!built) {
        console.error("[author-profile]", JSON.stringify({ step: "build-null", answers: answers.length, stage: res.row.stage }));
        return { ok: false, error: "Не получилось собрать профиль. Попробуй ещё раз." };
      }
      if (isExpressMode(res.row.stage, res.row.batch)) {
        // Экспресс: профиль сразу сохраняется как черновик (без проверки человеком), хуки и заголовки пишутся по нему.
        const profile: AuthorProfile = { ...built, draft: true };
        const ok = await s.saveAuthorRow(context.userId, {
          profile: profile as never,
          status: "confirmed",
          confirmed_at: new Date().toISOString(),
          current: null,
          batch: [],
        });
        if (!ok) {
          console.error("[author-profile]", JSON.stringify({ step: "save-failed", mode: "express" }));
          return { ok: false, error: FAIL };
        }
        await syncNiche(context.userId, profile);
        return await buildState(context.userId);
      }
      const profile: AuthorProfile = { ...built };
      delete profile.draft;
      await s.saveAuthorRow(context.userId, {
        profile: profile as never,
        status: "review",
        current: null,
      });
      return await buildState(context.userId);
    } catch (e) {
      console.error("author profile build failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

const itemSchema = z.object({ text: z.string().max(600), src: z.array(z.number().int()).max(10) });
const profileSchema = z.object({
  summary: itemSchema,
  about: itemSchema,
  offer: itemSchema,
  client: itemSchema,
  pains: z.array(itemSchema).max(12),
  desires: z.array(itemSchema).max(12),
  nowAfter: z
    .array(
      z.object({
        now: z.string().max(400),
        after: z.string().max(400),
        src: z.array(z.number().int()).max(10),
      }),
    )
    .max(6),
  tried: z.array(itemSchema).max(12),
  fears: z.array(itemSchema).max(12),
  faq: z.array(itemSchema).max(12),
  stories: z
    .array(
      z.object({
        title: z.string().max(300),
        sharp: z.string().max(500),
        ending: z.string().max(500),
        failure: z.string().max(500),
        src: z.array(z.number().int()).max(10),
      }),
    )
    .max(6),
  results: z.array(itemSchema).max(12),
  myths: z.array(itemSchema).max(12),
  tone: itemSchema,
  taboo: z.array(itemSchema).max(12),
  generatedAt: z.string().max(40).optional(),
  draft: z.boolean().optional(),
});

/**
 * «Всё верно»: сохраняем правки человека (изменённые пункты - источник «сам написал»),
 * отмечаем профиль подтверждённым и заполняем «Нишу» - руками её заполнять не обязательно.
 */
export const confirmAuthorProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ profile: profileSchema }).parse(d))
  .handler(async ({ data, context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      const prev = parseAuthorProfile(res?.row?.profile);
      if (!res?.row || !prev) return { ok: false, error: FAIL };
      const edited = parseAuthorProfile({
        ...data.profile,
        generatedAt: prev.generatedAt,
        ...(prev.draft ? { draft: true } : {}),
      });
      const profile = edited ? mergeEdited(prev, edited) : prev;
      const ok = await s.saveAuthorRow(context.userId, {
        profile: profile as never,
        status: "confirmed",
        confirmed_at: new Date().toISOString(),
        current: null,
      });
      if (!ok) return { ok: false, error: FAIL };
      await syncNiche(context.userId, profile);
      return await buildState(context.userId);
    } catch (e) {
      console.error("author profile confirm failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

async function syncNiche(userId: string, p: AuthorProfile) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const n = nicheFromAuthor(p);
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("niche, brief_notes")
      .eq("user_id", userId)
      .maybeSingle();
    const cur = (data ?? {}) as { niche?: string | null; brief_notes?: string[] | null };
    const { isUnpackNote, NICHE_NOTES_MAX } = await import("./niche-profile");
    const own = (cur.brief_notes ?? []).filter((x) => x && !isUnpackNote(x));
    const notes = [
      ...own.slice(0, Math.max(1, NICHE_NOTES_MAX - n.notes.length)),
      ...n.notes,
    ].slice(0, NICHE_NOTES_MAX);
    const update: Record<string, unknown> = { brief_notes: notes.length ? notes : null };
    if (n.about) update["about"] = n.about;
    if (n.product) update["brief_product"] = n.product;
    if (n.audience) update["brief_audience"] = n.audience;
    if (!cur.niche) update["niche"] = "blog";
    const { error } = await supabaseAdmin
      .from("profiles")
      .update(update as never)
      .eq("user_id", userId);
    if (error) console.error("author niche sync failed", error.message);
  } catch (e) {
    console.error("author niche sync failed", e instanceof Error ? e.message : "error");
  }
}

/** Глубокая распаковка: следующая порция из 5 тем. Ответы дополняют тот же профиль. */
export const startDeepUnpack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ lang: langSchema }).parse(d))
  .handler(async ({ data, context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      if (!res?.row) return { ok: false, error: FAIL };
      const topics = parseTopics(res.row.topics);
      const answers = await s.loadAnswers(context.userId);
      const goal = goalFromAnswers(answers);
      const batch = nextDeepBatch(topics, undefined, goal);
      if (batch.length === 0) return await buildState(context.userId);
      const next = advance(topics, "deep", batch, data.lang, undefined, undefined, goal);
      await s.saveAuthorRow(context.userId, {
        stage: "deep",
        status: "interview",
        batch,
        topics: next.topics,
        current: next.current,
      });
      return await buildState(context.userId);
    } catch (e) {
      console.error("deep unpack start failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/**
 * После экспресса: дойти до полной распаковки. Уже данные ответы остаются, спрашиваем только то, чего ещё нет,
 * потом профиль собирается заново по всем ответам (уже без пометки «черновик»).
 */
export const continueToFullUnpack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ lang: langSchema }).parse(d))
  .handler(async ({ data, context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      if (!res?.row) return { ok: false, error: FAIL };
      // Полная распаковка из экспресса - с подпиской (владелец без лимита): иначе кабинет показывает карточку подписки.
      const plan = await s.loadExpressPlan(context.userId);
      if (!plan.canFull)
        return {
          ok: false,
          error: data.lang === "en" ? FULL_UNPACK_NEEDS_PLAN_EN : FULL_UNPACK_NEEDS_PLAN_RU,
        };
      const topics = parseTopics(res.row.topics);
      const answers = await s.loadAnswers(context.userId);
      const next = advance(topics, "quick", [], data.lang, undefined, undefined, goalFromAnswers(answers));
      await s.saveAuthorRow(context.userId, {
        stage: "quick",
        status: "interview",
        batch: [],
        topics: next.topics,
        current: next.current,
      });
      return await buildState(context.userId);
    } catch (e) {
      console.error("full unpack continue failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/** Пройти распаковку заново: ответы остаются в истории, профиль собирается заново по всем ответам. */
export const restartAuthorUnpack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ lang: langSchema }).parse(d))
  .handler(async ({ data, context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const first = nextTopic("quick", {}, []);
      if (!first) return { ok: false, error: FAIL };
      await s.saveAuthorRow(context.userId, {
        stage: "quick",
        status: "interview",
        topics: { [first.id]: { status: "asked", followups: 0 } },
        current: { topic: first.id, text: questionFor(first.id, data.lang), followup: false },
        batch: [],
      });
      return await buildState(context.userId);
    } catch (e) {
      console.error("author unpack restart failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/** 5 сценариев «говорящая голова» из подтверждённого профиля: 5 типов роликов параллельно, проверка законов кодом. */
export const generateAuthorScenarios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      const row = res?.row;
      const profile = parseAuthorProfile(row?.profile);
      if (!row?.confirmed_at || !profile) return { ok: false, error: "Сначала подтверди профиль." };
      // Экспресс не выдаёт готовые сценарии роликов: глубокие сценарии - после полной распаковки.
      if (profile.draft) return { ok: false, error: DEEP_SCENARIOS_ONLY_FULL_RU };
      if (row.scenarios_at && Date.now() - Date.parse(row.scenarios_at) < 30_000)
        return await buildState(context.userId);
      const list = await Promise.all(
        SCENARIO_TYPES.map((t, i) => s.generateScenario(profile, t, i)),
      );
      const scenarios = list.filter((x): x is Scenario => x !== null);
      if (scenarios.length === 0)
        return { ok: false, error: "Не получилось написать сценарии. Попробуй ещё раз." };
      await s.saveAuthorRow(context.userId, {
        scenarios: scenarios as never,
        scenarios_at: new Date().toISOString(),
      });
      return await buildState(context.userId);
    } catch (e) {
      console.error("author scenarios failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/**
 * Результат экспресса: хуки-заголовки с описанием, текст на подложку из слов человека и призыв.
 * Только для профиля-черновика; уже сохранённые сценарии не трогаем.
 */
export const generateAuthorKit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ force: z.boolean().optional() }).parse(d ?? {}))
  .handler(async ({ data, context }): Promise<AuthorUnpackResult> => {
    try {
      const s = await server();
      const res = await s.loadAuthorRow(context.userId);
      const row = res?.row;
      const profile = parseAuthorProfile(row?.profile);
      if (!row?.confirmed_at || !profile) return { ok: false, error: "Сначала обнови базу знаний о тебе." };
      if (!profile.draft) return { ok: false, error: "Набор нужен только после быстрой базы знаний о тебе." };
      if (profile.kit && !data.force) return await buildState(context.userId);
      const answers = await s.loadAnswers(context.userId);
      const kit = await s.generateExpressKit(profile, answers);
      if (!kit) return { ok: false, error: "Не получилось написать хуки и текст. Попробуй ещё раз." };
      const ok = await s.saveAuthorRow(context.userId, { profile: { ...profile, kit } as never });
      if (!ok) return { ok: false, error: FAIL };
      return await buildState(context.userId);
    } catch (e) {
      console.error("author kit failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: FAIL };
    }
  });

/** Для «Чата» и первого экрана: показать приглашение OKI, пока профиль не подтверждён. Сбой - не показываем. */
export const getAuthorUnpackBrief = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({ context }): Promise<{ show: boolean; started: boolean; userId: string }> => {
      try {
        const s = await server();
        const res = await s.loadAuthorRow(context.userId);
        if (!res) return { show: false, started: false, userId: context.userId };
        return { show: !res.row?.confirmed_at, started: Boolean(res.row), userId: context.userId };
      } catch {
        return { show: false, started: false, userId: context.userId };
      }
    },
  );
