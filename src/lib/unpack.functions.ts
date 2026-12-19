/**
 * «Полная распаковка»: анкета, разбор и подтверждение - только с активной подпиской
 * (бесплатному сервер отказывает, экран показывает оформление подписки). Пишет только сервер (service_role):
 * отметку «пройдено» из браузера не подделать. Читает человек только своё.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { nicheForPrompt } from "./niche-profile";
import {
  EMPTY_UNPACK_ANSWERS,
  UNPACK_ANSWER_MAX,
  UNPACK_FIELDS,
  UNPACK_PAID_EN,
  UNPACK_PAID_RU,
  parseUnpackAnswers,
  unpackAnswersReady,
  type UnpackAnswers,
  type UnpackProfile,
} from "./unpack";

export type UnpackState = {
  ok: true;
  /** false - миграции 0050 ещё нет: раздел не работает, ничего не блокируем. */
  available: boolean;
  /** Полная распаковка пройдена. */
  done: boolean;
  /** Экспресс-распаковка пройдена: шильдика и блокировки нет. */
  express: boolean;
  /** Активная подписка: полная распаковка открыта. */
  paid: boolean;
  /** Экспресс пройден целиком (направление, подложки, хуки, первый ролик): кабинет открыт. */
  complete: boolean;
  answers: UnpackAnswers;
  profile: UnpackProfile | null;
  completedAt: string | null;
};

export type UnpackResult =
  UnpackState | { ok: false; error: string; code?: "limit" | "failed" | "incomplete" | "paid" };

const answersSchema = z.object(
  Object.fromEntries([
    ...UNPACK_FIELDS.map((f) => [
      f,
      z
        .string()
        .max(UNPACK_ANSWER_MAX * 2)
        .default(""),
    ]),
    ["tone", z.enum(["ty", "vy"]).default("ty")],
  ]) as Record<string, z.ZodTypeAny>,
);

async function adminDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Что уже известно из профиля и онбординг-чата: подставляем в анкету, чтобы не спрашивать дважды. */
async function prefill(
  userId: string,
): Promise<{ answers: UnpackAnswers; direction: string; extra: string }> {
  const db = await adminDb();
  const answers: UnpackAnswers = { ...EMPTY_UNPACK_ANSWERS };
  let direction = "";
  const extra: string[] = [];
  try {
    const { data } = await db
      .from("profiles")
      .select("niche, niche_subtype, about, brief_product, brief_audience, brief_tone, brief_notes")
      .eq("user_id", userId)
      .maybeSingle();
    const p = data as {
      niche?: string | null;
      niche_subtype?: string | null;
      about?: string | null;
      brief_product?: string | null;
      brief_audience?: string | null;
      brief_tone?: string | null;
      brief_notes?: string[] | null;
    } | null;
    if (p?.niche || p?.brief_product || p?.about)
      direction = nicheForPrompt(p?.niche, p?.niche_subtype, {
        product: p?.brief_product ?? null,
        audience: p?.brief_audience ?? null,
        about: p?.about ?? null,
      }).label;
    const about = [p?.about, p?.brief_product && `Продаю: ${p.brief_product}`]
      .filter(Boolean)
      .join(". ");
    answers.about = about.slice(0, UNPACK_ANSWER_MAX);
    answers.audience = (p?.brief_audience ?? "").slice(0, UNPACK_ANSWER_MAX);
    answers.tone = p?.brief_tone === "vy" ? "vy" : "ty";
    if (p?.brief_notes?.length) extra.push(...p.brief_notes.slice(0, 3));
  } catch {
    // без подсказок
  }
  try {
    const { data } = await db
      .from("onboarding_chats" as never)
      .select("state")
      .eq("user_id", userId)
      .maybeSingle();
    const st = (
      data as {
        state?: {
          answers?: Record<string, unknown>;
          linkReport?: { summary?: { topic?: string; audience?: string } | null } | null;
        };
      } | null
    )?.state;
    const a = st?.answers ?? {};
    const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const who = str(a["who"]) || str(a["focus"]);
    const what = str(a["what"]);
    const whom = str(a["whom"]);
    if (!answers.about && (who || what))
      answers.about = [who, what].filter(Boolean).join(". ").slice(0, UNPACK_ANSWER_MAX);
    if (!answers.audience && whom) answers.audience = whom.slice(0, UNPACK_ANSWER_MAX);
    if (str(a["goal"])) extra.push(`Цель роликов: ${str(a["goal"])}`);
    const topic = st?.linkReport?.summary?.topic;
    if (topic) extra.push(`Тематика по ссылкам: ${topic}`);
    if (a["tone"] === "vy") answers.tone = "vy";
  } catch {
    // без подсказок
  }
  return { answers, direction, extra: extra.join("; ").slice(0, 800) };
}

/** Полная распаковка - только с активной подпиской. null - можно. */
async function requirePaid(userId: string, lang: "ru" | "en" = "ru") {
  const { loadUnpackPaid } = await import("./unpack.server");
  if (await loadUnpackPaid(userId)) return null;
  return {
    ok: false as const,
    code: "paid" as const,
    error: lang === "en" ? UNPACK_PAID_EN : UNPACK_PAID_RU,
  };
}

