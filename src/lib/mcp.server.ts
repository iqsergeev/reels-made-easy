/**
 * MCP-сервер xReels (Streamable HTTP, без сессий): https://xreels.one/mcp (MCP_SERVER_URL).
 * Обратная модель: пользователь подключает наш сервер в своего ИИ-ассистента по URL и API-ключу.
 * Авторизация - Bearer API-ключ (api-keys.server.ts), лимит запросов на ключ.
 * Инструменты не дублируют логику кабинета: зовут те же функции, что и серверные функции кабинета
 * (cabinetStateFor, workshopStateFor, loadBackingCards, startReelBatchFor, batchStatusesFor, hookPreviewFor),
 * поэтому лимиты тарифа и проверки - те же, что в интерфейсе. Отвечаем application/json (SSE не нужен).
 */
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { MCP_RATE_WINDOW_SECONDS, MCP_SECTION_URL, PLANS_URL, UNPACK_URL } from "./api-keys";
import { planLimitReason } from "./plan-limit";
import { wwwAuthenticate } from "./mcp-oauth";
import { isDemoLimitError } from "./demo-limit";
import { CHANGELOG } from "./changelog";
import { UPLOAD_MAX } from "./upload-limits";
import { MCP_AREA_LABEL, canUse, fullScopes, type McpArea, type McpScopes } from "./mcp-scopes";
import { mcpScheduleCarouselArgs } from "./mcp-carousel";
import { mcpScheduleReelArgs } from "./mcp-reel";
import { mcpUnscheduleReelArgs } from "./mcp-unschedule-reel";
import { MCP_INLINE_MAX_CHARS, MCP_REFS_MAX, MCP_REFS_PARAM, mcpReferenceArg, mcpReferenceSchema, readAcceptedRefs } from "./mcp-references";
import { mcpImportReelArgs } from "./mcp-import-reel";
import { mcpImportCarouselArgs } from "./mcp-import-carousel";

export const MCP_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;
const DEFAULT_PROTOCOL = "2025-06-18";

/** scopes - права ключа по разделам (0079); нет - полный доступ (тесты, старые ключи). */
type Scope = {
  supabase: SupabaseClient<Database>;
  userId: string;
  scopes?: McpScopes;
  actionsEnabled?: boolean;
};

/**
 * Инструменты с действиями (сборка, генерация, публикация) решает переключатель «Действия» у ключа
 * (api_keys.actions_enabled, 0081). Флаг сервера MCP_WRITE_TOOLS_ENABLED - только аварийный выключатель:
 * явно выставленный false (или 0 / off / no) запрещает действия всем ключам, отсутствие флага не запрещает.
 */
export function writeToolsEnabled(): boolean {
  const v = typeof process !== "undefined" ? process.env?.["MCP_WRITE_TOOLS_ENABLED"] : undefined;
  return !["false", "0", "off", "no"].includes((v ?? "").trim().toLowerCase());
}
export const TOOL_DISABLED_TEXT = "Инструмент пока выключен, его включит владелец.";
export const ACTIONS_OFF_TEXT = `У этого ключа выключены действия. Включи переключатель «Действия» у ключа в разделе «MCP-подключение»: ${MCP_SECTION_URL}`;
type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const STATUS_RU: Record<string, string> = {
  queued: "в очереди",
  processing: "собирается",
  ready: "готово",
  failed: "не получилось",
};

/** Отказ по тарифу или распаковке - понятный текст и ссылка, куда идти. */
export function refusalText(error: string, paymentRequired = false): string {
  const msg = error.trim() || "Не получилось. Попробуй ещё раз.";
  if (paymentRequired || planLimitReason(msg) || isDemoLimitError({ message: msg })) {
    return `${msg}\n\nЭто ограничение подписки. Подписка и оплата: ${PLANS_URL}`;
  }
  if (/(распаков|памят|баз[аыеуой]\s+знаний)/i.test(msg))
    return `${msg}\n\nОбновить базу знаний о тебе: ${UNPACK_URL}`;
  return msg;
}

export const MCP_HOOKS_NO_SUBSCRIPTION_TEXT = `Генерация хуков через MCP работает по подписке. Подписка и оплата: ${PLANS_URL}`;
export const MCP_HOOKS_NO_CREDITS_TEXT = `Кредиты закончились - генерация хуков не выполнена. Новый пакет придёт с началом следующего месяца подписки. Подписка: ${PLANS_URL}`;

export type McpHooksAccessDeps = {
  isAdmin: (userId: string) => Promise<boolean>;
  isPaid: (userId: string) => Promise<boolean>;
  credits: (userId: string) => Promise<{ ok: boolean }>;
};

const realHooksAccessDeps: McpHooksAccessDeps = {
  isAdmin: async (userId) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { loadUserFeatures } = await import("./user-features");
      return (await loadUserFeatures(supabaseAdmin, userId)).admin;
    } catch {
      return false;
    }
  },
  isPaid: async (userId) => (await import("./unpack.server")).loadUnpackPaid(userId),
  credits: async (userId) => (await import("./oki-billing.server")).okiCreditsGate(userId),
};

let hooksAccessDeps: McpHooksAccessDeps = realHooksAccessDeps;

/** Только для тестов. */
export function __setMcpHooksAccessDeps(d: McpHooksAccessDeps | null): void {
  hooksAccessDeps = d ?? realHooksAccessDeps;
}

/** generate_hooks: без подписки (кроме админа) и без кредитов модель не зовём. */
export async function mcpHooksAccess(
  userId: string,
  deps: McpHooksAccessDeps = hooksAccessDeps,
): Promise<{ ok: true; admin: boolean } | { ok: false; text: string }> {
  const admin = await deps.isAdmin(userId);
  if (!admin && !(await deps.isPaid(userId)))
    return { ok: false, text: MCP_HOOKS_NO_SUBSCRIPTION_TEXT };
  // Кредиты проверяем и у админа: списания для всех одинаковые.
  if (!(await deps.credits(userId)).ok) return { ok: false, text: MCP_HOOKS_NO_CREDITS_TEXT };
  return { ok: true, admin };
}

/** Понятный отказ генерации «Моего контента» для ИИ-клиента. */
export function mcpGenerationError(
  res: { error: string; cost?: number; maxChars?: number },
  modelName: string,
): string {
  switch (res.error) {
    case "subscription":
      return refusalText("Генерация картинок и видео работает по подписке.", true);
    case "insufficient_credits":
      return refusalText(
        `Кредитов не хватает: нужно ${res.cost ?? "больше"}, генерация не запущена и ничего не списано.`,
        true,
      );
    case "not_configured":
    case "disabled":
    case "unavailable":
      return "Генерация сейчас недоступна. Попробуй ещё раз через минуту.";
    case "busy":
      return "Сервис генерации сейчас занят. Попробуй ещё раз через минуту.";
    case "later":
      return `Модель «${modelName}» пока недоступна.`;
    case "prompt_too_long":
      return `Промпт слишком длинный для «${modelName}»${res.maxChars ? `: максимум ${res.maxChars} символов` : ""}.`;
    case "ref_lost":
      return "Не получилось передать референс модели. Генерация не запущена, кредиты не списаны.";
    case "refs":
      return "Для этой модели нужны референсы - запусти её в «Моём контенте».";
    case "already_in_progress":
      return "Такая же генерация уже в работе - дождись её завершения, чтобы не списать кредиты дважды.";
    default:
      return "Не получилось сохранить генерацию. Попробуй ещё раз.";
  }
}

type McpMediaRunner = (
  data: {
    model: string;
    prompt: string;
    aspect: string;
    params: Record<string, string | number | boolean | string[]>;
  },
  context: { userId: string; supabase: never },
) => Promise<
  | {
      ok: true;
      item: { id: string; status: string };
      items: { id: string; status: string }[];
      stub?: boolean;
      creditsBalance?: number;
    }
  | { ok: false; error: string; cost?: number; maxChars?: number }
>;
type McpRefsPreparer = typeof import("./mcp-references.server").prepareMcpReferences;
let mcpRefsPreparer: McpRefsPreparer | null = null;
/** Только для тестов: подменить подготовку референсов. */
export function __setMcpRefsPreparer(p: McpRefsPreparer | null): void {
  mcpRefsPreparer = p;
}
let mcpMediaRunner: McpMediaRunner | null = null;
/** Только для тестов: подменить запуск генерации «Моего контента». */
export function __setMcpMediaRunner(r: McpMediaRunner | null): void {
  mcpMediaRunner = r;
}

