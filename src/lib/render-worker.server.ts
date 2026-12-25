import { humanizeText } from "./humanize-text";
import { scenarioScreenParagraphs, splitScenarioText } from "./scenario-samples";
import { createHash, timingSafeEqual } from "node:crypto";
import { isCleanFunnelBatch, isFunnelSourcePath } from "./funnel-clean";
import { z } from "zod";
import { fallbackHooks, type HookLang } from "./cabinet-content";
import { HOOK_SCENARIO_MAX, hookForVideo } from "./hook-text";
import { parseTextStyle } from "./text-style";

export type WorkerAction = "claim" | "upload-url" | "complete" | "fail";
export type WorkerBatch = {
  id: string;
  user_id: string;
  status?: string;
  niche?: string | null;
  lang?: string | null;
  kind?: string | null;
  template_id?: string | null;
  /** «Сценарные ролики» (0036): scenario - хук-история на белой плашке, подпись из reel_batch_assets.scenario_caption. */
  reel_style?: string | null;
};
export type WorkerOutput = { sequence: number; object_path: string; hook_text: string };
export const DEMO_WATERMARK = {
  ru: "xReels · демо",
  en: "xReels · demo",
} as const;

/** Тип исходника для воркера: фото (JPG, PNG, WebP) или видео. */
export function sourceKind(contentType: string | null | undefined): "image" | "video" {
  return /^image\/(jpeg|png|webp)$/i.test(contentType ?? "") ? "image" : "video";
}

export function demoWatermarkText(lang: string | null | undefined): string {
  return lang === "en" ? DEMO_WATERMARK.en : DEMO_WATERMARK.ru;
}

export type WorkerReachTemplate = {
  id: string;
  hook_type: string | null;
  cut_point_sec: number | null;
  cut_frame: number | null;
  duration_sec: number | null;
  fps: number | null;
  hook_duration_sec: number | null;
  tail_path: string | null;
  audio_path: string | null;
  /** 0019: какой кусок заменяет подложка. Нет поля — «начало». */
  insert_position?: string | null;
  insert_start_sec?: number | null;
  insert_end_sec?: number | null;
  head_path?: string | null;
  text_layers: Array<Record<string, unknown>>;
};

export type ReachInsertSegment = {
  position: "start" | "middle";
  start_sec: number;
  end_sec: number | null;
};

/**
 * Заменяемый кусок шаблона для воркера. Пустое поле, «середина» без head или
 * кривые времена — «начало» (как у шаблонов, разобранных до 0019).
 */
export function reachInsertSegment(
  template: Pick<
    WorkerReachTemplate,
    "insert_position" | "insert_start_sec" | "insert_end_sec" | "head_path" | "cut_point_sec"
  >,
): ReachInsertSegment {
  const num = (value: unknown) =>
    value == null || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
  const cut = num(template.cut_point_sec);
  if (template.insert_position === "middle") {
    const start = num(template.insert_start_sec);
    const end = num(template.insert_end_sec);
    if (template.head_path && start != null && end != null && start > 0 && end > start) {
      return { position: "middle", start_sec: start, end_sec: end };
    }
  }
  return { position: "start", start_sec: 0, end_sec: cut };
}

export interface WorkerStore {
  claim(): Promise<WorkerBatch | null>;
  assets(batchId: string): Promise<
    {
      object_path: string;
      file_name: string;
      content_type?: string | null;
      hook_text?: string | null;
      code_word?: string | null;
      backing_kind?: string | null;
      text_style?: unknown;
    }[]
  >;
  /** Шаблон охватного ролика (хвост, аудио, слои текста) — только для kind=reach. */
  reachTemplate?(templateId: string): Promise<WorkerReachTemplate | null>;
  downloadReach?(path: string, seconds: number): Promise<string>;
  download(path: string, seconds: number): Promise<string>;
  batch(id: string): Promise<WorkerBatch | null>;
  upload(path: string): Promise<string>;
  complete(id: string, outputs: WorkerOutput[]): Promise<boolean>;
  fail(id: string): Promise<boolean>;
  /** Сценарные ролики: переносит подписи подложек в готовые ролики (caption пустой). Возвращает число записанных. */
  applyScenarioCaptions?(id: string): Promise<number>;
  /** Партия автопилота: ставит approved_at готовым роликам, чтобы placeAutopilotReadyOutputs поставил их в медиаплан. */
  approveAutopilotBatch?(id: string): Promise<number>;
  /** Сколько видео воркер пропустил (битый файл) в готовой сборке: кабинет покажет плашку. Без миграции 0022 бросает ошибку. */
  markSkipped?(id: string, count: number): Promise<void>;
  /** Пометить исходники, которые воркер признал битыми, чтобы автопилот их больше не брал. */
  markBrokenSources?(userId: string, paths: string[]): Promise<void>;
  /** If omitted, claim does not send watermark_text (older stores / tests). */
  hasActivePlan?(userId: string): Promise<boolean>;
  /** Сколько сборок пользователя было до этой (без упавших): первая сборка воронки - без водяного знака. */
  earlierBatches?(userId: string, batchId: string): Promise<number>;
  /** Сценарный ролик (1.168): актуальный трек из подборки (ссылка на час) или null. */
  scenarioMusic?(
    batchId: string,
  ): Promise<{ id: string; download_url: string; title: string } | null>;
}

