/**
 * Фоны от нейросети для слайдов карусели (1.443). Та же генерация, что у «Картинок»:
 * только подписка или админ (checkGenerationAccess), общий дневной лимит GENERATION_DAILY_CAP, ключ провайдера только на сервере.
 * Каждый фон - скрытая строка generated_content (kind image, params.carousel_bg = true, carousel_id, slide).
 */
import { CAROUSEL_BG_MODEL_ID, backgroundPrompt, type CarouselDoc } from "./carousel";

export type BgJobDeps = {
  access: (userId: string) => Promise<"subscription" | "not_configured" | null>;
  countToday: (userId: string) => Promise<number>;
  cap: number;
  buildTask: (prompt: string) => { ok: true; body: { model: string; input: Record<string, unknown> } } | { ok: false };
  createTask: (body: { model: string; input: Record<string, unknown> }) => Promise<{ ok: true; taskId: string } | { ok: false; error: string }>;
  /** Завести скрытую строку фона и запустить опрос провайдера; вернуть id строки. */
  insertRow: (p: { userId: string; carouselId: string; slide: number; prompt: string; taskId: string }) => Promise<string | null>;
};

export type BgJobResult =
  | { ok: true; bgIds: string[] }
  | { ok: false; error: "subscription" | "not_configured" | "limit" | "unavailable" | "save"; cap?: number };

/** Запускает по одной генерации на слайд. Ничего не запускает без доступа или если не хватает дневного лимита на все слайды. */
export async function startBackgroundJobs(p: { userId: string; carouselId: string; doc: CarouselDoc }, deps: BgJobDeps): Promise<BgJobResult> {
  const block = await deps.access(p.userId);
  if (block) return { ok: false, error: block };
  const want = p.doc.slides.length;
  let used: number;
  try {
    used = await deps.countToday(p.userId);
  } catch {
    return { ok: false, error: "save" };
  }
  if (used + want > deps.cap) return { ok: false, error: "limit", cap: deps.cap };
  const bgIds: string[] = [];
  for (let i = 0; i < want; i++) {
    const prompt = backgroundPrompt(p.doc, i);
    const built = deps.buildTask(prompt);
    if (!built.ok) return bgIds.length ? { ok: true, bgIds } : { ok: false, error: "unavailable" };
    const task = await deps.createTask(built.body);
    if (!task.ok) {
      if (!bgIds.some(Boolean)) return { ok: false, error: "unavailable" };
      bgIds.push("");
      continue;
    }
    const id = await deps.insertRow({ userId: p.userId, carouselId: p.carouselId, slide: i, prompt, taskId: task.taskId });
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
    countToday: (u) => gen.countGenerationsToday(u),
    cap: gen.GENERATION_DAILY_CAP,
    buildTask: (prompt) => {
      const b = buildKieTask({ model: CAROUSEL_BG_MODEL_ID, prompt, aspect: "4:5", params: {}, refs: {} });
      return b.ok ? { ok: true, body: b.body } : { ok: false };
    },
    createTask: async (body) => {
      const t = await gen.createKieTask(body);
      if (!t.ok) console.error("carousel bg start failed", t.error);
      return t.ok ? { ok: true, taskId: t.taskId } : { ok: false, error: t.error };
    },
    insertRow: async ({ userId, carouselId, slide, prompt, taskId }) => {
      const { data, error } = await supabaseAdmin
        .from("generated_content")
        .insert({
          user_id: userId,
          kind: "image",
          model: CAROUSEL_BG_MODEL_ID,
          prompt,
          params: { carousel_bg: true, carousel_id: carouselId, slide },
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