function ok(payload: unknown): ToolResult {
  return {
    content: [
      {
        type: "text",
        text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}
function fail(text: string): ToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

const empty = z.object({}).passthrough();
const limitArg = (max: number, def: number) => z.number().int().min(1).max(max).default(def);
const dateArg = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата в формате ГГГГ-ММ-ДД");

type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  args: z.ZodTypeAny;
  readOnly: boolean;
  /** Раздел xReels, права на который нужны ключу. */
  area: McpArea;
  /** Заглушка: инструмента ещё нет, всегда отвечает «выключен». */
  stub?: boolean;
  run: (scope: Scope, args: never) => Promise<ToolResult>;
};

async function cabinet() {
  return import("./cabinet.functions");
}

export const MCP_TOOLS: Tool[] = [
  {
    name: "get_profile",
    title: "Профиль и база знаний о тебе",
    description:
      "Профиль автора в xReels: подписка, остаток бесплатных роликов, ниша, бриф, кодовое слово, время публикаций, очередь сборок и база знаний о тебе (ответы и профиль автора). Только чтение.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    args: empty,
    readOnly: true,
    area: "profile",
    run: async (scope) => {
      const { workshopStateFor } = await cabinet();
      const { buildState } = await import("./author-unpack.functions");
      const [ws, unpack] = await Promise.all([workshopStateFor(scope), buildState(scope.userId)]);
      // Ниша, бриф и кодовое слово - только если у ключа есть чтение раздела «Ниша».
      const niche = canUse(scope.scopes ?? fullScopes(), "niche", "read");
      return ok({
        plan: ws.plan === "active" ? "подписка активна" : "без подписки",
        subscriptionExpiresAt: ws.subscriptionExpiresAt,
        freeVideosLeft: ws.plan === "active" ? null : ws.remainingDemoVideos,
        paymentRequired: ws.paymentRequired,
        ...(niche
          ? {
              niche: ws.niche,
              nicheSubtype: ws.nicheSubtype,
              brief: ws.brief,
              codeWord: ws.codeWord,
              codeWordMode: ws.codeWordMode,
            }
          : {}),
        postingSlotsMoscow: ws.postingSlots,
        queue: ws.queue,
        unpack: unpack.ok
          ? {
              started: unpack.started,
              confirmed: unpack.confirmed,
              mode: unpack.mode,
              status: unpack.status,
              progress: unpack.progress,
              answers: unpack.history.map((h) => ({ question: h.question, answer: h.answer })),
              profile: unpack.profile,
            }
          : null,
        plansUrl: PLANS_URL,
      });
    },
  },
  {
    name: "list_backings",
    title: "Подложки",
    description:
      "Список загруженных подложек (исходных видео) пользователя: путь, имя файла, размер, тип и временная ссылка на просмотр. Путь (path) нужен для start_reel_build. Только чтение.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 20,
          description: "Сколько подложек вернуть",
        },
      },
      additionalProperties: false,
    },
    args: z.object({ limit: limitArg(50, 20) }),
    readOnly: true,
    area: "workshop",
    run: async (scope, args: { limit: number }) => {
      const { loadBackingCards } = await import("./reach-section.functions");
      const { backings } = await loadBackingCards(scope.supabase, scope.userId);
      return ok({
        total: backings.length,
        backings: backings.slice(0, args.limit).map((b) => ({
          path: b.path,
          name: b.name,
          sizeBytes: b.size,
          contentType: b.contentType,
          lastUsedAt: b.lastUsedAt ?? null,
          previewUrl: b.url,
        })),
      });
    },
  },
  {
    name: "list_library",
    title: "Мой контент",
    description:
      "Весь «Мой контент»: все видео, изображения и карусели (генерации и готовые ролики из сборок). Список - поле items, счётчики по типам - counts (all, video, image, carousel), всего по выбранному фильтру - total. Фильтр type: all, video, image или carousel. Постранично: limit и offset, следующая страница - nextOffset. У готовых роликов из сборок дополнительно хук, описание, статус (ждёт проверки, не в плане, запланирован, опубликован) и дата публикации. Поле reels - только готовые ролики из сборок, как раньше. Поле avatars - паспорта из «Моих аватаров»: id аватара, описание, характеристики и файлы с постоянными id (image, video, audio). Только чтение.",
    inputSchema: {
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: ["all", "video", "image", "carousel"],
          default: "all",
          description: "Что вернуть: всё, только видео, только изображения или только карусели",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 200,
          default: 20,
          description: "Сколько элементов вернуть",
        },
        offset: {
          type: "integer",
          minimum: 0,
          default: 0,
          description: "С какого элемента начать (для следующей страницы бери nextOffset). Поле reels листается так же: всего готовых роликов - reelsTotal, следующая страница - reelsNextOffset. У готовых роликов есть accountId, taskId и postUrl",
        },
      },
      additionalProperties: false,
    },
    args: z.object({
      type: z.enum(["all", "video", "image", "carousel"]).default("all"),
      limit: limitArg(200, 20),
      offset: z.number().int().min(0).max(100000).default(0),
    }),
    readOnly: true,
    area: "content",
    run: async (
      scope,
      args: { type: "all" | "video" | "image" | "carousel"; limit: number; offset: number },
    ) => {
      const { cabinetStateFor } = await cabinet();
      const lib = await import("./mcp-library");
      const state = await cabinetStateFor(scope, { allReels: true });
      const { publicationFields } = await import("./calendar-query");
      const allReels = [...state.calendar]
        .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
        .map((r) => ({
          id: r.id,
          batchId: r.batchId,
          hook: r.hook,
          caption: r.caption,
          kind: r.kind,
          status: r.scheduledFor
            ? r.publishStatus === "published"
              ? "опубликован"
              : "запланирован"
            : r.approved === false
              ? "ждёт проверки"
              : "не в плане",
          scheduledFor: r.scheduledFor || null,
          publishStatus: r.publishStatus,
          ...(() => {
            const f = publicationFields(
              (r.publications ?? []).map((p) => ({ ...p, taskId: p.zernioPostId ?? null })),
              r.publishStatus,
              r.taskId,
            );
            return { accountId: f.accountId, taskId: f.taskId, postUrl: f.postUrl };
          })(),
          videoUrl: r.url,
          createdAt: r.createdAt ?? null,
        }));
      // Поле reels: готовые ролики из сборок, постранично теми же limit и offset.
      const reels = allReels.slice(args.offset, args.offset + args.limit);
      const reelsNext = args.offset + reels.length;
      let generated: import("./mcp-library").LibraryEntry[] = [];
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin
          .from("generated_content")
          .select("*")
          .eq("user_id", scope.userId)
          .order("created_at", { ascending: false })
          .limit(2000);
        if (error) console.error("mcp library generated failed", error.code ?? "error");
        const rows = ((data ?? []) as unknown as import("./mcp-library").GeneratedRow[]).filter(
          (g) => g.hidden !== true,
        );
        const gen = await import("./content-generation.server");
        const urls = await gen
          .signGenerated(
            rows.filter((g) => g.status === "ready" && g.file_path).map((g) => g.file_path!),
          )
          .catch(() => new Map<string, string>());
        generated = rows.map((g) =>
          lib.generatedEntry(g, g.file_path ? (urls.get(g.file_path) ?? null) : null),
        );
      } catch (e) {
        console.error("mcp library generated failed", e instanceof Error ? e.message : "error");
      }
      let avatars: unknown[] = [];
      try {
        const { listUserAvatars } = await import("./user-avatars.server");
        avatars = (await listUserAvatars(scope.userId)).map((a) => ({
          id: a.id,
          name: a.name,
          description: a.description,
          traits: a.traits,
          files: a.files.map((f) => ({ id: f.id, type: f.kind, name: f.name, url: f.url })),
        }));
      } catch {
        avatars = [];
      }
      const all = [...generated, ...allReels.map((r) => lib.reelEntry(r))];
      const page = lib.libraryPage(all, { type: args.type, limit: args.limit, offset: args.offset });
      return ok({
        readyReels: state.readyReels,
        shown: reels.length,
        reelsTotal: allReels.length,
        reelsNextOffset: reelsNext < allReels.length ? reelsNext : null,
        reels,
        type: args.type,
        counts: page.counts,
        total: page.total,
        offset: page.offset,
        itemsShown: page.shown,
        nextOffset: page.nextOffset,
        items: page.items,
        avatars,
      });
    },
  },
  {
    name: "get_calendar",
    title: "Медиаплан",
    description:
      "Медиаплан (календарь публикаций): запланированные ролики с датой и временем, статус публикации и время публикаций по Москве. В списке есть и обычные ролики из сборок (source: reel), и AI-ролики из «Моего контента» (source: ai) - у них id, дата, статус, режим reelsMode (trial - пробный, feed - в ленту), звук sound (original - оригинальный, music - музыка) и описание caption. Можно ограничить датами from и to (ГГГГ-ММ-ДД), аккаунтом account и статусом publishStatus. У каждой записи есть accountId, taskId, status и postUrl. total - сколько всего найдено; постранично - limit и offset, следующая страница - nextOffset. Без limit возвращается весь список. Только чтение.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "С даты, ГГГГ-ММ-ДД" },
        to: { type: "string", description: "По дату включительно, ГГГГ-ММ-ДД" },
        account: { type: "string", description: "id или username подключённого аккаунта" },
        publishStatus: {
          type: "array",
          items: { type: "string", enum: ["none", "scheduled", "publishing", "published", "failed"] },
          description: "Только записи с этими статусами публикации",
        },
        limit: { type: "integer", minimum: 1, maximum: 1000, description: "Сколько записей вернуть. Без него - все" },
        offset: { type: "integer", minimum: 0, default: 0, description: "С какой записи начать (nextOffset)" },
      },
      additionalProperties: false,
    },
    args: z.object({
      from: dateArg.optional(),
      to: dateArg.optional(),
      account: z.string().min(1).max(120).optional(),
      publishStatus: z
        .union([
          z.enum(["none", "scheduled", "publishing", "published", "failed"]),
          z.array(z.enum(["none", "scheduled", "publishing", "published", "failed"])).min(1).max(5),
        ])
        .optional(),
      limit: z.number().int().min(1).max(1000).optional(),
      offset: z.number().int().min(0).max(100000).default(0),
    }),
    readOnly: true,
    area: "plan",
    run: async (
      scope,
      args: {
        from?: string;
        to?: string;
        account?: string;
        publishStatus?: string | string[];
        limit?: number;
        offset: number;
      },
    ) => {
      const { cabinetStateFor } = await cabinet();
      const { calendarPage, moscowDay: day, publicationFields, readAllPages } = await import("./calendar-query");
      const query = {
        ...args,
        publishStatus: args.publishStatus === undefined ? undefined : [args.publishStatus].flat(),
      };
      const state = await cabinetStateFor(scope, { calendar: query });
      const planned = state.calendar
        .filter((r) => r.scheduledFor)
        .map((r) => {
          const reelMode = r.videoOptions?.mode ?? null;
          const networks = formatCalendarNetworks(r.publications ?? [], {
            socialAccounts: state.socialAccounts ?? [],
            instagram: state.instagram ?? null,
            tiktok: state.tiktok ?? null,
            facebook: state.facebook ?? null,
            reelMode,
          });
          return {
            id: r.id,
            scheduledFor: r.scheduledFor,
            dayMoscow: day(r.scheduledFor),
            hook: r.hook,
            caption: r.caption,
            publishStatus: r.publishStatus,
            ...publicationFields(networks, r.publishStatus, r.taskId),
            ...(reelMode ? { reelsMode: reelMode } : {}),
            networks,
          };
        });
      // AI-ролики из «Моего контента» (generated_content, слот в params.mediaplan_at) - наравне с обычными.
      let ai: import("./generated-caption").GeneratedCalendarEntry[] = [];
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { generatedCalendarEntries } = await import("./generated-caption");
        const [{ data, error }, prof] = await Promise.all([
          readAllPages<import("./generated-caption").GeneratedCalendarSource>(
            (a, b) =>
              supabaseAdmin
                .from("generated_content")
                .select("id, kind, model, prompt, params, status, hidden, created_at")
                .eq("user_id", scope.userId)
                .in("kind", ["video", "avatar"])
                .not("params->>mediaplan_at", "is", null)
                .order("id")
                .range(a, b) as never,
          ),
          supabaseAdmin
            .from("profiles")
            .select("instagram_reels_mode")
            .eq("user_id", scope.userId)
            .maybeSingle(),
        ]);
        if (error) console.error("mcp calendar generated failed", error.code ?? "error");
        const accountMode =
          (prof.data as { instagram_reels_mode?: string | null } | null)?.instagram_reels_mode === "trial"
            ? "trial"
            : "feed";
        ai = generatedCalendarEntries(
          (data ?? []) as unknown as import("./generated-caption").GeneratedCalendarSource[],
          { accountMode, ...(args.from ? { from: args.from } : {}), ...(args.to ? { to: args.to } : {}) },
        );
      } catch (e) {
        console.error("mcp calendar generated failed", e instanceof Error ? e.message : "error");
      }
      const merged = [
        ...planned.map((r) => ({ ...r, source: "reel" as const })),
        ...ai.map((e) => ({ ...e, ...publicationFields(e.networks, e.publishStatus) })),
      ];
      const page = calendarPage(merged, query);
      return ok({
        postingSlotsMoscow: state.postingSlots,
        total: page.total,
        offset: page.offset,
        shown: page.shown,
        nextOffset: page.nextOffset,
        planned: page.items,
      });
    },
  },
  {
    name: "start_reel_build",
    title: "Запустить сборку роликов",
    description: `Запускает сборку роликов с хуками из подложек (по одной на ролик, до ${UPLOAD_MAX} за раз). Подложки - path из list_backings. Хуки можно передать свои (например, из generate_hooks), иначе их подберёт xReels. Действуют те же лимиты подписки, что в кабинете. Возвращает batchId для get_build_status.`,
    inputSchema: {
      type: "object",
      properties: {
        backings: {
          type: "array",
          minItems: 1,
          maxItems: UPLOAD_MAX,
          items: { type: "string" },
          description: "Пути подложек (path из list_backings)",
        },
        hooks: {
          type: "array",
          items: { type: "string" },
          description: "Необязательно: хук на каждый ролик, по порядку подложек",
        },
        lang: {
          type: "string",
          enum: ["ru", "en"],
          default: "ru",
          description: "Язык текста на видео",
        },
      },
      required: ["backings"],
      additionalProperties: false,
    },
    args: z.object({
      backings: z.array(z.string().min(1).max(700)).min(1).max(UPLOAD_MAX),
      hooks: z.array(z.string().max(2000)).max(UPLOAD_MAX).optional(),
      lang: z.enum(["ru", "en"]).default("ru"),
    }),
    readOnly: false,
    area: "workshop",
    run: async (scope, args: { backings: string[]; hooks?: string[]; lang: "ru" | "en" }) => {
      const { loadBackingCards } = await import("./reach-section.functions");
      const { workshopStateFor } = await cabinet();
      const { startReelBatchFor, reelBatchInput } = await import("./reel-batches.functions");
      const [{ backings }, ws] = await Promise.all([
        loadBackingCards(scope.supabase, scope.userId),
        workshopStateFor(scope),
      ]);
      const byPath = new Map(backings.map((b) => [b.path, b]));
      const missing = args.backings.filter((p) => !byPath.has(p));
      if (missing.length) {
        return fail(`Не нашёл подложки: ${missing.join(", ")}. Возьми path из list_backings.`);
      }
      const parsed = reelBatchInput.safeParse({
        assets: args.backings.map((p, i) => {
          const b = byPath.get(p)!;
          const hook = args.hooks?.[i]?.trim();
          return {
            path: b.path,
            name: b.name,
            size: b.size,
            contentType: b.contentType,
            ...(hook ? { hookText: hook } : {}),
          };
        }),
        niche: ws.niche,
        lang: args.lang,
        style: "simple",
      });
      if (!parsed.success)
        return fail("Проверь подложки и хуки: хук слишком длинный или подложка не подходит.");
      const res = await startReelBatchFor(scope, parsed.data);
      if (!res.ok)
        return fail(
          refusalText(res.error, "paymentRequired" in res && res.paymentRequired === true),
        );
      return ok({
        batchId: res.id,
        status: STATUS_RU["queued"],
        hint: "Статус сборки - get_build_status.",
      });
    },
  },
  {
    name: "get_build_status",
    title: "Статус сборки",
    description:
      "Статус сборок роликов: в очереди, собирается, готово, не получилось. С batchId - одна сборка, без него - последние. Только чтение.",
    inputSchema: {
      type: "object",
      properties: { batchId: { type: "string", description: "id сборки из start_reel_build" } },
      additionalProperties: false,
    },
    args: z.object({ batchId: z.string().uuid().optional() }),
    readOnly: true,
    area: "workshop",
    run: async (scope, args: { batchId?: string }) => {
      const { batchStatusesFor } = await cabinet();
      const res = await batchStatusesFor(scope);
      if (!res.ok) return fail("Не получилось прочитать статусы. Попробуй ещё раз.");
      const label = (s: string) => STATUS_RU[s] ?? s;
      if (args.batchId) {
        const s = res.statuses[args.batchId];
        if (!s) return fail("Сборка не найдена.");
        return ok({ batchId: args.batchId, status: label(s), raw: s });
      }
      return ok({
        batches: Object.entries(res.statuses)
          .slice(0, 20)
          .map(([batchId, s]) => ({ batchId, status: label(s), raw: s })),
      });
    },
  },
  {
    name: "generate_hooks",
    title: "Сгенерировать хуки",
    description:
      "Генерирует хуки (заголовки на видео) под нишу и базу знаний о тебе, без повторов с прошлыми. Хуки можно передать в start_reel_build. Ничего не публикует. Работает по подписке и списывает кредиты (обычно 1 за вызов).",
    inputSchema: {
      type: "object",
      properties: {
        count: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 3,
          description: "Сколько хуков",
        },
        lang: { type: "string", enum: ["ru", "en"], default: "ru" },
      },
      additionalProperties: false,
    },
    args: z.object({ count: limitArg(10, 3), lang: z.enum(["ru", "en"]).default("ru") }),
    readOnly: false,
    area: "workshop",
    run: async (scope, args: { count: number; lang: "ru" | "en" }) => {
      // Генерация зовёт модель за наш счёт: только с подпиской (или админ) и с кредитами (1.482).
      const access = await mcpHooksAccess(scope.userId);
      if (!access.ok) return fail(access.text);
      const { workshopStateFor } = await cabinet();
      const { hookPreviewFor, hookPreviewInput } = await import("./hook-preview.functions");
      const ws = await workshopStateFor(scope);
      const b = ws.brief;
      const input = hookPreviewInput.parse({
        niche: ws.niche,
        nicheSubtype: (ws.nicheSubtype ?? "").slice(0, 200),
        codeWord: (ws.codeWordMode === "none" ? "" : (ws.codeWord ?? "")).slice(0, 40),
        product: b.product.slice(0, 200),
        audience: b.audience.slice(0, 200),
        tone: b.tone,
        notes: b.notes.slice(0, 5).map((n) => n.slice(0, 300)),
        about: b.about.slice(0, 600),
        lang: args.lang,
        count: args.count,
      });
      const { collectAiUsage } = await import("./ai-usage.server");
      const { chargeAiUsage } = await import("./oki-billing.server");
      const { result: res, calls } = await collectAiUsage(() =>
        hookPreviewFor(scope.userId, input),
      );
      if ("error" in res && res.error) return fail(refusalText(res.error));
      // Списываем только если модель реально ответила (запасные заготовки без модели - бесплатно).
      const charge = await chargeAiUsage({
        userId: scope.userId,
        calls,
        admin: access.admin,
        billableKinds: "all",
        kind: "mcp_hooks",
      });
      return ok({
        hooks: res.hooks,
        ...(charge ? { credits: { charged: charge.credits, balance: charge.balance } } : {}),
      });
    },
  },
  {
    name: "get_niche",
    title: "Ниша",
    description:
      "Ниша автора, уточнение ниши, бриф (продукт, аудитория, тон, заметки) и кодовое слово. Только чтение.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    args: empty,
    readOnly: true,
    area: "niche",
    run: async (scope) => {
      const { workshopStateFor } = await cabinet();
      const ws = await workshopStateFor(scope);
      return ok({
        niche: ws.niche,
        nicheSubtype: ws.nicheSubtype,
        brief: ws.brief,
        codeWord: ws.codeWord,
        codeWordMode: ws.codeWordMode,
      });
    },
  },
  {
    name: "generate_media",
    title: "Создать картинку или видео",
    description:
      "Генерирует картинку или видео по промпту в «Моём контенте» - те же модели, что в кабинете: Happy One, Happy One Prime, Seedance, Muse Video, Google Omni Flash, Nano Banana, GPT Image 2. Без model: картинка - Nano Banana Pro, видео - Happy One. Можно задать формат (aspect), длительность видео (duration), число картинок (count 1-4), размер или разрешение. Нужны подписка и кредиты; кредиты списываются у всех, включая админов, при сбое возвращаются. Референсы передавай в references: фото, видео и голос из «Моего контента», «Моих аватаров» или загрузкой (upload_media). Для видеопаспорта с голосом укажи role: passport - голос будет извлечён из аудиодорожки. У видео из «Моих аватаров» голос подключается сам. Если модель не принимает такой референс, вернётся ошибка до списания. Видео и голос принимают Happy One, Happy One Prime, Muse Video 2.0 и модели Seedance. Генерация идёт в фоне: статус и ссылку на готовый файл проверяй через get_media_status по id.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Что сгенерировать" },
        type: {
          type: "string",
          enum: ["image", "video"],
          description: "Картинка или видео (если model не указан)",
        },
        model: {
          type: "string",
          description:
            "Модель: id или название, например happywan или «Happy One», «Happy One Prime», «Seedance 2.0 Pro», «Nano Banana Pro», «GPT Image 2»",
        },
        aspect: {
          type: "string",
          description:
            "Соотношение сторон: картинки 4:5, 2:3, 3:4, 16:9, 9:16, 1:1; видео обычно 9:16, 16:9, 1:1",
        },
        duration: {
          type: "integer",
          minimum: 2,
          maximum: 45,
          description: "Длительность видео в секундах (зависит от модели)",
        },
        count: { type: "integer", minimum: 1, maximum: 4, description: "Сколько картинок, 1-4" },
        size: { type: "string", enum: ["1K", "2K", "4K"], description: "Размер картинки" },
        resolution: {
          type: "string",
          description: "Разрешение видео: 480p, 720p, 1080p, 4K (зависит от модели)",
        },
        quality: {
          type: "string",
          description: "GPT Image 2: low, medium, high; для видео - то же, что resolution",
        },
        sound: { type: "boolean", description: "Видео со звуком" },
        references: mcpReferenceSchema,
      },
      required: ["prompt"],
      additionalProperties: false,
    },
    args: z
      .object({
        prompt: z.string().min(1).max(32_000),
        type: z.enum(["image", "video"]).optional(),
        model: z.string().max(80).optional(),
        aspect: z.string().max(10).optional(),
        aspectRatio: z.string().max(10).optional(),
        duration: z.number().int().optional(),
        count: z.number().int().min(1).max(4).optional(),
        size: z.string().max(10).optional(),
        resolution: z.string().max(10).optional(),
        quality: z.string().max(10).optional(),
        sound: z.boolean().optional(),
        references: z.array(mcpReferenceArg).min(1).max(MCP_REFS_MAX).optional(),
      })
      .strict(),
    readOnly: false,
    area: "content",
    run: async (scope, args: import("./mcp-media").McpMediaArgs & { references?: import("./mcp-references").McpReferenceArg[] }) => {
      const { buildMcpMediaRequest, mcpModelName, MCP_MEDIA_STATUS_RU } =
        await import("./mcp-media");
      const built = buildMcpMediaRequest(args);
      if (!built.ok) return fail(built.error);
      const { req } = built;
      let prompt = req.prompt;
      const params: Record<string, string | number | boolean | string[]> = { ...req.params };
      let prepared: import("./mcp-references.server").PreparedRefs | null = null;
      if (args.references?.length) {
        if (!mcpRefsPreparer) {
          const block = await (await import("./content-generation.server")).checkGenerationAccess(scope.userId);
          if (block) return fail(mcpGenerationError({ error: block }, mcpModelName(req.model)));
        }
        const prepare = mcpRefsPreparer ?? (await import("./mcp-references.server")).prepareMcpReferences;
        const r = await prepare(scope.userId, req.model, args.references);
        if (!r.ok) return fail(r.error);
        prepared = r.refs;
        const { withReferenceHint } = await import("./mcp-references");
        prompt = withReferenceHint(req.model, req.prompt, prepared.accepted, prepared.plan);
        Object.assign(params, prepared.params);
        params[MCP_REFS_PARAM] = JSON.stringify(prepared.accepted);
        if (prepared.params["ref_audioRefs"]) params["sound"] = true;
        if (prepared.params["ref_videoRefs"] && req.model.id.startsWith("happywan")) params["_reference_only"] = true;
      }
      const runCreateGeneration =
        mcpMediaRunner ?? (await import("./content.functions")).runCreateGeneration;
      const res = await runCreateGeneration(
        { model: req.model.id, prompt, aspect: req.aspect, params },
        { userId: scope.userId, supabase: scope.supabase as never },
      );
      if (!res.ok) return fail(mcpGenerationError(res, mcpModelName(req.model)));
      const balance = "creditsBalance" in res ? res.creditsBalance : undefined;
      const { contentCost } = await import("./content-models");
      const charged =
        "stub" in res && res.stub
          ? 0
          : contentCost(req.model, {
              ...params,
              aspect: req.aspect,
              ...(prepared?.inputVideoSeconds ? { inputVideoSeconds: Math.round(prepared.inputVideoSeconds * 100) / 100 } : {}),
            });
      return ok({
        id: res.item.id,
        ids: res.items.map((it) => it.id),
        type: req.type,
        model: mcpModelName(req.model),
        aspect: req.aspect,
        status: MCP_MEDIA_STATUS_RU[res.item.status] ?? res.item.status,
        credits: { charged, ...(balance !== undefined ? { balance } : {}) },
        references: prepared?.accepted ?? [],
        hint: "Генерация идёт в фоне, обычно от полминуты до нескольких минут. Статус и ссылку на файл проверяй: get_media_status с id. Готовое появится в «Моём контенте».",
      });
    },
  },
  {
    name: "get_media_status",
    title: "Статус генерации",
    description:
      "Статус генераций из «Моего контента»: с id (из generate_media) - одна генерация, без id - последние. Готово - вернёт ссылку на файл. Только чтение.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "id генерации из generate_media" },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 10,
          description: "Сколько последних генераций вернуть без id",
        },
      },
      additionalProperties: false,
    },
    args: z.object({ id: z.string().uuid().optional(), limit: limitArg(50, 10) }),
    readOnly: true,
    area: "content",
    run: async (scope, args: { id?: string; limit: number }) => {
      const { MCP_MEDIA_STATUS_RU, mcpModelName } = await import("./mcp-media");
      const { contentModel } = await import("./content-models");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      type Row = {
        id: string;
        kind: string;
        model: string;
        prompt: string;
        status: string;
        aspect: string | null;
        file_path: string | null;
        task_id: string | null;
        error: string | null;
        created_at: string;
        params: unknown;
      };
      const cols = "*";
      let q = supabaseAdmin.from("generated_content").select(cols).eq("user_id", scope.userId);
      q = args.id
        ? q.eq("id", args.id)
        : q.order("created_at", { ascending: false }).limit(args.limit);
      const { data, error } = await q;
      if (error) return fail("Не получилось прочитать статус. Попробуй ещё раз.");
      let rows = (data ?? []) as unknown as Row[];
      if (args.id && !rows.length) return fail("Генерация не найдена.");
      const gen = await import("./content-generation.server");
      const pending = rows.filter(
        (r) =>
          r.task_id &&
          !r.task_id.startsWith("heygen:") &&
          (r.status === "processing" || r.status === "queued"),
      );
      if (pending.length) {
        await Promise.all(
          pending
            .slice(0, 5)
            .map((r) => gen.refreshGeneration({ ...r, user_id: scope.userId }).catch(() => false)),
        );
        let again = supabaseAdmin
          .from("generated_content")
          .select(cols)
          .eq("user_id", scope.userId);
        again = args.id
          ? again.eq("id", args.id)
          : again.order("created_at", { ascending: false }).limit(args.limit);
        const re = await again;
        if (!re.error && re.data) rows = re.data as unknown as Row[];
      }
      const urls = await gen
        .signGenerated(
          rows.filter((r) => r.status === "ready" && r.file_path).map((r) => r.file_path!),
        )
        .catch(() => new Map<string, string>());
      const view = (r: Row) => {
        const p =
          r.params && typeof r.params === "object" ? (r.params as Record<string, unknown>) : {};
        const charged = Number(p["_credits_charged"]);
        return {
          id: r.id,
          type: r.kind,
          model: mcpModelName(contentModel(r.model)),
          prompt: r.prompt,
          aspect: r.aspect,
          status: MCP_MEDIA_STATUS_RU[r.status] ?? r.status,
          url: r.status === "ready" && r.file_path ? (urls.get(r.file_path) ?? null) : null,
          ...(r.status === "failed"
            ? { error: r.error ?? null, creditsRefunded: p["_credits_refunded"] === true }
            : {}),
          ...(Number.isFinite(charged) && charged > 0 ? { creditsCharged: charged } : {}),
          references: readAcceptedRefs(p),
          createdAt: r.created_at,
        };
      };
      if (args.id) return ok(view(rows[0]!));
      return ok({ shown: rows.length, items: rows.map(view) });
    },
  },
  {
    name: "upload_media",
    title: "Загрузить файл",
    description:
      "Загружает фото, видео или аудио для референсов generate_media и для import_reel. Небольшой файл до 8 МБ передай в fileBase64. Для большого файла (готовый MP4 до 300 МБ) передай только fileName: в ответ придёт uploadUrl, отправь на него файл методом PUT с указанным Content-Type. Одним запросом PUT проходит файл до 100 МБ. Для файла от 100 до 300 МБ передай fileUrl - публичную https-ссылку на файл, сервер скачает его сам. Потом вызови upload_media с checkId = полученный id: вернётся проверка файла и его данные (размер, длительность, разрешение, fps, битрейт, кодеки) и лимит. Полученный id используй в references или mediaId.",
    inputSchema: {
      type: "object",
      properties: {
        fileName: { type: "string", description: "Имя файла с расширением, например passport.mp4" },
        fileBase64: { type: "string", description: "Содержимое файла в base64, до 8 МБ" },
        fileUrl: {
          type: "string",
          description:
            "Публичная https-ссылка на файл до 300 МБ: сервер скачает его сам. Для файлов от 100 до 300 МБ",
        },
        checkId: {
          type: "string",
          description:
            "id из upload_media после отправки файла по uploadUrl: проверить загрузку и получить данные файла",
        },
      },
      additionalProperties: false,
    },
    args: z
      .object({
        fileName: z.string().trim().min(1).max(200).optional(),
        fileBase64: z.string().min(16).max(MCP_INLINE_MAX_CHARS).optional(),
        checkId: z.string().trim().min(1).max(120).optional(),
        fileUrl: z.string().trim().min(8).max(2000).optional(),
      })
      .strict(),
    readOnly: false,
    area: "content",
    run: async (
      scope,
      args: { fileName?: string; fileBase64?: string; checkId?: string; fileUrl?: string },
    ) => {
      const gen = await import("./content-generation.server");
      const block = await gen.checkGenerationAccess(scope.userId);
      if (block === "subscription") return fail(refusalText("Загрузка файлов доступна по подписке.", true));
      const refs = await import("./mcp-references.server");
      if (args.fileUrl) {
        const saved = await refs.storeUploadFromUrl(scope.userId, args.fileUrl);
        if (!saved.ok) return fail(saved.error);
        const { ok: _ok3, ...rest3 } = saved;
        return ok(rest3);
      }
      if (args.checkId) {
        const checked = await refs.checkUpload(scope.userId, args.checkId);
        if (!checked.ok) return fail(checked.error);
        const { ok: _ok2, ...rest2 } = checked;
        return ok(rest2);
      }
      if (args.fileBase64) {
        const bytes = refs.decodeBase64(args.fileBase64);
        if (!bytes) return fail("Не получилось прочитать fileBase64.");
        const saved = await refs.storeUpload(scope.userId, bytes);
        if (!saved.ok) return fail(saved.error);
        const { ok: _ok, ...rest } = saved;
        return ok({ ...rest, status: "uploaded" });
      }
      if (!args.fileName) return fail("Передай fileBase64 или fileName.");
      const link = await refs.createUploadLink(scope.userId, args.fileName);
      if (!link.ok) return fail(link.error);
      const { ok: _ok, ...rest } = link;
      return ok({ ...rest, status: "awaiting_upload" });
    },
  },
  {
    name: "import_carousel",
    title: "Импортировать готовую карусель",
    description:
      "Сохраняет готовую карусель из 2-20 слайдов JPG или PNG в «Мой контент» без повторной генерации и без списания кредитов. Порядок, пропорции и качество слайдов сохраняются. slides - список по порядку: id из upload_media (upload_...), id картинки из «Моего контента» или публичная https-ссылка; можно передать строкой или объектом { mediaId } / { url } / { fileBase64 }. Все слайды одного формата (4:5, 3:4, 1:1 и другие от 3:4 до 1.91:1). Необязательные title, caption и idempotencyKey. В ответе carouselId, slideCount и ссылки на слайды - carouselId сразу можно передать в schedule_carousel. Повторный вызов с тем же набором слайдов в том же порядке или с тем же idempotencyKey возвращает ту же карусель (duplicate: true).",
    inputSchema: {
      type: "object",
      properties: {
        slides: {
          type: "array",
          minItems: 2,
          maxItems: 20,
          description: "Слайды по порядку: id из upload_media, id картинки или https-ссылка",
          items: {
            anyOf: [
              { type: "string" },
              {
                type: "object",
                properties: {
                  mediaId: { type: "string" },
                  url: { type: "string" },
                  fileBase64: { type: "string" },
                },
                additionalProperties: false,
              },
            ],
          },
        },
        title: { type: "string", description: "Необязательно: название карусели в «Моём контенте»" },
        caption: { type: "string", description: "Необязательно: описание публикации по умолчанию, до 2200 символов" },
        idempotencyKey: { type: "string", description: "Необязательно: ключ защиты от дублей при повторном запросе" },
      },
      required: ["slides"],
      additionalProperties: false,
    },
    args: mcpImportCarouselArgs,
    readOnly: false,
    area: "content",
    run: async (scope, args: import("./mcp-import-carousel").McpImportCarouselArgs) => {
      const { normalizeSlideArg } = await import("./mcp-import-carousel");
      const slides = args.slides.map(normalizeSlideArg);
      if (slides.some((s) => !s)) return fail("Каждый слайд: id из upload_media, id картинки, https-ссылка или fileBase64.");
      const { importCarousel } = await import("./carousel-import.server");
      const res = await importCarousel(scope.userId, {
        slides: slides as NonNullable<(typeof slides)[number]>[],
        title: args.title,
        caption: args.caption,
        idempotencyKey: args.idempotencyKey,
      });
      if (!res.ok) return fail(res.error);
      const { ok: _ok, ...rest } = res;
      return ok({ ...rest, next: "Передай carouselId в schedule_carousel вместе с account, date и time (по Москве) и caption." });
    },
  },
  {
    name: "schedule_carousel",
    title: "Поставить карусель в медиаплан",
    description:
      "Ставит готовую карусель из «Моего контента» в медиаплан на подключённый Instagram-аккаунт: аккаунт (id или username), ID карусели, дата и время по Москве (date + time) или scheduledFor в ISO с часовым поясом, описание публикации (caption). В назначенное время карусель опубликуется на этот аккаунт. Ничего не публикует сразу.",
    inputSchema: {
      type: "object",
      properties: {
        carouselId: { type: "string", description: "ID готовой карусели из «Моего контента»" },
        account: {
          type: "string",
          description: "Подключённый Instagram-аккаунт: id или username (можно с @)",
        },
        date: {
          type: "string",
          description: "Дата публикации, ГГГГ-ММ-ДД (вместе с time, по Москве)",
        },
        time: { type: "string", description: "Время публикации, ЧЧ:ММ по Москве" },
        scheduledFor: {
          type: "string",
          description:
            "Или дата и время в ISO 8601 с часовым поясом, например 2026-12-30T18:00:00+03:00",
        },
        caption: { type: "string", description: "Описание публикации, до 2200 символов" },
      },
      required: ["carouselId", "account"],
      additionalProperties: false,
    },
    args: mcpScheduleCarouselArgs,
    readOnly: false,
    area: "plan",
    run: async (scope, args: import("./mcp-carousel").McpScheduleCarouselArgs) => {
      const { scheduleCarouselForMcp, realScheduleDeps } = await import("./mcp-carousel");
      const res = await scheduleCarouselForMcp(scope.userId, args, await realScheduleDeps());
      return res.ok ? ok(res.payload) : fail(res.text);
    },
  },
  {
    name: "schedule_reel",
    title: "Поставить ролик в медиаплан",
    description:
      "Ставит готовый ролик из сборки (id из list_library, поле reels) в медиаплан на дату и время: scheduledFor или at (ISO 8601 с часовым поясом) либо пара date (ГГГГ-ММ-ДД) и time (ЧЧ:ММ, по Москве). Необязательный reelsMode задаёт режим Reels в Instagram для этого ролика: «trial» - пробный ролик (Trial Reels, сначала его видят только те, кто не подписан), «feed» - в основную ленту. Без reelsMode остаётся прежний выбор ролика или режим аккаунта. Необязательные account (id или username подключённого аккаунта) и caption (описание). Если включены автопилот и «Публиковать сам», ролик сразу уходит в отложенную публикацию; иначе ждёт в медиаплане, и публикуешь его кнопкой «Опубликовать». Если ролик уже стоит в отложенной публикации, он переносится на новое время вместе с отложенным постом; описание, звук и режим сохраняются, меняется только то, что передано. Можно поставить дополнительный ролик на любое свободное время, даже если три слота дня уже заняты. Для AI-ролика из «Моего контента» (id из get_calendar, source: ai) можно передать только reelId и caption: поменяется одно описание, а дата, режим и звук останутся прежними; если передать ещё и время, AI-ролик перенесётся на него.",
    inputSchema: {
      type: "object",
      properties: {
        reelId: { type: "string", description: "id готового ролика из list_library (поле reels) или id AI-ролика из get_calendar (source: ai)" },
        scheduledFor: {
          type: "string",
          description: "Дата и время в ISO 8601 с часовым поясом, например 2026-12-30T18:00:00+03:00",
        },
        at: { type: "string", description: "То же, что scheduledFor: ISO 8601 с часовым поясом" },
        date: { type: "string", description: "Дата публикации, ГГГГ-ММ-ДД (вместе с time, по Москве)" },
        time: { type: "string", description: "Время публикации, ЧЧ:ММ по Москве" },
        reelsMode: {
          type: "string",
          enum: ["trial", "feed"],
          description:
            "Режим Reels в Instagram: trial - пробный ролик (Trial Reels), feed - в основную ленту. Необязательно.",
        },
        account: {
          type: "string",
          description: "Необязательно: подключённый аккаунт, id или username (можно с @)",
        },
        caption: { type: "string", description: "Необязательно: описание публикации, до 2200 символов" },
      },
      required: ["reelId"],
      additionalProperties: false,
    },
    args: mcpScheduleReelArgs,
    readOnly: false,
    area: "plan",
    run: async (scope, args: import("./mcp-reel").McpScheduleReelArgs) => {
      const { scheduleReelForMcp, realScheduleReelDeps } = await import("./mcp-reel");
      const res = await scheduleReelForMcp(scope.userId, args, await realScheduleReelDeps());
      return res.ok ? ok(res.payload) : fail(res.text);
    },
  },
  {
    name: "import_reel",
    title: "Импортировать MP4 в медиаплан",
    description:
      "Импортирует финальный MP4 (H.264, до 300 МБ; большой файл сначала загрузи через upload_media по ссылке uploadUrl, а файл от 100 до 300 МБ - через upload_media с fileUrl). Оригинал сохраняется без сжатия и без уменьшения разрешения, в ответе данные видео (размер, длительность, разрешение, fps, битрейт, кодеки) и ставит его в реальную отложенную публикацию на указанный Instagram-аккаунт в режиме trial или feed. mediaId - id из upload_media или видео из list_library. Повторный вызов с тем же файлом и аккаунтом не создаёт дубль. Занятое время на этом аккаунте отклоняется. confirmed: true значит, что задание публикации создано; в ответе taskId, status и postUrl.",
    inputSchema: {
      type: "object",
      properties: {
        mediaId: { type: "string", description: "id видео из upload_media или list_library" },
        account: { type: "string", description: "Instagram-аккаунт: id или username" },
        reelsMode: { type: "string", enum: ["trial", "feed"], description: "trial - пробный ролик, feed - в основную ленту" },
        caption: { type: "string", description: "Описание публикации, до 2200 символов" },
        scheduledFor: { type: "string", description: "Дата и время в ISO 8601 с часовым поясом" },
        date: { type: "string", description: "Дата, ГГГГ-ММ-ДД (вместе с time)" },
        time: { type: "string", description: "Время, ЧЧ:ММ по Москве" },
        originalSound: { type: "boolean", description: "Сохранить оригинальный звук, по умолчанию да" },
      },
      required: ["mediaId", "account", "reelsMode", "caption"],
      additionalProperties: false,
    },
    args: mcpImportReelArgs,
    readOnly: false,
    area: "plan",
    run: async (scope, args: import("./mcp-import-reel").McpImportReelArgs) => {
      const { importReelForMcp, realImportReelDeps } = await import("./mcp-import-reel");
      const res = await importReelForMcp(scope.userId, args, await realImportReelDeps());
      return res.ok ? ok(res.payload) : fail(res.text);
    },
  },
  {
    name: "unschedule_reel",
    title: "Убрать ролик из плана",
    description:
      "Снимает запланированный ролик с медиаплана: отменяет его отложенную публикацию и переводит ролик в статус «не в плане». Сам файл не удаляется и остаётся в «Моём контенте», ролик можно снова поставить в план через schedule_reel. Подходит для готовых роликов и загруженных MP4 (id из get_calendar) и для AI-роликов из «Моего контента» (source: ai). Уже опубликованный ролик снять нельзя. Второе имя этого же инструмента - cancel_reel.",
    inputSchema: {
      type: "object",
      properties: {
        reelId: {
          type: "string",
          description: "id ролика из get_calendar или list_library (поле reels), в том числе загруженного MP4, или id AI-ролика (source: ai)",
        },
      },
      required: ["reelId"],
      additionalProperties: false,
    },
    args: mcpUnscheduleReelArgs,
    readOnly: false,
    area: "plan",
    run: async (scope, args: import("./mcp-unschedule-reel").McpUnscheduleReelArgs) => {
      const { unscheduleReelForMcp, realUnscheduleReelDeps } = await import("./mcp-unschedule-reel");
      const res = await unscheduleReelForMcp(scope.userId, args, await realUnscheduleReelDeps());
      return res.ok ? ok(res.payload) : fail(res.text);
    },
  },
  {
    name: "list_voices",
    title: "Сохранённые голоса для озвучки",
    description:
      "Список голосов для озвучки: встроенные голоса xReels, твои сохранённые голоса из модуля голосов и твои свои голоса, созданные через clone_voice (у них own: true и source: cloned, есть образец previewUrl). Свои голоса видны только их владельцу. У каждого голоса voiceId, название, язык и пол, если известны, и ссылка на пример звучания. Передай voiceId в estimate_voiceover или generate_voiceover. Только чтение.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    args: z.object({}).passthrough(),
    readOnly: true,
    area: "content",
    run: async (scope) => {
      const { listSavedVoices } = await import("./voiceover.server");
      const res = await listSavedVoices(scope.userId);
      return ok({
        shown: res.voices.length,
        voices: res.voices,
        hint: "Чтобы узнать стоимость озвучки до запуска, вызови estimate_voiceover с text и voiceId.",
      });
    },
  },
  {
    name: "clone_voice",
    title: "Создать свой голос по аудиореференсу",
    description:
      "Создаёт свой голос (клонирование) из разрешённого аудиореференса и сохраняет его под именем name с устойчивым voiceId. Аудиореференс: audioUrl (публичная https-ссылка на MP3, WAV, M4A или OGG) или fileId загруженного файла из upload_media. Нужна чистая речь одного голоса от 3 до 30 секунд, длиннее - берутся первые 30 секунд. Обязательно подтверждение разрешения на использование голоса: consent: true (или permissionConfirmed: true). Возвращает voiceId, который появляется в list_voices с пометкой own: true, и образец звучания previewUrl (MP3 на xreels.one). Стоимость создания голоса - 10 кредитов вместе с образцом; с dryRun: true (или estimateOnly: true) показывает стоимость и баланс до списания и ничего не создаёт. Кредиты списываются у всех, включая админов, при сбое возвращаются. Нужна подписка.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Название голоса, например Никита" },
        audioUrl: { type: "string", description: "Публичная https-ссылка на аудиореференс" },
        fileId: { type: "string", description: "id аудиофайла, загруженного через upload_media" },
        consent: {
          type: "boolean",
          description:
            "true - подтверждаю, что у меня есть разрешение на использование этого голоса",
        },
        permissionConfirmed: { type: "boolean", description: "То же, что consent" },
        dryRun: {
          type: "boolean",
          description: "true - только показать стоимость и баланс, без создания голоса и списания",
        },
        estimateOnly: { type: "boolean", description: "То же, что dryRun" },
      },
      required: ["name"],
      additionalProperties: false,
    },
    args: z
      .object({
        name: z.string().max(200).optional(),
        audioUrl: z.string().max(2000).optional(),
        fileId: z.string().max(200).optional(),
        consent: z.boolean().optional(),
        permissionConfirmed: z.boolean().optional(),
        dryRun: z.boolean().optional(),
        estimateOnly: z.boolean().optional(),
      })
      .passthrough(),
    readOnly: false,
    area: "content",
    run: async (scope, args: import("./voice-clone.server").CloneVoiceInput) => {
      const { cloneVoiceForMcp } = await import("./voice-clone.server");
      const res = await cloneVoiceForMcp(scope.userId, args);
      return res.ok ? ok(res.payload) : fail(res.message);
    },
  },
  {
    name: "delete_voice",
    title: "Удалить свой голос",
    description:
      "Удаляет свой клонированный голос по voiceId из list_voices вместе с его аудиореференсом. Встроенные голоса удалить нельзя. Кредиты не списываются.",
    inputSchema: {
      type: "object",
      properties: {
        voiceId: { type: "string", description: "voiceId своего голоса из list_voices" },
      },
      required: ["voiceId"],
      additionalProperties: false,
    },
    args: z.object({ voiceId: z.string().max(200).optional() }).passthrough(),
    readOnly: false,
    area: "content",
    run: async (scope, args: { voiceId?: string }) => {
      const { deleteVoiceForMcp } = await import("./voice-clone.server");
      const res = await deleteVoiceForMcp(scope.userId, args.voiceId);
      return res.ok ? ok(res.payload) : fail(res.message);
    },
  },
  {
    name: "estimate_voiceover",
    title: "Стоимость озвучки до запуска",
    description:
      "Считает стоимость озвучки текста сохранённым голосом (voiceId из list_voices) до запуска: estimatedCredits, текущий баланс и хватит ли кредитов. Ничего не озвучивает и не списывает, работает и без подписки. Озвучка - 4 кредита за каждые начатые 30 секунд речи, минимум 1 кредит. Только чтение.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "Текст для озвучки, до 3000 символов",
        },
        voiceId: {
          type: "string",
          description: "Голос из list_voices: встроенный или свой клонированный voiceId",
        },
        language: {
          type: "string",
          enum: ["ru", "en"],
          description: "Язык озвучки, по умолчанию ru",
        },
      },
      required: ["text", "voiceId"],
      additionalProperties: false,
    },
    args: z
      .object({
        text: z.string().max(10_000).optional(),
        voiceId: z.string().max(200).optional(),
        language: z.string().max(10).optional(),
      })
      .passthrough(),
    readOnly: true,
    area: "content",
    run: async (scope, args: { text?: string; voiceId?: string; language?: string }) => {
      const { estimateVoiceoverFor } = await import("./voiceover.server");
      const res = await estimateVoiceoverFor(scope.userId, args);
      if (!res.ok) return fail(res.message);
      const { ok: _ok, ...rest } = res;
      return ok({
        ...rest,
        next: "Если стоимость подходит, вызови generate_voiceover с теми же text и voiceId.",
      });
    },
  },
  {
    name: "generate_voiceover",
    title: "Озвучить текст сохранённым голосом",
    description:
      "Озвучивает текст (text) сохранённым голосом персонажа по voiceId из list_voices и возвращает ссылку на аудиофайл MP3 (audioUrl). Русский текст перед озвучкой автоматически получает ударения. Стоимость - 4 кредита за каждые начатые 30 секунд речи, минимум 1 кредит; кредиты списываются у всех, включая админов, при сбое возвращаются. С dryRun: true (или estimateOnly: true) только показывает стоимость и баланс до запуска, ничего не озвучивает и не списывает - то же делает estimate_voiceover. Нужна подписка.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "Текст для озвучки, до 3000 символов",
        },
        voiceId: {
          type: "string",
          description: "Голос из list_voices: встроенный или свой клонированный voiceId",
        },
        language: {
          type: "string",
          enum: ["ru", "en"],
          description: "Язык озвучки, по умолчанию ru",
        },
        dryRun: {
          type: "boolean",
          description: "true - только показать стоимость и баланс, без озвучки и списания",
        },
        estimateOnly: { type: "boolean", description: "То же, что dryRun" },
      },
      required: ["text", "voiceId"],
      additionalProperties: false,
    },
    args: z
      .object({
        text: z.string().max(10_000).optional(),
        voiceId: z.string().max(200).optional(),
        language: z.string().max(10).optional(),
        dryRun: z.boolean().optional(),
        estimateOnly: z.boolean().optional(),
      })
      .passthrough(),
    readOnly: false,
    area: "content",
    run: async (
      scope,
      args: {
        text?: string;
        voiceId?: string;
        language?: string;
        dryRun?: boolean;
        estimateOnly?: boolean;
      },
    ) => {
      const vo = await import("./voiceover.server");
      if (args.dryRun || args.estimateOnly) {
        const est = await vo.estimateVoiceoverFor(scope.userId, args);
        if (!est.ok) return fail(est.message);
        const { ok: _ok, ...rest } = est;
        return ok(rest);
      }
      const res = await vo.generateVoiceover(scope.userId, args);
      if (!res.ok) return fail(res.message);
      const { ok: _ok, ...rest } = res;
      return ok(rest);
    },
  },
];

