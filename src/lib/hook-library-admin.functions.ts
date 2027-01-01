/**
 * Серверные функции админ-панели «Хуки OKI» (/admin?tab=hooks):
 * - просмотр статистики по нишам и статуса флага включения;
 * - выборочный просмотр механизмов с источниками, метриками и статусом проверки;
 * - одобрение, отклонение и архивация записей с записью в hook_moderation_events;
 * - просмотр фоновых заданий hook_research_jobs.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadUserFeatures } from "./user-features";
import { clearHookLibrarySettingsCache } from "./oki-hook-library.server";

async function isAdmin(context: { supabase: unknown; userId: string }): Promise<boolean> {
  return (await loadUserFeatures(context.supabase, context.userId)).admin;
}

async function adminDb(): Promise<SupabaseClient> {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as SupabaseClient;
}

export type HookNicheStat = {
  id: string;
  slug: string;
  name_ru: string;
  status: string;
  approved: number;
  rejected: number;
  pending: number;
};

export type HookMechanismAdminItem = {
  id: string;
  niche_slug: string;
  niche_name: string;
  name: string;
  target_audience: string;
  trigger: string;
  short_template: string;
  long_template: string;
  status: string;
  evidence_level: string;
  quality_score: number;
  validation_reasons: string[];
  source_url: string | null;
  source_platform: string | null;
  views: number | null;
  created_at: string;
};

export type HookJobAdminItem = {
  id: string;
  niche_name: string;
  language: string;
  mode: string;
  status: string;
  target_count: number;
  approved_count: number;
  spent_collection_credits: number;
  spent_llm_usd: number;
  created_at: string;
};

const listSchema = z.object({
  nicheSlug: z.string().max(64).optional(),
  status: z.enum(["all", "approved", "pending_review", "rejected", "stale", "archived"]).default("approved"),
  limit: z.number().int().min(1).max(100).default(40),
});

export const getHookLibraryOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => listSchema.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    if (!(await isAdmin(context))) return { ok: false as const, forbidden: true };
    const db = await adminDb();

    const [settingsRes, nichesRes, mechsCountRes, jobsRes] = await Promise.all([
      db.from("hook_library_settings").select("enabled, updated_at").eq("id", 1).maybeSingle(),
      db.from("hook_niches").select("id, slug, name_ru, status").order("status").order("slug"),
      db.from("hook_mechanisms").select("niche_id, status").limit(3000),
      db
        .from("hook_research_jobs")
        .select("id, language, mode, status, target_count, approved_count, spent_collection_credits, spent_llm_usd, created_at, hook_niches!inner(name_ru)")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const niches = (nichesRes.data ?? []) as Array<{ id: string; slug: string; name_ru: string; status: string }>;
    const countMap = new Map<string, { approved: number; rejected: number; pending: number }>();
    for (const m of (mechsCountRes.data ?? []) as Array<{ niche_id: string; status: string }>) {
      const c = countMap.get(m.niche_id) ?? { approved: 0, rejected: 0, pending: 0 };
      if (m.status === "approved") c.approved++;
      else if (m.status === "rejected") c.rejected++;
      else if (m.status === "pending_review" || m.status === "draft") c.pending++;
      countMap.set(m.niche_id, c);
    }

    const nicheStats: HookNicheStat[] = niches.map((n) => {
      const c = countMap.get(n.id) ?? { approved: 0, rejected: 0, pending: 0 };
      return { id: n.id, slug: n.slug, name_ru: n.name_ru, status: n.status, ...c };
    });

    let q = db
      .from("hook_mechanisms")
      .select(
        "id, name, target_audience, trigger, short_template, long_template, status, evidence_level, quality_score, validation, created_at, hook_niches!inner(slug, name_ru), hook_mechanism_sources(hook_sources(canonical_url, platform, hook_source_metrics(views)))",
      )
      .order("quality_score", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(data.limit);

    if (data.status !== "all") q = q.eq("status", data.status);
    if (data.nicheSlug && data.nicheSlug !== "all") {
      const found = niches.find((n) => n.slug === data.nicheSlug);
      if (found) q = q.eq("niche_id", found.id);
    }

    const { data: mechRows } = await q;
    const items: HookMechanismAdminItem[] = ((mechRows ?? []) as Array<Record<string, unknown>>).map((r) => {
      const nicheObj = (Array.isArray(r["hook_niches"]) ? r["hook_niches"][0] : r["hook_niches"]) as
        | { slug?: string; name_ru?: string }
        | undefined;
      const ms = (Array.isArray(r["hook_mechanism_sources"]) ? r["hook_mechanism_sources"][0] : null) as
        | { hook_sources?: { canonical_url?: string | null; platform?: string | null; hook_source_metrics?: Array<{ views?: number | null }> } }
        | null;
      const src = ms?.hook_sources;
      const val = (r["validation"] ?? {}) as { reasons?: string[] };
      return {
        id: String(r["id"]),
        niche_slug: nicheObj?.slug ?? "",
        niche_name: nicheObj?.name_ru ?? "",
        name: String(r["name"] ?? ""),
        target_audience: String(r["target_audience"] ?? ""),
        trigger: String(r["trigger"] ?? ""),
        short_template: String(r["short_template"] ?? ""),
        long_template: String(r["long_template"] ?? ""),
        status: String(r["status"] ?? ""),
        evidence_level: String(r["evidence_level"] ?? ""),
        quality_score: Number(r["quality_score"] ?? 0),
        validation_reasons: Array.isArray(val.reasons) ? val.reasons : [],
        source_url: src?.canonical_url ?? null,
        source_platform: src?.platform ?? null,
        views: src?.hook_source_metrics?.[0]?.views ?? null,
        created_at: String(r["created_at"] ?? ""),
      };
    });

    const jobs: HookJobAdminItem[] = ((jobsRes.data ?? []) as Array<Record<string, unknown>>).map((j) => {
      const n = (Array.isArray(j["hook_niches"]) ? j["hook_niches"][0] : j["hook_niches"]) as
        | { name_ru?: string }
        | undefined;
      return {
        id: String(j["id"]),
        niche_name: n?.name_ru ?? "",
        language: String(j["language"] ?? "ru"),
        mode: String(j["mode"] ?? "initial"),
        status: String(j["status"] ?? ""),
        target_count: Number(j["target_count"] ?? 100),
        approved_count: Number(j["approved_count"] ?? 0),
        spent_collection_credits: Number(j["spent_collection_credits"] ?? 0),
        spent_llm_usd: Number(j["spent_llm_usd"] ?? 0),
        created_at: String(j["created_at"] ?? ""),
      };
    });

    return {
      ok: true as const,
      enabled: Boolean((settingsRes.data as { enabled?: boolean } | null)?.enabled),
      nicheStats,
      items,
      jobs,
    };
  });

const toggleSchema = z.object({ enabled: z.boolean() });

export const setHookLibraryEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => toggleSchema.parse(d))
  .handler(async ({ context, data }) => {
    if (!(await isAdmin(context))) return { ok: false as const, forbidden: true };
    const db = await adminDb();
    await db
      .from("hook_library_settings")
      .update({ enabled: data.enabled, updated_at: new Date().toISOString() })
      .eq("id", 1);
    clearHookLibrarySettingsCache();
    return { ok: true as const, enabled: data.enabled };
  });

const moderateSchema = z.object({
  mechanismId: z.string().uuid(),
  status: z.enum(["approved", "rejected", "archived"]),
  reason: z.string().max(200).optional(),
});

export const moderateHookMechanism = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => moderateSchema.parse(d))
  .handler(async ({ context, data }) => {
    if (!(await isAdmin(context))) return { ok: false as const, forbidden: true };
    const db = await adminDb();
    const { data: cur } = await db
      .from("hook_mechanisms")
      .select("status, version")
      .eq("id", data.mechanismId)
      .maybeSingle();
    const prev = cur as { status?: string; version?: number } | null;
    if (!prev) return { ok: false as const, error: "not_found" };

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { status: data.status, updated_at: now };
    if (data.status === "approved") {
      patch["approved_by"] = context.userId;
      patch["approved_at"] = now;
      patch["indexed_at"] = now;
    } else {
      patch["indexed_at"] = null;
    }
    await db.from("hook_mechanisms").update(patch).eq("id", data.mechanismId);
    await db.from("hook_moderation_events").insert({
      mechanism_id: data.mechanismId,
      version: prev.version ?? 1,
      action: "admin_" + data.status,
      from_status: prev.status ?? null,
      to_status: data.status,
      actor_id: context.userId,
      reason: data.reason?.trim() || "выборочная проверка",
    });
    return { ok: true as const };
  });