const sequence = z.number().int().min(1).max(10000);
const batchInput = z.object({
  batch_id: z
    .string()
    .uuid()
    .transform((id) => id.toLowerCase()),
});
const uploadInput = batchInput.extend({ sequence }).strict();
const completeInput = batchInput
  .extend({
    outputs: z
      .array(
        z
          .object({
            sequence,
            object_path: z.string().min(1).max(700),
            hook_text: z.string().max(2000),
          })
          .strict(),
      )
      .min(1)
      .max(500),
    /** Видео, которые воркер пропустил (битый файл): сборка готова без них. Пишем в лог и число в reel_batches.skipped_sources. */
    skipped: z
      .array(
        z
          .object({
            sequence,
            error: z.string().transform((text) => text.trim().slice(0, 300) || "Render failed"),
          })
          .strict(),
      )
      .max(500)
      .optional(),
  })
  .strict();
// Длинный текст ошибки (ffmpeg кладёт в него всю команду и stderr) не повод отвечать 400:
// тогда партия навсегда остаётся в processing. Обрезаем до 2000 символов; размер тела ограничен 2 МБ выше.
const failInput = batchInput
  .extend({
    error: z.string().transform((text) => text.trim().slice(0, 2000) || "Render failed"),
  })
  .strict();
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function loadReachClaim(store: WorkerStore, info: WorkerBatch | null) {
  if ((info?.kind ?? "standard") !== "reach") return null;
  if (!info?.template_id || !store.reachTemplate || !store.downloadReach) {
    throw new Error("Reach batch is missing a template");
  }
  const template = await store.reachTemplate(info.template_id);
  if (!template?.tail_path || !template.audio_path) throw new Error("Reach template is not ready");
  const segment = reachInsertSegment(template);
  const [tail_download_url, audio_download_url, head_download_url] = await Promise.all([
    store.downloadReach(template.tail_path, 3600),
    store.downloadReach(template.audio_path, 3600),
    segment.position === "middle" && template.head_path
      ? store.downloadReach(template.head_path, 3600)
      : Promise.resolve(null),
  ]);
  return {
    template_id: template.id,
    hook_type: template.hook_type ?? "unknown",
    cut_point_sec: template.cut_point_sec == null ? null : Number(template.cut_point_sec),
    cut_frame: template.cut_frame,
    duration_sec: template.duration_sec == null ? null : Number(template.duration_sec),
    fps: template.fps == null ? null : Number(template.fps),
    hook_duration_sec:
      template.hook_duration_sec == null ? null : Number(template.hook_duration_sec),
    insert_position: segment.position,
    insert_start_sec: segment.start_sec,
    insert_end_sec: segment.end_sec,
    ...(head_download_url ? { head_download_url } : {}),
    tail_download_url,
    audio_download_url,
    text_layers: template.text_layers,
  };
}

