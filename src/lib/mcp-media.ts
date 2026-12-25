/**
 * MCP generate_media (T-728): разбор понятных параметров ИИ-клиента в запрос генерации «Моего контента».
 * Чистые функции без базы - удобно тестировать. Сам запуск идёт через runCreateGeneration,
 * поэтому подписка, кредиты (для всех, включая админов) и автовозврат - те же, что в кабинете.
 */
import {
  CONTENT_MODELS,
  IMAGE_ASPECTS,
  contentModel,
  defaultSettings,
  videoAspects,
  videoQualities,
  type ContentModel,
} from "./content-models";

/** Публичное имя модели в ответах MCP (в кабинете happywan показывается как Happy One). */
export function mcpModelName(model: ContentModel): string {
  if (model.id === "happywan") return "Happy One";
  if (model.id === "happywan-prime") return "Happy One Prime";
  return model.name;
}

/** Модели, доступные через MCP: картинки и видео, без аватаров и без «подключим позже». */
export function mcpMediaModels(): ContentModel[] {
  return CONTENT_MODELS.filter((m) => (m.group === "image" || m.group === "video") && !m.later);
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[\s_\-.]+/g, "");

const ALIASES: Record<string, string> = {
  happyone: "happywan",
  happyone1: "happywan",
  хеппиван: "happywan",
  хэппиван: "happywan",
  happyoneprime: "happywan-prime",
  nanobanana: "nano-banana-2",
  нанобанана: "nano-banana-2",
  nanobananapro: "nano-banana-pro",
  seedance: "seedance-2-pro",
  seedance2: "seedance-2-pro",
  seedance20: "seedance-2-pro",
  seedance25: "seedance-2-5",
  seedance26: "seedance-2-6",
  gptimage: "gpt-image-2",
  muse: "muse-video-2",
  omni: "google-omni-flash",
};

export function resolveMcpModel(raw: string): ContentModel | null {
  const key = norm(raw);
  if (!key) return null;
  const alias = ALIASES[key];
  if (alias) return contentModel(alias);
  for (const m of CONTENT_MODELS) {
    if (norm(m.id) === key || norm(m.name) === key || norm(mcpModelName(m)) === key) return m;
  }
  return null;
}

export const MCP_DEFAULT_IMAGE_MODEL = "nano-banana-pro";
export const MCP_DEFAULT_VIDEO_MODEL = "happywan";

export type McpMediaArgs = {
  prompt: string;
  type?: "image" | "video";
  model?: string;
  aspect?: string;
  aspectRatio?: string;
  duration?: number;
  count?: number;
  size?: string;
  quality?: string;
  resolution?: string;
  sound?: boolean;
};

export type McpMediaRequest = {
  model: ContentModel;
  type: "image" | "video";
  prompt: string;
  aspect: string;
  params: Record<string, string | number | boolean>;
  count: number;
};

export function mcpModelsHint(): string {
  const list = mcpMediaModels()
    .map((m) => `${mcpModelName(m)} (${m.group === "image" ? "картинка" : "видео"})`)
    .join(", ");
  return `Доступные модели: ${list}.`;
}

