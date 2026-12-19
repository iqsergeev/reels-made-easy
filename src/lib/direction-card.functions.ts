/**
 * Страница «Ниша» (и окно с теми же полями в «Цеху»): чтение и сохранение карточки человека.
 * Ниша - свободный профиль (имя, сайт, соцсети, что продаёшь, аудитория, о себе, заметки);
 * готового списка направлений больше нет, колонка profiles.niche хранит только общую метку
 * для старых данных и гейтов («заполнено»).
 * Читаем свою строку profiles (RLS: только своя). Пишем функциями базы от имени человека
 * (set_profile_niche, set_profile_brief, set_profile_identity - меняют только строку auth.uid());
 * разбор распаковки пишет сервер (service_role) только в строку текущего пользователя и только
 * если разбор уже есть - отметку «пройдено» не трогаем.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NICHE_IDS } from "./cabinet-content";
import { normalizeSiteUrl } from "./brief-infer";
import { isMissingColumn, isMissingRpc } from "./reel-batches.functions";
import { parseUnpackProfile } from "./unpack";
import { hasNicheContent } from "./niche-profile";
import {
  ABOUT_CARD_MAX,
  AUDIENCE_MAX,
  NAME_MAX,
  NOTES_MAX,
  NOTE_ITEM_MAX,
  PRODUCT_MAX,
  SITE_CARD_MAX,
  SOCIAL_ITEM_MAX,
  SOCIAL_MAX,
  cardFromProfileRow,
  cleanLine,
  cleanText,
  subtypeForSave,
  unpackEditError,
  type DirectionCard,
} from "./direction-card";

export type DirectionCardResult = { ok: true; card: DirectionCard } | { ok: false; error: string };

const BASE_COLUMNS =
  "niche, niche_subtype, about, site_url, brief_product, brief_audience, brief_tone, brief_notes, unpack_profile";
const IDENTITY_COLUMNS = "first_name, last_name, social_links";

type Db = {
  from: (t: string) => {
    select: (c: string) => {
      eq: (k: string, v: string) => {
        maybeSingle: () => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
      };
    };
  };
};

async function loadCard(db: Db, userId: string): Promise<DirectionCard | null> {
  const full = await db.from("profiles").select(`${BASE_COLUMNS}, ${IDENTITY_COLUMNS}`).eq("user_id", userId).maybeSingle();
  if (!full.error) {
    const row = (full.data ?? null) as Record<string, unknown> | null;
    return cardFromProfileRow(row, parseUnpackProfile(row?.["unpack_profile"]), true);
  }
  if (!isMissingColumn(full.error)) {
    console.error("direction card load failed", full.error.message);
    return null;
  }
  // До 0056: без имени и соцсетей.
  const base = await db.from("profiles").select(BASE_COLUMNS).eq("user_id", userId).maybeSingle();
  if (base.error) {
    console.error("direction card load failed", base.error.message);
    return null;
  }
  const row = (base.data ?? null) as Record<string, unknown> | null;
  return cardFromProfileRow(row, parseUnpackProfile(row?.["unpack_profile"]), false);
}

const LOAD_ERROR = "Не получилось загрузить нишу. Попробуй ещё раз.";
const SAVE_ERROR = "Не получилось сохранить. Попробуй ещё раз.";

export const getDirectionCard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DirectionCardResult> => {
    try {
      const card = await loadCard(context.supabase as unknown as Db, context.userId);
      return card ? { ok: true, card } : { ok: false, error: LOAD_ERROR };
    } catch (e) {
      console.error("direction card load failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: LOAD_ERROR };
    }
  });

const str = (max: number) => z.string().max(max * 2).default("");
const strList = (n: number, max: number) => z.array(z.string().max(max * 2)).max(n * 2).default([]);

const unpackSchema = z
  .object({
    summary: str(600),
    direction: str(160),
    positioning: str(600),
    idealClient: str(600),
    pains: strList(8, 200),
    desires: strList(8, 200),
    objections: strList(8, 200),
    triggers: strList(8, 200),
    language: strList(12, 200),
    competitors: z.array(z.object({ name: str(120), gap: str(200) })).max(12).default([]),
    differentiators: strList(6, 200),
    voice: z.object({ tone: str(200), words: strList(10, 60), avoid: strList(10, 80) }),
    hookAngles: strList(20, 140),
    assumptions: strList(5, 200),
  })
  .nullable()
  .default(null);

const saveSchema = z.object({
  firstName: str(NAME_MAX),
  lastName: str(NAME_MAX),
  site: str(SITE_CARD_MAX),
  socials: strList(SOCIAL_MAX, SOCIAL_ITEM_MAX),
  niche: z.enum(NICHE_IDS).nullable().default(null),
  nicheSubtype: z.string().max(200).default(""),
  product: str(PRODUCT_MAX),
  audience: str(AUDIENCE_MAX),
  about: str(ABOUT_CARD_MAX),
  tone: z.enum(["ty", "vy"]).default("ty"),
  notes: strList(NOTES_MAX, NOTE_ITEM_MAX),
  unpack: unpackSchema,
});

export const saveDirectionCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => saveSchema.parse(d))
  .handler(async ({ data, context }): Promise<DirectionCardResult> => {
    const site = cleanLine(data.site, SITE_CARD_MAX);
    const siteUrl = site ? normalizeSiteUrl(site) : "";
    if (siteUrl === null) return { ok: false, error: "Проверь ссылку на сайт - например, mysite.ru" };

    // Разбор распаковки проверяем до любой записи: не сохраняем половину.
    let unpackNext = null as ReturnType<typeof parseUnpackProfile>;
    if (data.unpack) {
      const { loadUnpackRow } = await import("./unpack.server");
      const row = await loadUnpackRow(context.userId);
      if (row.profile) {
        const draft = { ...data.unpack, generatedAt: row.profile.generatedAt };
        const err = unpackEditError({
          ...row.profile,
          summary: cleanLine(draft.summary, 600),
          positioning: cleanLine(draft.positioning, 600),
          pains: draft.pains.map((p) => cleanLine(p, 200)).filter(Boolean),
        });
        if (err) return { ok: false, error: err };
        unpackNext = parseUnpackProfile(draft);
        if (!unpackNext) return { ok: false, error: "Проверь поля базы знаний о тебе" };
      }
    }

    const sb = context.supabase;
    try {
      // Готового списка нет: старое направление сохраняем как есть, новому человеку ставим общую метку,
      // чтобы кабинет считал нишу заполненной. Пустую нишу (ни «что продаёшь», ни «о себе», ни аудитории) не сохраняем.
      if (!data.niche) {
        const existing = await loadCard(sb as unknown as Db, context.userId);
        if (!existing?.niche) {
          if (!hasNicheContent({ product: data.product, about: data.about, audience: data.audience }))
            return { ok: false, error: "Заполни хотя бы «Что продаёшь» или «Пара слов о себе»" };
          data.niche = "blog";
          data.nicheSubtype = "";
        }
      }
      if (data.niche) {
        const subtype = subtypeForSave(data.niche, data.nicheSubtype);
        const { error } = await sb.rpc("set_profile_niche", {
          p_niche: data.niche,
          ...(subtype ? { p_subtype: subtype } : {}),
        });
        if (error) {
          console.error("direction card niche failed", error.message);
          return { ok: false, error: SAVE_ERROR };
        }
      }
      const { error: briefError } = await sb.rpc("set_profile_brief", {
        p_about: cleanText(data.about, ABOUT_CARD_MAX),
        p_site_url: siteUrl ?? "",
        p_product: cleanLine(data.product, PRODUCT_MAX),
        p_audience: cleanLine(data.audience, AUDIENCE_MAX),
        p_tone: data.tone,
        p_notes: data.notes.map((n) => cleanLine(n, NOTE_ITEM_MAX)).filter(Boolean).slice(0, NOTES_MAX),
      });
      if (briefError) {
        console.error("direction card brief failed", briefError.message);
        return { ok: false, error: SAVE_ERROR };
      }
      const rpc = sb.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ error: { code?: string; message?: string } | null }>;
      const { error: idError } = await rpc.call(sb, "set_profile_identity", {
        p_first_name: cleanLine(data.firstName, NAME_MAX),
        p_last_name: cleanLine(data.lastName, NAME_MAX),
        p_social_links: data.socials.map((s) => cleanLine(s, SOCIAL_ITEM_MAX)).filter(Boolean).slice(0, SOCIAL_MAX),
      });
      if (idError && !isMissingRpc(idError)) {
        console.error("direction card identity failed", idError.message);
        return { ok: false, error: SAVE_ERROR };
      }
      if (unpackNext) {
        const { saveUnpackRow } = await import("./unpack.server");
        if (!(await saveUnpackRow(context.userId, { profile: unpackNext }))) return { ok: false, error: SAVE_ERROR };
      }
      const card = await loadCard(sb as unknown as Db, context.userId);
      return card ? { ok: true, card } : { ok: false, error: SAVE_ERROR };
    } catch (e) {
      console.error("direction card save failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: SAVE_ERROR };
    }
  });