export async function handleRenderWorker(
  request: Request,
  action: WorkerAction,
  deps: {
    token?: string | undefined;
    store: () => Promise<WorkerStore>;
    log?: (message: string) => void;
    hooks?: (niche: string | null, lang: HookLang, count: number) => Promise<string[]>;
  },
): Promise<Response> {
  const supplied = /^Bearer ([^\s]+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
  // Fixed-size digests avoid early returns based on either credential's length.
  const matches = timingSafeEqual(
    createHash("sha256").update(supplied).digest(),
    createHash("sha256")
      .update(deps.token ?? "")
      .digest(),
  );
  if (!matches || !supplied || !deps.token) return json({ error: "Unauthorized" }, 401);
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    let raw: unknown = {};
    if (action !== "claim") {
      if (Number(request.headers.get("Content-Length")) > 2_000_000)
        return json({ error: "Body too large" }, 413);
      const body = await request.text();
      if (new TextEncoder().encode(body).length > 2_000_000)
        return json({ error: "Body too large" }, 413);
      try {
        raw = JSON.parse(body);
      } catch {
        return json({ error: "Invalid JSON" }, 400);
      }
    }
    if (action === "claim") {
      const store = await deps.store();
      const batch = await store.claim();
      if (!batch) return json({ batch: null });
      try {
        const assets = await store.assets(batch.id);
        if (
          !assets.length ||
          assets.some((asset) => !asset.object_path.startsWith(`${batch.user_id}/`))
        )
          throw new Error("Invalid source assets");
        const info = await store.batch(batch.id);
        const niche = info?.niche ?? null;
        const lang: HookLang = info?.lang === "en" ? "en" : "ru";
        let hooks = fallbackHooks(niche, lang, assets.length);
        // Хуки, утверждённые человеком до сборки, важнее генерации.
        const approved = assets.map((asset) => asset.hook_text?.trim() || "");
        if (deps.hooks && approved.some((h) => !h)) {
          try {
            const generated = await deps.hooks(niche, lang, assets.length);
            hooks = hooks.map((fallback, i) => {
              const h = generated[i]?.trim();
              return h && h.length <= 60 ? h : fallback;
            });
          } catch {
            (deps.log ?? console.error)("Hook generation failed, using niche presets");
          }
        }
        // На видео только хук: призыв с кодовым словом уходит в подпись при публикации.
        // Если в утверждённом хуке модель уже дописала призыв — снимаем его.
        const scenario = info?.reel_style === "scenario" && info?.kind !== "reach";
        const hookFor = (index: number) =>
          hookForVideo(approved[index] || hooks[index]!, scenario ? HOOK_SCENARIO_MAX : undefined);
        // Сценарный ролик (до 3 абзацев) или подложка с основным заголовком + коротким доп. текстом (2 абзаца через \n\n).
        const paragraphsFor = (index: number) => {
          const raw = approved[index] ?? "";
          if (!scenario && !/\n\s*\n/.test(raw)) return null;
          const list = scenario ? scenarioScreenParagraphs(humanizeText(raw), 3) : splitScenarioText(humanizeText(raw));
          return list.length >= 2 ? list.slice(0, scenario ? 3 : 2) : null;
        };
        const signed = await Promise.all(
          assets.map(async (asset, index) => {
            const blocks = paragraphsFor(index);
            return {
              sequence: index + 1,
              file_name: asset.file_name,
              download_url: await store.download(asset.object_path, 3600),
              hook_text: blocks?.join(" ") || hookFor(index) || hooks[index]!,
              ...(blocks ? { hook_paragraphs: blocks } : {}),
              // Фото воркер превращает в ролик из одного кадра; старые воркеры поле игнорируют.
              kind: sourceKind(asset.content_type),
              ...(asset.backing_kind ? { backing_kind: asset.backing_kind } : {}),
              // Сценарный ролик или 2-блочная подложка (заголовок + доп. текст): отдельные плашки. Старые воркеры поле игнорируют.
              ...(scenario || blocks ? { hook_style: "scenario" } : {}),
              // Вид и позиция плашки из превью (0083/0091): воркер ставит текст туда же. Старые воркеры поле игнорируют.
              ...(parseTextStyle(asset.text_style) ? { text_style: parseTextStyle(asset.text_style) } : {}),
            };
          }),
        );
        // Водяного знака нет ни у кого (v1.63): watermark_text воркеру больше не отправляем.
        // Демо ограничено только числом роликов (DEMO_VIDEOS, сервер и триггеры БД).
        const reach = await loadReachClaim(store, info);
        // Трендовый трек из подборки вшивается в сценарный ролик. Нет трека или сбой - звук как раньше.
        let music: { id: string; download_url: string; title: string } | null = null;
        if (scenario && store.scenarioMusic) {
          try {
            music = await store.scenarioMusic(batch.id);
          } catch {
            music = null;
          }
        }
        return json({
          batch: {
            id: batch.id,
            user_id: batch.user_id,
            ...(reach ? { kind: "reach", template_id: reach.template_id } : {}),
          },
          assets: signed,
          ...(reach ? { reach } : {}),
          ...(music ? { music } : {}),
        });
      } catch {
        await store.fail(batch.id);
        throw new Error("Could not prepare source assets");
      }
    }
    const parsed = (
      action === "upload-url" ? uploadInput : action === "complete" ? completeInput : failInput
    ).safeParse(raw);
    if (!parsed.success) return json({ error: "Invalid payload" }, 400);
    const store = await deps.store();
    const batch = await store.batch(parsed.data.batch_id);
    if (!batch) return json({ error: "Batch not found" }, 404);
    if (batch.status !== "processing") return json({ error: "Batch is not processing" }, 409);
    if (action === "upload-url") {
      const input = uploadInput.parse(raw);
      const object_path = `${batch.user_id}/${batch.id}/reel-${input.sequence}.mp4`;
      return json({ object_path, upload_url: await store.upload(object_path) });
    }
    if (action === "complete") {
      const input = completeInput.parse(raw);
      const sequences = new Set(input.outputs.map((o) => o.sequence));
      if (
        sequences.size !== input.outputs.length ||
        input.outputs.some(
          (o) => o.object_path !== `${batch.user_id}/${batch.id}/reel-${o.sequence}.mp4`,
        )
      ) {
        return json({ error: "Output path or sequence mismatch" }, 400);
      }
      if (!(await store.complete(batch.id, input.outputs)))
        return json({ error: "Batch is not processing" }, 409);
      if (store.applyScenarioCaptions) {
        try {
          await store.applyScenarioCaptions(batch.id);
        } catch {
          (deps.log ?? console.error)(`Render batch ${batch.id}: could not store captions`);
        }
      }
      if (input.skipped?.length) {
        const list = input.skipped
          .map(
            (s) =>
              `#${s.sequence}: ${(deps.token ? s.error.split(deps.token).join("[redacted]") : s.error).replace(/Bearer\s+\S+/gi, "Bearer [redacted]").replace(/[\r\n\x00-\x1f]/g, " ")}`,
          )
          .join("; ");
        (deps.log ?? console.error)(
          `Render batch ${batch.id} ready without ${input.skipped.length} broken source(s): ${list}`,
        );
        // Плашка в кабинете - не повод отвечать воркеру ошибкой: ролики уже записаны.
        const count = new Set(input.skipped.map((s) => s.sequence)).size;
        try {
          await store.markSkipped?.(batch.id, count);
        } catch {
          (deps.log ?? console.error)(`Render batch ${batch.id}: could not store skipped count`);
        }
        try {
          if (store.markBrokenSources && store.assets) {
            const assets = await store.assets(batch.id);
            const skippedSeq = new Set(input.skipped.map((s) => s.sequence));
            const paths = assets
              .map((asset, index) => ({ path: asset.object_path, sequence: index + 1 }))
              .filter((row) => skippedSeq.has(row.sequence))
              .map((row) => row.path);
            if (paths.length) await store.markBrokenSources(batch.user_id, paths);
          }
        } catch {
          (deps.log ?? console.error)(`Render batch ${batch.id}: could not mark broken sources`);
        }
      }
      // Ролики, собранные автопилотом, сразу подтверждаем, чтобы они встали в медиаплан
      // даже если в профиле выключен auto_approve.
      if (store.approveAutopilotBatch) {
        try {
          await store.approveAutopilotBatch(batch.id);
        } catch {
          (deps.log ?? console.error)(`Render batch ${batch.id}: autopilot approve failed`);
        }
      }
      // Слоты и отложенная публикация - без открытия кабинета, если автопилот включён.
      try {
        const { placeAutopilotReadyOutputs } = await import("./autopilot-refill.server");
        await placeAutopilotReadyOutputs(batch.user_id);
      } catch (error) {
        (deps.log ?? console.error)(`Render batch ${batch.id}: autopilot place failed`);
      }
      // Пуш «Видео готово - от OKI» в браузеры (один раз на сборку). Ролики в Telegram уже шлёт notifyBatchReady ниже.
      if (batch.kind !== "cuts") {
        try {
          const { notifyVideoReadyInBackground } = await import("./video-ready-notify.server");
          notifyVideoReadyInBackground(batch.user_id, "batch:" + batch.id, {
            lang: batch.lang === "en" ? "en" : "ru",
            telegram: false,
          });
        } catch {
          (deps.log ?? console.error)(`Render batch ${batch.id}: push notify failed`);
        }
      }
      // Готовые ролики - и в Telegram, если человек подключил бота. Воркеру не ждать отправки.
      try {
        const { telegramConfig } = await import("./telegram/config.server");
        if (telegramConfig()) {
          const { notifyBatchReady } = await import("./telegram/notify.server");
          const work = notifyBatchReady(batch.id).catch(() => undefined);
          const waitUntil = (request as Request & { waitUntil?: (p: Promise<unknown>) => void })
            .waitUntil;
          if (typeof waitUntil === "function") waitUntil.call(request, work);
          else await work;
        }
      } catch {
        (deps.log ?? console.error)(`Render batch ${batch.id}: telegram notify failed`);
      }
    } else {
      const input = failInput.parse(raw);
      if (!(await store.fail(batch.id))) return json({ error: "Batch is not processing" }, 409);
      // The error comes from an external caller: strip credentials and control characters before logging.
      const safeError = input.error
        .split(deps.token)
        .join("[redacted]")
        .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
        .replace(/[\r\n\x00-\x1f]/g, " ");
      (deps.log ?? console.error)(`Render batch ${batch.id} failed: ${safeError}`);
    }
    return json({ ok: true });
  } catch {
    (deps.log ?? console.error)("Render worker operation failed");
    return json({ error: "Worker operation failed" }, 500);
  }
}