export function buildMcpMediaRequest(
  args: McpMediaArgs,
): { ok: true; req: McpMediaRequest } | { ok: false; error: string } {
  const prompt = args.prompt.trim();
  if (!prompt) return { ok: false, error: "Передай prompt - что сгенерировать." };

  let model: ContentModel;
  if (args.model && args.model.trim()) {
    const found = resolveMcpModel(args.model);
    if (!found)
      return { ok: false, error: `Не знаю модель «${args.model.trim()}». ${mcpModelsHint()}` };
    if (found.group === "avatar" || found.later) {
      return {
        ok: false,
        error: `Модель «${mcpModelName(found)}» через ИИ-подключение недоступна. ${mcpModelsHint()}`,
      };
    }
    model = found;
  } else {
    model = contentModel(args.type === "video" ? MCP_DEFAULT_VIDEO_MODEL : MCP_DEFAULT_IMAGE_MODEL);
  }
  const type = model.group === "image" ? "image" : "video";
  if (args.type && args.type !== type) {
    return {
      ok: false,
      error: `Модель «${mcpModelName(model)}» делает ${type === "image" ? "картинки" : "видео"}, а type = ${args.type}. ${mcpModelsHint()}`,
    };
  }
  if (prompt.length > model.promptMaxChars) {
    return {
      ok: false,
      error: `Промпт слишком длинный для «${mcpModelName(model)}»: максимум ${model.promptMaxChars} символов.`,
    };
  }

  const def = defaultSettings(model);
  const params: Record<string, string | number | boolean> = {};
  let aspect: string;

  if (type === "image") {
    const a = (args.aspect ?? args.aspectRatio)?.trim();
    if (a && !(IMAGE_ASPECTS as readonly string[]).includes(a)) {
      return {
        ok: false,
        error: `Формат «${a}» не подходит для картинок. Доступно: ${IMAGE_ASPECTS.join(", ")}.`,
      };
    }
    aspect = a || def.aspect;
    if (args.size) {
      const size = args.size.trim().toUpperCase();
      if (!model.sizes?.includes(size)) {
        return {
          ok: false,
          error: `Размер «${args.size}» недоступен для «${mcpModelName(model)}». Доступно: ${(model.sizes ?? []).join(", ")}.`,
        };
      }
      params["size"] = size;
    }
    if (args.quality && model.quality) {
      const q = args.quality.trim().toLowerCase();
      if (!["low", "medium", "high"].includes(q))
        return { ok: false, error: "quality: low, medium или high." };
      params["quality"] = q;
    }
    if (args.duration !== undefined)
      return { ok: false, error: "duration задаётся только для видео." };
    const count = args.count ?? 1;
    params["count"] = count;
    return { ok: true, req: { model, type, prompt, aspect, params, count } };
  }

  const aspects = videoAspects(model);
  const a = (args.aspect ?? args.aspectRatio)?.trim();
  if (a && !aspects.includes(a)) {
    return {
      ok: false,
      error: `Формат «${a}» не подходит для «${mcpModelName(model)}». Доступно: ${aspects.join(", ")}.`,
    };
  }
  aspect = a || (aspects.includes(def.aspect) ? def.aspect : aspects[0]!);
  if (args.duration !== undefined) {
    const d = model.duration ?? { min: 4, max: 15, def: 5 };
    if (!Number.isInteger(args.duration) || args.duration < d.min || args.duration > d.max) {
      return {
        ok: false,
        error: `duration для «${mcpModelName(model)}»: целое число секунд от ${d.min} до ${d.max}.`,
      };
    }
    params["duration"] = args.duration;
  }
  const res = (args.resolution ?? args.quality)?.trim().toLowerCase();
  if (res) {
    const allowed = videoQualities(model);
    const match = allowed.find(
      (q) => q.toLowerCase() === res || q.toLowerCase() === res.replace("к", "k"),
    );
    if (!match)
      return {
        ok: false,
        error: `Разрешение «${res}» недоступно для «${mcpModelName(model)}». Доступно: ${allowed.join(", ")}.`,
      };
    params["quality"] = match;
  }
  if (args.sound !== undefined) params["sound"] = args.sound;
  if (args.count !== undefined && args.count !== 1)
    return {
      ok: false,
      error: "За один вызов можно сделать одно видео (count только для картинок, 1-4).",
    };
  if (args.size)
    return {
      ok: false,
      error: "size задаётся только для картинок; для видео используй resolution.",
    };
  return { ok: true, req: { model, type, prompt, aspect, params, count: 1 } };
}

export const MCP_MEDIA_STATUS_RU: Record<string, string> = {
  queued: "в очереди",
  processing: "генерируется",
  ready: "готово",
  failed: "не получилось",
};