async function state(userId: string): Promise<UnpackState> {
  const { loadUnpackRow, loadUnpackGate } = await import("./unpack.server");
  const [row, gate] = await Promise.all([loadUnpackRow(userId), loadUnpackGate(userId)]);
  const answers = row.answers ?? (await prefill(userId)).answers;
  return {
    ok: true,
    available: row.available,
    done: row.done,
    express: gate.express,
    paid: gate.paid,
    complete: gate.complete !== false,
    answers,
    profile: row.profile,
    completedAt: row.completedAt,
  };
}

export const getUnpack = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UnpackResult> => {
    try {
      return await state(context.userId);
    } catch (e) {
      console.error("unpack get failed", e instanceof Error ? e.message : "error");
      return {
        ok: false,
        error: "Не получилось загрузить базу знаний о тебе. Попробуй ещё раз.",
        code: "failed",
      };
    }
  });

export type UnpackGateResult =
  | { ok: true; available: boolean; express: boolean; done: boolean; paid: boolean; complete: boolean }
  | { ok: false; error: string };

/** Только флаги распаковки (для загрузки кабинета): без анкеты и подсказок, один параллельный заход. */
export const getUnpackGate = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UnpackGateResult> => {
    try {
      const { loadUnpackGateFast } = await import("./unpack.server");
      const gate = await loadUnpackGateFast(context.userId);
      return { ok: true, ...gate, complete: gate.complete !== false };
    } catch (e) {
      console.error("unpack gate failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: "failed" };
    }
  });

/** Черновик ответов: шаги анкеты не теряются при перезагрузке. Отметку «пройдено» не трогает. */
export const saveUnpackDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ answers: answersSchema }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    if (await requirePaid(context.userId)) return { ok: false };
    const { saveUnpackRow } = await import("./unpack.server");
    return {
      ok: await saveUnpackRow(context.userId, { answers: parseUnpackAnswers(data.answers) }),
    };
  });

/**
 * Разбор ответов. Новый разбор снимает старое подтверждение: человек смотрит итог и жмёт «Всё верно».
 * Считается в тот же дневной лимит вызовов, что и чат.
 */
export const analyzeUnpack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ answers: answersSchema, lang: z.enum(["ru", "en"]).default("ru") }).parse(d),
  )
  .handler(async ({ data, context }): Promise<UnpackResult> => {
    const en = data.lang === "en";
    const unpaid = await requirePaid(context.userId, data.lang);
    if (unpaid) return unpaid;
    const answers = parseUnpackAnswers(data.answers);
    if (!unpackAnswersReady(answers)) {
      return {
        ok: false,
        code: "incomplete",
        error: en
          ? "Fill in the required answers first."
          : "Сначала ответь на обязательные вопросы.",
      };
    }
    const { consumeOnboardingAiCall } = await import("./onboarding-chat.functions");
    const quota = await consumeOnboardingAiCall(context.userId, data.lang === "en" ? "en" : "ru");
    if (!quota.ok) return { ok: false, code: "limit", error: quota.error };
    const { saveUnpackRow, synthesizeUnpack } = await import("./unpack.server");
    await saveUnpackRow(context.userId, { answers });
    const hint = await prefill(context.userId);
    const profile = await synthesizeUnpack(
      answers,
      { direction: hint.direction, extra: hint.extra },
      data.lang,
    );
    if (!profile) {
      return {
        ok: false,
        code: "failed",
        error: en
          ? "Couldn't analyze the answers. Try again."
          : "Не получилось разобрать ответы. Попробуй ещё раз.",
      };
    }
    const saved = await saveUnpackRow(context.userId, { profile, completedAt: null });
    if (!saved)
      return {
        ok: false,
        code: "failed",
        error: "Не получилось сохранить базу знаний о тебе. Попробуй ещё раз.",
      };
    return state(context.userId);
  });

/** «Всё верно»: распаковка пройдена, сборки и генерация открываются. */
export const confirmUnpack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UnpackResult> => {
    const unpaid = await requirePaid(context.userId);
    if (unpaid) return unpaid;
    const { loadUnpackRow, saveUnpackRow } = await import("./unpack.server");
    const row = await loadUnpackRow(context.userId);
    if (!row.available || !row.profile) {
      return { ok: false, code: "incomplete", error: "Сначала пройди анкету и посмотри разбор." };
    }
    const firstTime = !row.completedAt;
    const at = row.completedAt ?? new Date().toISOString();
    const saved = await saveUnpackRow(context.userId, { completedAt: at });
    if (!saved)
      return { ok: false, code: "failed", error: "Не получилось сохранить. Попробуй ещё раз." };
    // Первое подтверждение: ответы анкеты ложатся в поля «Ниши» (повторное не затирает правки).
    if (firstTime) {
      const { syncUnpackToNiche } = await import("./unpack.server");
      await syncUnpackToNiche(context.userId);
    }
    return state(context.userId);
  });