/** Инструмент сейчас выключен: заглушка или запись без флага сервера. */
export function toolDisabled(
  t: Pick<Tool, "readOnly" | "stub">,
  writeOn = writeToolsEnabled(),
): boolean {
  return Boolean(t.stub) || (!t.readOnly && !writeOn);
}
/** Почему действие сейчас недоступно этому ключу; null - можно выполнять (или инструмент только читает). */
export function actionBlocked(
  t: Pick<Tool, "readOnly" | "stub">,
  actionsOn: boolean,
  flagOn = writeToolsEnabled(),
): string | null {
  if (t.readOnly) return null;
  if (!flagOn) return TOOL_DISABLED_TEXT;
  if (!actionsOn) return ACTIONS_OFF_TEXT;
  if (t.stub) return TOOL_DISABLED_TEXT;
  return null;
}

type JsonRpcId = string | number | null;
type JsonRpcMessage = {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
};

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}
function rpcError(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/** Инструменты, доступные ключу: чтение - по праву чтения раздела, действия - по праву записи. */
export function toolList(
  scopes: McpScopes = fullScopes(),
  actionsOn = false,
  flagOn = writeToolsEnabled(),
) {
  const visible = MCP_TOOLS.filter((t) => canUse(scopes, t.area, t.readOnly ? "read" : "write"));
  // cancel_reel - второе имя unschedule_reel: показываем оба, чтобы работал любой вызов.
  const unschedule = visible.find((t) => t.name === "unschedule_reel");
  const listed = unschedule ? [...visible, { ...unschedule, name: "cancel_reel" }] : visible;
  return listed.map(
    (t) => ({
      name: t.name,
      title: t.title,
      description: actionBlocked(t, actionsOn, flagOn)
        ? `${t.description} Сейчас выключен: ${actionBlocked(t, actionsOn, flagOn)}`
        : t.description,
      inputSchema: t.inputSchema,
      annotations: {
        title: t.title,
        readOnlyHint: t.readOnly,
        destructiveHint: false,
        openWorldHint: false,
      },
    }),
  );
}

const INSTRUCTIONS =
  "xReels - сервис, который собирает Reels из твоих видео. Здесь можно прочитать профиль и базу знаний о тебе (get_profile), нишу (get_niche), подложки (list_backings), готовые ролики (list_library), медиаплан (get_calendar) и статус сборок (get_build_status). Действия (генерация хуков, сборка роликов, генерация картинок и видео через generate_media) работают, если у ключа включён переключатель «Действия» и есть право записи на раздел; статус генерации - get_media_status, постановка готовой карусели в медиаплан - schedule_carousel, постановка готового ролика в медиаплан с выбором пробного ролика или основной ленты - schedule_reel. Доступ ограничен правами ключа по разделам.";

async function callTool(
  scope: Scope,
  params: Record<string, unknown> | undefined,
): Promise<ToolResult | null> {
  const name = typeof params?.["name"] === "string" ? params["name"] : "";
  const tool =
    MCP_TOOLS.find((t) => t.name === name) ??
    (name === "cancel_reel" ? MCP_TOOLS.find((t) => t.name === "unschedule_reel") : undefined);
  if (!tool) return null;
  const need = tool.readOnly ? "read" : "write";
  if (!canUse(scope.scopes ?? fullScopes(), tool.area, need)) {
    const what = need === "write" ? "запись" : "чтение";
    return fail(
      `У этого ключа нет права на ${what} в разделе «${MCP_AREA_LABEL[tool.area].ru}». Создай ключ с нужными правами: ${MCP_SECTION_URL}`,
    );
  }
  const blocked = actionBlocked(tool, scope.actionsEnabled === true);
  if (blocked) return fail(blocked);
  const parsed = tool.args.safeParse(params?.["arguments"] ?? {});
  if (!parsed.success) {
    return fail(
      `Неверные параметры: ${parsed.error.issues.map((i) => `${i.path.join(".") || "аргументы"} - ${i.message}`).join("; ")}`,
    );
  }
  try {
    return await tool.run(scope, parsed.data as never);
  } catch (e) {
    console.error("mcp tool failed", name, e instanceof Error ? e.message : "error");
    return fail("Не получилось выполнить запрос. Попробуй ещё раз через минуту.");
  }
}

/** Ответ на одно JSON-RPC сообщение; null - уведомление или ответ клиента (ничего не возвращаем). */
export async function handleRpc(scope: Scope, msg: JsonRpcMessage): Promise<object | null> {
  const hasId = msg && typeof msg === "object" && "id" in msg && msg.id !== undefined;
  if (!msg || typeof msg !== "object" || typeof msg.method !== "string") {
    return hasId ? rpcError(msg.id ?? null, -32600, "Invalid Request") : null;
  }
  if (!hasId) return null;
  const id = msg.id as JsonRpcId;
  switch (msg.method) {
    case "initialize": {
      const asked =
        typeof msg.params?.["protocolVersion"] === "string" ? msg.params["protocolVersion"] : "";
      const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked)
        ? asked
        : DEFAULT_PROTOCOL;
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "xreels", title: "xReels", version: CHANGELOG[0]?.version ?? "1.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, {
        tools: toolList(scope.scopes ?? fullScopes(), scope.actionsEnabled === true),
      });
    case "tools/call": {
      const res = await callTool(scope, msg.params);
      if (!res) return rpcError(id, -32602, "Unknown tool");
      return rpcResult(id, res);
    }
    case "resources/list":
      return rpcResult(id, { resources: [] });
    case "prompts/list":
      return rpcResult(id, { prompts: [] });
    default:
      return rpcError(id, -32601, "Method not found");
  }
}

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate, Retry-After",
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...extra },
  });
}

