import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ABOUT_MAX,
  SITE_MAX,
  extractSiteText,
  fallbackBrief,
  isInstagramUrl,
  normalizeSiteUrl,
  type InferredBrief,
} from "./brief-infer";
import { aiBrief } from "./brief-ai.server";
import { NICHE_IDS, cleanSubtype } from "./cabinet-content";

const nicheEnum = z.enum(NICHE_IDS);

/** Сколько ждём сайт и сколько читаем с него. */
const SITE_TIMEOUT_MS = 5000;
const SITE_BYTES_MAX = 400_000;

/** Текст страницы по ссылке пользователя: только HTML, с таймаутом и лимитом размера. */
async function readSite(url: string): Promise<string> {
  if (isInstagramUrl(url)) return "";
  try {
    // Редиректы проходим сами: каждый следующий адрес тоже должен быть публичным.
    let current = url;
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(current, {
        redirect: "manual",
        signal: AbortSignal.timeout(SITE_TIMEOUT_MS),
        headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0 (compatible; ReelsBriefBot/1.0)" },
      });
      if (res.status < 300 || res.status >= 400) break;
      const next = normalizeSiteUrl(new URL(res.headers.get("location") ?? "", current).toString());
      if (!next || isInstagramUrl(next)) return "";
      current = next;
      res = null;
    }
    if (!res || !res.ok) return "";
    if (!/text\/html|xhtml/i.test(res.headers.get("content-type") ?? "")) return "";
    const reader = res.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < SITE_BYTES_MAX) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      size += value.length;
    }
    void reader.cancel().catch(() => undefined);
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      bytes.set(c.subarray(0, Math.min(c.length, size - at)), at);
      at += c.length;
    }
    return extractSiteText(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
  } catch {
    return "";
  }
}

/**
 * Направление, продукт, аудитория и обращение из пары слов о себе (+ сайт).
 * Модель выбирает направление строго из списка; при любом сбое — разбор по ключевым
 * словам, чтобы онбординг не застревал.
 */
export const inferBrief = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        about: z.string().trim().min(2).max(ABOUT_MAX),
        site: z.string().max(SITE_MAX).default(""),
        lang: z.enum(["ru", "en"]).default("ru"),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ brief: InferredBrief; site: string | null; source: "ai" | "fallback" }> => {
    const site = normalizeSiteUrl(data.site);
    const siteText = site ? await readSite(site) : "";
    const brief = await aiBrief({
      about: data.about,
      context: siteText ? `Текст сайта ${site}:\n${siteText}` : "",
      lang: data.lang,
    });
    if (brief) return { site, source: "ai", brief };
    return { site, source: "fallback", brief: fallbackBrief(data.about, siteText) };
  });

/**
 * Сохраняет бриф в профиле (миграция 0013), чтобы хуки следующих партий брали
 * его же. До миграции функции нет — тогда просто возвращаем ok: false.
 */
export const saveBrief = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        niche: nicheEnum.nullable().default(null),
        nicheSubtype: z.string().max(200).default(""),
        about: z.string().max(ABOUT_MAX).default(""),
        site: z.string().max(SITE_MAX).default(""),
        product: z.string().max(200).default(""),
        audience: z.string().max(200).default(""),
        tone: z.enum(["ty", "vy"]).default("ty"),
        notes: z.array(z.string().max(300)).max(5).default([]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.niche) {
      const subtype = cleanSubtype(data.niche, data.nicheSubtype);
      const { error } = await context.supabase.rpc("set_profile_niche", {
        p_niche: data.niche,
        ...(subtype ? { p_subtype: subtype } : {}),
      });
      if (error) console.error("save niche failed", error.message);
    }
    const { error } = await context.supabase.rpc("set_profile_brief", {
      p_about: data.about.trim(),
      p_site_url: normalizeSiteUrl(data.site) ?? "",
      p_product: data.product.trim(),
      p_audience: data.audience.trim(),
      p_tone: data.tone,
      p_notes: data.notes.map((n) => n.trim()).filter(Boolean),
    });
    if (error) console.error("save brief failed", error.message);
    return { ok: !error };
  });
