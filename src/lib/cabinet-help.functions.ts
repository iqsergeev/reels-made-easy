import { createServerFn } from "@tanstack/react-start";
import { keepAlive } from "./keep-alive.server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { consumeOnboardingAiCall, saveHelpTurnFor } from "./onboarding-chat.functions";
import { moscowDateKey } from "./calendar-slots";
import { loadPublications } from "./publish-status.server";
import { loadSocialAccounts } from "./social-accounts.server";
import { formatSlotTime } from "./calendar-slots";
import { ASSISTANT_IDENTITY_EN, ASSISTANT_IDENTITY_RU, isHelpSection, isIdentityQuestion, mentionsProvider, type HelpAnswer, type HelpCardItem, type HelpContext } from "./cabinet-help";
import { buildPublishedAnswer, buildScheduleAnswer, classifyHelp, resolveDay } from "./cabinet-help.server";

const POSTER_BUCKET = "reel-posters";
const SIGNED_URL_TTL = 3600;

const contextSchema = z.object({
  section: z.string().refine(isHelpSection),
  calendarDay: z.string().nullable().optional(),
  scheduledCount: z.number().optional(),
  libraryReady: z.number().optional(),
  libraryArchive: z.number().optional(),
  socials: z.array(z.string()).optional(),
  autopilotOn: z.boolean().optional(),
  autopilotMode: z.string().nullable().optional(),
});

export const askCabinetHelp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        question: z.string().trim().min(1).max(500),
        context: contextSchema,
        /** Ход в ленте: сервер сам сохраняет сообщение и ответ, перезагрузка их не теряет. */
        turn: z
          .object({
            id: z.string().max(80),
            at: z.number(),
            section: z.string().max(40).optional(),
            /** Сообщение точно останется в ленте (разговор, вопрос, после итогов) - сохранить сразу. */
            keep: z.boolean().optional(),
          })
          .optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; intent: "hooks" | "help"; answer: HelpAnswer } | { ok: false; error: string }> => {
    const base = data.turn
      ? {
          id: data.turn.id,
          at: data.turn.at,
          user: data.question,
          ...(data.turn.section ? { section: data.turn.section } : {}),
        }
      : null;
    // keepAlive: если страницу перезагрузили посреди ответа, сервер всё равно допишет ответ в историю.
    return keepAlive(
      (async () => {
        if (base && data.turn?.keep) await saveHelpTurnFor(context.userId, base);
        const res = await answerHelp(data, context.userId);
        // Готовый ответ помощника пишем сами; «hooks» браузер доделает (переписать хуки или ответ онбординга).
        if (base && res.ok && res.intent === "help") await saveHelpTurnFor(context.userId, { ...base, answer: res.answer });
        return res;
      })(),
    );
  });

export const UNPACK_FIRST_RU = "Сначала сделай распаковку - потом отвечу на всё остальное.";

/** Текст «сначала распаковка» и текущий шаг; null - кабинет открыт (или не удалось проверить). */
export async function lockedHelpText(userId: string): Promise<string | null> {
  try {
    const { loadUnpackGate } = await import("./unpack.server");
    const { cabinetLocked } = await import("./unpack");
    if (!cabinetLocked(await loadUnpackGate(userId))) return null;
    const [{ loadOnboardingStateFor }, { stepQuestion }, { ru }, { nextStep }] = await Promise.all([
      import("./onboarding-chat.functions"),
      import("./telegram/format"),
      import("./cabinet-i18n/ru"),
      import("./next-step"),
    ]);
    const state = await loadOnboardingStateFor(userId);
    if (!state) return UNPACK_FIRST_RU;
    // Хуки уже показаны - остался первый ролик.
    const step =
      state.completedAt || state.step === "results"
        ? nextStep({
            unpacked: true,
            started: true,
            free: state.tier === "free",
            backings: 1,
            reels: 0,
            socials: 0,
            autopilot: false,
            autopilotUnlocked: false,
            planned: 0,
            published: 0,
          }).text
        : stepQuestion(ru, state);
    return `${UNPACK_FIRST_RU}\n\n${step}`;
  } catch {
    return null;
  }
}

