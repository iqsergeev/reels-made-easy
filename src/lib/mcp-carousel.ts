/**
 * MCP schedule_carousel: постановка готовой карусели в медиаплан на подключённый Instagram-аккаунт.
 * Разбор даты и времени - чистые функции; сама постановка идёт через publishCarouselItem (mode "schedule"),
 * тот же путь, что кнопка планирования карусели в кабинете.
 */
import { z } from "zod";

export const MCP_CAROUSEL_TZ = "Europe/Moscow";

export type McpScheduleCarouselArgs = {
  carouselId: string;
  account: string;
  date?: string;
  time?: string;
  scheduledFor?: string;
  caption?: string;
};

export const mcpScheduleCarouselArgs = z
  .object({
    carouselId: z.string().uuid(),
    account: z.string().trim().min(1).max(120),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Дата в формате ГГГГ-ММ-ДД")
      .optional(),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Время в формате ЧЧ:ММ")
      .optional(),
    scheduledFor: z.string().max(40).optional(),
    caption: z.string().max(2200).optional(),
  })
  .strict();

/** Смещение зоны tz от UTC в минутах на момент utcMs. */
function tzOffsetMinutes(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return Math.round((asUtc - utcMs) / 60_000);
}

/** Локальные дата и время в зоне tz -> ISO UTC. */
export function zonedToIso(date: string, time: string, tz = MCP_CAROUSEL_TZ): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m || !t) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const guess = Date.UTC(y, mo - 1, d, Number(t[1]), Number(t[2]));
  const check = new Date(guess);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d)
    return null;
  let utc = guess - tzOffsetMinutes(guess, tz) * 60_000;
  utc = guess - tzOffsetMinutes(utc, tz) * 60_000;
  return new Date(utc).toISOString();
}

export function moscowLabel(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    timeZone: MCP_CAROUSEL_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Итоговый момент публикации в ISO UTC или понятная ошибка. */
export function resolveScheduleMoment(
  args: Pick<McpScheduleCarouselArgs, "date" | "time" | "scheduledFor">,
  nowMs = Date.now(),
): { ok: true; iso: string } | { ok: false; error: string } {
  let iso: string | null = null;
  if (args.scheduledFor) {
    const raw = args.scheduledFor.trim();
    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(raw) ||
      Number.isNaN(Date.parse(raw))
    ) {
      return {
        ok: false,
        error:
          "scheduledFor: нужен ISO datetime с часовым поясом, например 2026-12-30T18:00:00+03:00.",
      };
    }
    iso = new Date(raw).toISOString();
  } else if (args.date && args.time) {
    iso = zonedToIso(args.date, args.time);
    if (!iso)
      return {
        ok: false,
        error: "Такой даты не существует. Проверь date (ГГГГ-ММ-ДД) и time (ЧЧ:ММ).",
      };
  } else {
    return {
      ok: false,
      error:
        "Укажи scheduledFor (ISO с часовым поясом) или пару date (ГГГГ-ММ-ДД) и time (ЧЧ:ММ, по Москве).",
    };
  }
  if (Date.parse(iso) <= nowMs + 60_000) {
    return { ok: false, error: "Время публикации должно быть в будущем, хотя бы через минуту." };
  }
  return { ok: true, iso };
}

export type McpAccountOption = { id: string; platform: string; username: string; covered: boolean };

const normHandle = (s: string) => s.trim().replace(/^@/, "").toLowerCase();

/** Ищем Instagram-аккаунт пользователя по id или username. */
export function pickInstagramAccount(
  accounts: McpAccountOption[],
  account: string,
): { ok: true; account: McpAccountOption } | { ok: false; error: string } {
  const ig = accounts.filter((a) => a.platform === "instagram");
  const list = ig.length
    ? ig.map((a) => "@" + a.username + " (" + a.id + ")").join(", ")
    : "нет подключённых";
  const byId = ig.find((a) => a.id === account.trim());
  const byName = ig.filter((a) => normHandle(a.username) === normHandle(account));
  const found = byId ?? (byName.length === 1 ? byName[0] : undefined);
  if (!found) {
    if (byName.length > 1)
      return {
        ok: false,
        error:
          "Несколько аккаунтов с таким именем - передай id аккаунта. Instagram-аккаунты: " +
          list +
          ".",
      };
    return {
      ok: false,
      error:
        "Не нашёл подключённый Instagram-аккаунт «" +
        account.trim() +
        "». Instagram-аккаунты: " +
        list +
        ".",
    };
  }
  if (!found.covered) {
    return {
      ok: false,
      error:
        "Аккаунт @" +
        found.username +
        " сейчас не активен для публикаций. Проверь подключение аккаунта в разделе «Модули».",
    };
  }
  return { ok: true, account: found };
}

