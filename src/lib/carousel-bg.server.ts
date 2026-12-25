/**
 * Фоны от нейросети для слайдов карусели (1.443). Та же генерация, что у «Картинок»:
 * только подписка или админ (checkGenerationAccess), ключ провайдера только на сервере.
 * Каждый фон - скрытая строка generated_content (kind image, params.carousel_bg = true, carousel_id, slide).
 */
import { CAROUSEL_BG_MODEL_ID, backgroundPrompt, carouselBackgroundUnitCost, type CarouselDoc } from "./carousel";

export type BgJobDeps = {
  access: (userId: string) => Promise<"subscription" | "not_configured" | null>;
  buildTask: (prompt: string) => { ok: true; body: { model: string; input: Record<string, unknown> } } | { ok: false };
  createTask: (body: { model: string; input: Record<string, unknown> }) => Promise<{ ok: true; taskId: string } | { ok: false; error: string }>;
  /** Завести скрытую строку фона и запустить опрос провайдера; вернуть id строки. */
  insertRow: (p: { userId: string; carouselId: string; slide: number; prompt: string; taskId: string; credits?: number }) => Promise<string | null>;
  debit?: (userId: string, amount: number, reason: string) => Promise<{ ok: true; balance: number } | { ok: false; reason: string }>;
  refund?: (userId: string, amount: number, reason: string) => Promise<unknown>;
};

export type BgJobResult =
  | { ok: true; bgIds: string[] }
  | {
      ok: false;
      error: "subscription" | "not_configured" | "limit" | "unavailable" | "save" | "no_credits";
      cap?: number;
      cost?: number;
      balance?: number;
    };

/**
 * Запускает по одной генерации на слайд. Ничего не запускает без доступа (суточного потолка нет, ограничение только кредитами).
 * С опцией charge списывает цену фона за каждый слайд (со всех аккаунтов, включая админов) и возвращает кредиты
 * за слайды, фон которых не запустился; сбой уже запущенного фона возвращает кредиты этого слайда через опрос.
 */
export async function startBackgroundJobs(
  p: { userId: string; carouselId: string; doc: CarouselDoc; charge?: boolean; prepaid?: boolean },
  deps: BgJobDeps,
): Promise<BgJobResult> {
  const block = await deps.access(p.userId);
  if (block) return { ok: false, error: block };
  const want = p.doc.slides.length;
  const unit = p.charge || p.prepaid ? carouselBackgroundUnitCost() : 0;
  const debitNow = Boolean(p.charge) && !p.prepaid;
  const total = unit * want;
  if (debitNow && total > 0 && deps.debit) {
    const debit = await deps.debit(p.userId, total, `carousel_bg:${want}`);
    if (!debit.ok) return { ok: false, error: debit.reason === "insufficient" ? "no_credits" : "save", cost: total };
  }
  const refund = async (slides: number) => {
    if (unit > 0 && slides > 0 && deps.refund) await Promise.resolve(deps.refund(p.userId, unit * slides, "carousel_bg_refund")).catch(() => undefined);
  };
  const bgIds: string[] = [];
  for (let i = 0; i < want; i++) {
    const prompt = backgroundPrompt(p.doc, i);
    const built = deps.buildTask(prompt);
    if (!built.ok) {
      if (bgIds.length) {
        await refund(want - bgIds.length);
        return { ok: true, bgIds };
      }
      await refund(want);
      return { ok: false, error: "unavailable" };
    }
    const task = await deps.createTask(built.body);
    if (!task.ok) {
      bgIds.push("");
      await refund(1);
      if (!bgIds.some(Boolean) && i === want - 1) return { ok: false, error: "unavailable" };
      continue;
    }
    const id = await deps.insertRow({ userId: p.userId, carouselId: p.carouselId, slide: i, prompt, taskId: task.taskId, credits: unit });
    if (!id) await refund(1);
    bgIds.push(id ?? "");
  }
  return { ok: true, bgIds };
}

export async function realBgDeps(): Promise<BgJobDeps> {
  const gen = await import("./content-generation.server");
  const { buildKieTask } = await import("./kie-client.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    access: (u) => gen.checkGenerationAccess(u),
    buildTask: (prompt) => {
      const b = buildKieTask({ model: CAROUSEL_BG_MODEL_ID, prompt, aspect: "4:5", params: {}, refs: {} });
      return b.ok ? { ok: true, body: b.body } : { ok: false };
    },
    createTask: async (body) => {
      const t = await gen.createKieTask(body);
      if (!t.ok) console.error("carousel bg start failed", t.error);
      return t.ok ? { ok: true, taskId: t.taskId } : { ok: false, error: t.error };
    },
    debit: async (userId, amount, reason) => {
      const { debitCredits } = await import("./credits.server");
      return debitCredits(supabaseAdmin as never, userId, amount, reason);
    },
    refund: async (userId, amount, reason) => {
      const { refundCredits } = await import("./credits.server");
      return refundCredits(supabaseAdmin as never, userId, amount, reason);
    },
    insertRow: async ({ userId, carouselId, slide, prompt, taskId, credits }) => {
      const { data, error } = await supabaseAdmin
        .from("generated_content")
        .insert({
          user_id: userId,
          kind: "image",
          model: CAROUSEL_BG_MODEL_ID,
          prompt,
          params: {
            carousel_bg: true,
            carousel_id: carouselId,
            slide,
            ...(credits && credits > 0 ? { _credits_charged: credits, _credits_refunded: false } : {}),
          },
          status: "processing",
          aspect: "4:5",
          hidden: true,
          task_id: taskId,
        } as never)
        .select("id, created_at")
        .single();
      if (error || !data) {
        console.error("carousel bg insert failed", error?.message);
        return null;
      }
      const row = data as unknown as { id: string; created_at: string };
      gen.pollInBackground({ id: row.id, user_id: userId, kind: "image", task_id: taskId, status: "processing", created_at: row.created_at });
      return row.id;
    },
  };
}