export async function answerHelp(
  data: { question: string; context: z.infer<typeof contextSchema> },
  userId: string,
): Promise<{ ok: true; intent: "hooks" | "help"; answer: HelpAnswer } | { ok: false; error: string }> {
  const context = { userId };
  {
    // «Кто тебя создал?», «На какой модели ты работаешь?» - всегда один ответ, без ИИ и без названий моделей.
    if (isIdentityQuestion(data.question))
      return { ok: true, intent: "help", answer: { kind: "text", text: /[а-яё]/i.test(data.question) ? ASSISTANT_IDENTITY_RU : ASSISTANT_IDENTITY_EN } };
    // Пока экспресс-распаковка не пройдена, чат - только для неё: без ИИ, сразу текущий шаг.
    const locked = await lockedHelpText(context.userId);
    if (locked) return { ok: true, intent: "help", answer: { kind: "text", text: locked } };
    const quota = await consumeOnboardingAiCall(context.userId);
    if (!quota.ok) return { ok: false, error: quota.error };
    let classified: Awaited<ReturnType<typeof classifyHelp>>;
    try {
      classified = await classifyHelp(data.question, data.context as HelpContext);
    } catch (e) {
      console.error("cabinet help classify failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: "Не получилось ответить. Попробуй ещё раз." };
    }
    if (classified.intent === "hooks")
      return { ok: true, intent: "hooks", answer: { kind: "text", text: "" } };
    if (classified.intent === "help") {
      const raw =
        classified.answer || "Не до конца понял вопрос - сформулируй чуть конкретнее, например: «как загрузить подложки».";
      const text = mentionsProvider(raw) ? ASSISTANT_IDENTITY_RU : raw;
      return { ok: true, intent: "help", answer: { kind: "text", text: await withTask(context.userId, text) } };
    }
    try {
      const items = await loadUserReels(context.userId);
      if (classified.intent === "library") {
        const ready = items.filter((i) => !i.published).length;
        const archive = items.filter((i) => i.published).length;
        const text = `В библиотеке ${ready} ${reelWord(ready)}, в архиве - ${archive}.`;
        return { ok: true, intent: "help", answer: { kind: "text", text: await withTask(context.userId, text) } };
      }
      if (classified.intent === "published") {
        const published = items
          .filter((i) => i.published)
          .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))
          .slice(0, 10)
          .map(toCard);
        return { ok: true, intent: "help", answer: buildPublishedAnswer(published) };
      }
      const range = resolveDay(classified.period, classified.day ?? data.context.calendarDay ?? null);
      const scheduled = items
        .filter((i) => i.scheduledFor && i.day && i.day >= range.from && i.day <= range.to)
        .sort((a, b) => (a.scheduledFor ?? "").localeCompare(b.scheduledFor ?? ""))
        .map(toCard);
      return { ok: true, intent: "help", answer: buildScheduleAnswer(scheduled, range.label, range.calendarDay) };
    } catch (e) {
      console.error("cabinet help data failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: "Не получилось загрузить данные. Попробуй ещё раз." };
    }
  }
}

/** Помощник всегда ведёт сам: к ответу - следующее задание по состоянию аккаунта (подложки, ролик, соцсети, график…). */
async function withTask(userId: string, text: string): Promise<string> {
  const [{ loadAccountFacts }, { nextStep, withNextTask }] = await Promise.all([
    import("./next-step.server"),
    import("./next-step"),
  ]);
  const facts = await loadAccountFacts(userId);
  return withNextTask(text, facts ? nextStep(facts) : null);
}

type Row = {
  id: string;
  hook: string;
  scheduledFor: string | null;
  day: string | null;
  at: string | null;
  published: boolean;
  posterUrl: string | null;
  platform: HelpCardItem["platform"] | null;
  handle: string | null;
};

function toCard(row: Row): HelpCardItem {
  return {
    id: row.id,
    time: row.scheduledFor ? formatSlotTime(row.scheduledFor, "ru") : row.at ? formatSlotTime(row.at, "ru") : "",
    hook: row.hook,
    posterUrl: row.posterUrl ?? null,
    platform: row.platform ?? null,
    handle: row.handle ?? null,
    day: row.day,
  };
}

