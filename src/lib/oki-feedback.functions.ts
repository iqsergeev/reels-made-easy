/**
 * Обратная связь через OKI (1.238): серверные функции. Клиентам - спросить ли сейчас, ответить, пауза.
 * Владельцу (user_features.is_admin) - сводка и доразбор. Вызов от не-админа возвращает отказ.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadUserFeatures } from "./user-features";
import { cleanFeedbackText, isFeedbackPoint, isFeedbackSection } from "./oki-feedback";
import type { ReportCluster, ReportRow } from "./oki-feedback";

/** Можно ли показать вопрос. Сбой - false: вопроса просто не будет. */
export const getOkiFeedbackEligibility = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ show: boolean; userId: string }> => {
    try {
      const { feedbackEligible } = await import("./oki-feedback.server");
      return { show: await feedbackEligible(context.userId), userId: context.userId };
    } catch {
      return { show: false, userId: context.userId };
    }
  });

export const markOkiFeedbackShown = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean }> => {
    const { markFeedbackShown } = await import("./oki-feedback.server");
    return { ok: await markFeedbackShown(context.userId) };
  });

export const pauseOkiFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ forever: z.boolean() }).parse(d))
  .handler(async ({ context, data }): Promise<{ ok: boolean }> => {
    const { setFeedbackPause } = await import("./oki-feedback.server");
    return { ok: await setFeedbackPause(context.userId, data.forever) };
  });

const submitSchema = z.object({
  point: z.string().max(30),
  section: z.string().max(30),
  context: z.string().max(300).optional(),
  text: z.string().max(2000).optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  choice: z.string().max(80).nullable().optional(),
});

export const submitOkiFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => submitSchema.parse(d))
  .handler(async ({ context, data }): Promise<{ ok: boolean; id?: string }> => {
    const text = cleanFeedbackText(data.text);
    const choice = data.choice ? cleanFeedbackText(data.choice, 80) : null;
    const rating = data.rating ?? null;
    if (!text && !choice && rating == null) return { ok: false };
    const { saveFeedback } = await import("./oki-feedback.server");
    return await saveFeedback(context.userId, {
      point: isFeedbackPoint(data.point) ? data.point : "chat",
      section: isFeedbackSection(data.section) ? data.section : "other",
      context: cleanFeedbackText(data.context, 300),
      text,
      rating,
      choice,
    });
  });

export const addOkiFeedbackDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), text: z.string().max(2000) }).parse(d),
  )
  .handler(async ({ context, data }): Promise<{ ok: boolean }> => {
    const { addFeedbackDetails } = await import("./oki-feedback.server");
    return { ok: await addFeedbackDetails(context.userId, data.id, data.text) };
  });

// ───────────────────────── Владелец ─────────────────────────

export type FeedbackReportResult =
  | { ok: true; rows: ReportRow[]; clusters: ReportCluster[]; truncated: boolean; pending: number }
  | { ok: false; forbidden?: boolean };

async function isAdmin(context: { supabase: unknown; userId: string }): Promise<boolean> {
  return (await loadUserFeatures(context.supabase, context.userId)).admin;
}

const rangeSchema = z.object({
  from: z.string().max(40).nullable().optional(),
  to: z.string().max(40).nullable().optional(),
});

function isoOrNull(v: string | null | undefined): string | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export const getOkiFeedbackReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rangeSchema.parse(d))
  .handler(async ({ context, data }): Promise<FeedbackReportResult> => {
    if (!(await isAdmin(context))) return { ok: false, forbidden: true };
    const { loadFeedbackReport } = await import("./oki-feedback.server");
    const r = await loadFeedbackReport(isoOrNull(data.from), isoOrNull(data.to));
    return r.ok
      ? { ok: true, rows: r.rows, clusters: r.clusters, truncated: r.truncated, pending: r.pending }
      : { ok: false };
  });

export const classifyPendingOkiFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean; done: number; left: number }> => {
    if (!(await isAdmin(context))) return { ok: false, done: 0, left: 0 };
    const { classifyPendingFeedback } = await import("./oki-feedback.server");
    return { ok: true, ...(await classifyPendingFeedback()) };
  });