const AUTH_TEXT: Record<number, string> = {
  401:
    "Вход не прошёл. Подключи xReels заново через кнопку «Подключиться» (вход через xReels) или передай API-ключ из раздела подключения в заголовке Authorization: Bearer. Раздел подключения: " +
    MCP_SECTION_URL,
  429: "Слишком много запросов с этим ключом. Подожди минуту.",
  503: "Сервис временно недоступен. Попробуй позже.",
};

export type McpAuth = (
  authorization: string | null,
) => Promise<
  | { ok: true; userId: string; scopes?: McpScopes; actionsEnabled?: boolean }
  | { ok: false; status: 401 | 429 | 503 }
>;

/** Точка входа маршрута /mcp. auth и scope подменяются в тестах. */
export async function handleMcpRequest(
  request: Request,
  deps?: { auth?: McpAuth; scope?: (userId: string) => Promise<Scope> },
): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const authorization = request.headers.get("authorization");
  // Без заголовка сразу 401 со ссылкой на метаданные OAuth: так клиент (Claude, ChatGPT, Grok) запускает вход.
  if (!authorization) {
    return json(rpcError(null, -32001, AUTH_TEXT[401]!), 401, {
      "WWW-Authenticate": wwwAuthenticate(),
    });
  }
  if (request.method !== "POST") {
    // Сессий и потока событий нет: сервер работает без состояния, только POST.
    return json(rpcError(null, -32000, "Method not allowed: используй POST"), 405, {
      Allow: "POST, OPTIONS",
    });
  }
  const auth =
    deps?.auth ??
    (async (h: string | null) => (await import("./api-keys.server")).authenticateApiKey(h));
  const who = await auth(authorization);
  if (!who.ok) {
    const extra: Record<string, string> =
      who.status === 401
        ? { "WWW-Authenticate": wwwAuthenticate("invalid_token") }
        : who.status === 429
          ? { "Retry-After": String(MCP_RATE_WINDOW_SECONDS) }
          : {};
    return json(rpcError(null, -32001, AUTH_TEXT[who.status]!), who.status, extra);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(rpcError(null, -32700, "Parse error"), 400);
  }
  const authHeader = authorization;
  const base = deps?.scope
    ? await deps.scope(who.userId)
    : {
        supabase: (await import("@/integrations/supabase/client.server"))
          .supabaseAdmin as unknown as SupabaseClient<Database>,
        userId: who.userId,
      };
  const scope: Scope = {
    ...base,
    ...(who.scopes ? { scopes: who.scopes } : {}),
    ...(who.actionsEnabled !== undefined ? { actionsEnabled: who.actionsEnabled } : {}),
  };
  // Учёт клиента (Claude / ChatGPT / Claude Code / Grok) для статуса в кабинете - не задерживает ответ.
  if (!deps?.auth) {
    const track = import("./mcp-client-usage.server")
      .then((m) =>
        m.recordMcpClientUsage({
          userId: who.userId,
          authorization: authHeader,
          body,
          userAgent: request.headers.get("user-agent"),
        }),
      )
      .catch(() => undefined);
    const waitUntil = (request as Request & { waitUntil?: (p: Promise<unknown>) => void })
      .waitUntil;
    if (typeof waitUntil === "function") waitUntil.call(request, track);
    void track;
  }
  if (Array.isArray(body)) {
    if (!body.length) return json(rpcError(null, -32600, "Invalid Request"), 400);
    const out = (await Promise.all(body.map((m) => handleRpc(scope, m as JsonRpcMessage)))).filter(
      Boolean,
    );
    return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
  }
  const res = await handleRpc(scope, body as JsonRpcMessage);
  return res ? json(res) : new Response(null, { status: 202, headers: CORS });
}