function reelWord(n: number): string {
  const m = Math.abs(n) % 100;
  const d = m % 10;
  if (m > 10 && m < 20) return "роликов";
  if (d === 1) return "ролик";
  if (d >= 2 && d <= 4) return "ролика";
  return "роликов";
}

async function loadUserReels(userId: string): Promise<Row[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: batches, error: bErr } = await supabaseAdmin
    .from("reel_batches")
    .select("id")
    .eq("user_id", userId);
  if (bErr) throw bErr;
  const ids = (batches ?? []).map((b) => b.id as string);
  if (!ids.length) return [];
  const { data: outputs, error: oErr } = await supabaseAdmin
    .from("reel_batch_outputs")
    .select("id, hook_text, scheduled_for, publish_status, poster_path, created_at")
    .in("batch_id", ids);
  if (oErr) throw oErr;
  const rows = (outputs ?? []) as {
    id: string;
    hook_text: string | null;
    scheduled_for: string | null;
    publish_status: string | null;
    poster_path: string | null;
    created_at?: string | null;
  }[];
  const posters = rows.filter((r) => r.poster_path).map((r) => r.poster_path!);
  const posterUrl = new Map<string, string>();
  if (posters.length) {
    const signed = await supabaseAdmin.storage.from(POSTER_BUCKET).createSignedUrls(posters, SIGNED_URL_TTL);
    const byPath = new Map((signed.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
    for (const r of rows) {
      if (r.poster_path) {
        const u = byPath.get(r.poster_path);
        if (u) posterUrl.set(r.id, u);
      }
    }
  }
  const [pubsRes, socialRes, profileRes] = await Promise.all([
    loadPublications(supabaseAdmin, rows.map((r) => r.id)),
    loadSocialAccounts(supabaseAdmin, userId),
    supabaseAdmin
      .from("profiles")
      .select("instagram_username, tiktok_username, facebook_page_name")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const profileLinks = (profileRes.data ?? null) as {
    instagram_username?: string | null;
    tiktok_username?: string | null;
    facebook_page_name?: string | null;
  } | null;
  const byAccountId = new Map(socialRes.items.map((a) => [a.id, a]));
  const primaryHandle = (platform: HelpCardItem["platform"]): string | null => {
    if (!platform) return null;
    if (platform === "facebook") return profileLinks?.facebook_page_name ?? null;
    const fromMulti = socialRes.items.find((a) => a.platform === platform && a.primary)
      ?? socialRes.items.find((a) => a.platform === platform);
    if (fromMulti?.username) return fromMulti.username;
    if (platform === "instagram") return profileLinks?.instagram_username ?? null;
    if (platform === "tiktok") return profileLinks?.tiktok_username ?? null;
    return null;
  };
  const fallbackPlatform: HelpCardItem["platform"] =
    socialRes.items[0]?.platform
    ?? (profileLinks?.instagram_username ? "instagram" : profileLinks?.tiktok_username ? "tiktok" : profileLinks?.facebook_page_name ? "facebook" : null);

  return rows.map((r) => {
    const pubs = pubsRes.byOutput.get(r.id) ?? [];
    const activePub =
      pubs.find((pb) => pb.status === "published")
      ?? pubs.find((pb) => pb.status === "scheduled" || pb.status === "publishing")
      ?? pubs[0];
    const platform: HelpCardItem["platform"] = activePub?.platform ?? fallbackPlatform;
    const acc = activePub?.accountId ? byAccountId.get(activePub.accountId) : undefined;
    const handle = acc?.username ?? primaryHandle(platform);
    const published = r.publish_status === "published" || pubs.some((pb) => pb.status === "published");
    const publishedAt = pubs.find((pb) => pb.status === "published")?.publishedAt ?? null;
    return {
      id: r.id,
      hook: (r.hook_text ?? "").trim(),
      scheduledFor: r.scheduled_for,
      day: r.scheduled_for ? moscowDateKey(new Date(r.scheduled_for)) : null,
      at: publishedAt ?? r.created_at ?? r.scheduled_for,
      published,
      posterUrl: posterUrl.get(r.id) ?? null,
      platform,
      handle,
    };
  });
}