export type McpScheduleDeps = {
  loadCarousel: (userId: string, id: string) => Promise<{ kind: string; status: string } | null>;
  loadAccounts: (userId: string) => Promise<McpAccountOption[]>;
  schedule: (p: {
    userId: string;
    contentId: string;
    scheduledFor: string;
    accountIds: string[];
    caption?: string;
  }) => Promise<
    | { ok: true; status: string; scheduledFor: string | null }
    | { ok: false; error: string; message?: string }
  >;
  nowMs?: () => number;
};

export type McpScheduleOutcome =
  { ok: true; payload: Record<string, unknown> } | { ok: false; text: string };

const SCHEDULE_ERRORS: Record<string, string> = {
  not_found: "Карусель не найдена.",
  not_carousel: "Этот материал - не карусель.",
  no_slides: "В карусели нет слайдов.",
  no_key: "Публикация сейчас недоступна: аккаунты соцсетей не подключены.",
  no_accounts: "Нет подключённых аккаунтов для публикации.",
  addon_required: "Этот аккаунт сейчас не активен для публикаций.",
  invalid_schedule: "Время публикации должно быть в будущем.",
  cancel_failed: "Не получилось перенести прежнюю публикацию этой карусели. Попробуй ещё раз.",
  publish_failed:
    "Не получилось поставить карусель в медиаплан. Проверь подключение аккаунта и попробуй ещё раз.",
};

export async function scheduleCarouselForMcp(
  userId: string,
  args: McpScheduleCarouselArgs,
  deps: McpScheduleDeps,
): Promise<McpScheduleOutcome> {
  const moment = resolveScheduleMoment(args, deps.nowMs ? deps.nowMs() : Date.now());
  if (!moment.ok) return { ok: false, text: moment.error };

  const row = await deps.loadCarousel(userId, args.carouselId);
  if (!row)
    return { ok: false, text: "Карусель не найдена среди твоих материалов в «Моём контенте»." };
  if (row.kind !== "carousel")
    return { ok: false, text: "Этот материал - не карусель. Передай ID готовой карусели." };
  if (row.status === "failed")
    return { ok: false, text: "Эта карусель не собралась, поставить её в медиаплан нельзя." };

  const picked = pickInstagramAccount(await deps.loadAccounts(userId), args.account);
  if (!picked.ok) return { ok: false, text: picked.error };

  const res = await deps.schedule({
    userId,
    contentId: args.carouselId,
    scheduledFor: moment.iso,
    accountIds: [picked.account.id],
    ...(args.caption !== undefined ? { caption: args.caption } : {}),
  });
  if (!res.ok)
    return {
      ok: false,
      text: SCHEDULE_ERRORS[res.error] ?? "Не получилось поставить карусель в медиаплан.",
    };
  const at = res.scheduledFor ?? moment.iso;
  return {
    ok: true,
    payload: {
      carouselId: args.carouselId,
      account: { id: picked.account.id, username: picked.account.username, platform: "instagram" },
      scheduledFor: at,
      scheduledMoscow: moscowLabel(at) + " МСК",
      status: res.status,
      ...(args.caption !== undefined ? { caption: args.caption } : {}),
    },
  };
}

export async function realScheduleDeps(): Promise<McpScheduleDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as never;
  return {
    loadCarousel: async (userId, id) => {
      const { data } = await supabaseAdmin
        .from("generated_content")
        .select("kind, status")
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      return (data as { kind: string; status: string } | null) ?? null;
    },
    loadAccounts: async (userId) =>
      (await (await import("./carousel-publish.server")).loadCarouselPublishAccounts(admin, userId))
        .accounts,
    schedule: async (p) => {
      const { publishCarouselItem } = await import("./carousel-publish.server");
      const res = await publishCarouselItem({
        admin,
        userId: p.userId,
        contentId: p.contentId,
        mode: "schedule",
        scheduledFor: p.scheduledFor,
        accountIds: p.accountIds,
        ...(p.caption !== undefined ? { caption: p.caption } : {}),
        autopublish: true,
      });
      return res.ok
        ? { ok: true, status: res.status, scheduledFor: res.scheduledFor }
        : { ok: false, error: res.error };
    },
  };
}