export function formatCalendarNetworks(
  publications: readonly {
    platform: string;
    status: string;
    accountId?: string | null;
    postUrl?: string | null;
    zernioPostId?: string | null;
  }[],
  ctx: {
    socialAccounts?: readonly { id: string; username?: string | null }[];
    instagram?: { username?: string | null } | null;
    tiktok?: { username?: string | null } | null;
    facebook?: { pageName?: string | null } | null;
    reelMode?: string | null;
  },
) {
  const accountById = new Map((ctx.socialAccounts ?? []).map((acc) => [acc.id, acc]));
  const primaryUsername = (platform: string): string | null => {
    if (platform === "instagram") return ctx.instagram?.username?.replace(/^@/, "") || null;
    if (platform === "tiktok") return ctx.tiktok?.username?.replace(/^@/, "") || null;
    if (platform === "facebook") return ctx.facebook?.pageName || null;
    return null;
  };
  return publications.map((p) => {
    const matched = p.accountId ? accountById.get(p.accountId) : undefined;
    const username = matched?.username
      ? matched.username.replace(/^@/, "")
      : !p.accountId
        ? primaryUsername(p.platform)
        : null;
    return {
      platform: p.platform,
      accountId: p.accountId ?? null,
      username,
      mode: p.platform === "instagram" ? (ctx.reelMode ?? null) : null,
      status: p.status,
      postUrl: p.postUrl ?? null,
      taskId: p.zernioPostId ?? null,
    };
  });
}
