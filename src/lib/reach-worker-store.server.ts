import type { CompleteReachAnalysisInput, ReachLayerRow, ReachTemplateRow, ReachWorkerStore } from "@/lib/reach-worker.server";

const BUCKET = "reach-templates";

/** PostgREST / Postgres: колонки ещё нет (миграция 0019 не применена). */
export function isMissingColumnError(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /column .* does not exist|could not find the .* column/i.test(error.message ?? "");
}

/**
 * Поля куска для update. «Середина» требует head_path; без миграции 0019 их писать
 * некуда — тогда шаблон сохраняется в старом виде (подложка в начало).
 */
export function insertSegmentUpdate(input: CompleteReachAnalysisInput) {
  if (input.insert_position == null) return {};
  return {
    insert_position: input.insert_position,
    insert_start_sec: input.insert_position === "middle" ? input.insert_start_sec ?? null : 0,
    insert_end_sec: input.insert_end_sec ?? input.cut_point_sec ?? null,
    head_path: input.insert_position === "middle" ? input.head_path ?? null : null,
  };
}

function asTemplate(row: Record<string, unknown> | null): ReachTemplateRow | null {
  if (!row) return null;
  return row as unknown as ReachTemplateRow;
}

export async function createReachWorkerStore(): Promise<ReachWorkerStore> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const browserBase = import.meta.env["VITE_SUPABASE_URL"];
  function browserUrl(value: string): string {
    const url = new URL(value);
    const base = new URL(browserBase);
    url.protocol = base.protocol;
    url.host = base.host;
    return url.toString();
  }
  return {
    async claimAnalysis() {
      const { data, error } = await db.rpc("claim_reach_analysis");
      if (error) throw new Error("Reach analysis claim failed");
      const row = Array.isArray(data) ? data[0] : data;
      return asTemplate((row ?? null) as Record<string, unknown> | null);
    },
    async failAnalysis(id, errorText) {
      const { data, error } = await db
        .from("reach_templates")
        .update({ status: "failed", error: errorText.slice(0, 2000) })
        .eq("id", id)
        .eq("status", "analyzing")
        .select("id");
      if (error) throw new Error("Reach analysis fail failed");
      return (data?.length ?? 0) === 1;
    },
    async template(id) {
      const { data, error } = await db.from("reach_templates").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error("Reach template read failed");
      return asTemplate(data as Record<string, unknown> | null);
    },
    async layers(id) {
      const { data, error } = await db
        .from("reach_template_text_layers")
        .select("content,x,y,width,height,align,font_size,font_weight,font_color,stroke_color,stroke_width,box_color,box_alpha,start_sec,end_sec,z_index,region")
        .eq("template_id", id)
        .order("z_index")
        .order("created_at");
      if (error) throw new Error("Reach layers read failed");
      return (data ?? []) as ReachLayerRow[];
    },
    async download(path, seconds) {
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, seconds);
      if (error || !data) throw new Error("Reach source URL failed");
      return browserUrl(data.signedUrl);
    },
    async upload(path) {
      const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: true });
      if (error || !data) throw new Error("Reach upload URL failed");
      return browserUrl(data.signedUrl);
    },
    async completeAnalysis(input: CompleteReachAnalysisInput) {
      const analyzedAt = input.status === "failed" ? null : new Date().toISOString();
      const base = {
        status: input.status,
        cut_point_sec: input.cut_point_sec ?? null,
        cut_frame: input.cut_frame ?? null,
        duration_sec: input.duration_sec ?? null,
        fps: input.fps ?? null,
        width: input.width ?? null,
        height: input.height ?? null,
        hook_type: input.hook_type ?? null,
        hook_duration_sec: input.hook_duration_sec ?? null,
        source_path: input.source_path ?? null,
        tail_path: input.tail_path ?? null,
        audio_path: input.audio_path ?? null,
        preview_path: input.preview_path ?? null,
        error: input.error ?? null,
        analyzed_at: analyzedAt,
      };
      const segment = insertSegmentUpdate(input);
      const update = (values: Record<string, unknown>) => db
        .from("reach_templates")
        .update(values as never)
        .eq("id", input.template_id)
        .eq("status", "analyzing")
        .select("id");
      let { data, error } = await update({ ...base, ...segment });
      if (error && Object.keys(segment).length && isMissingColumnError(error)) {
        // До 0019: сохраняем без куска. «Середина» тогда не собрать — хвост уже после куска,
        // поэтому подложка ляжет на всё начало до insert_end_sec (cut_point_sec).
        console.warn("reach_templates insert_* columns are missing; migration 0019 is not applied");
        ({ data, error } = await update(base));
      }
      if (error) throw new Error("Reach analysis complete failed");
      if ((data?.length ?? 0) !== 1) return false;
      const { error: clearError } = await db.from("reach_template_text_layers").delete().eq("template_id", input.template_id);
      if (clearError) throw new Error("Reach layers clear failed");
      const layers = input.text_layers ?? [];
      if (layers.length) {
        const rows = layers.map((layer, index) => ({
          template_id: input.template_id,
          content: layer.content,
          x: layer.x,
          y: layer.y,
          width: layer.width ?? null,
          height: layer.height ?? null,
          align: layer.align ?? "center",
          font_size: layer.font_size ?? null,
          font_weight: layer.font_weight ?? null,
          font_color: layer.font_color ?? null,
          stroke_color: layer.stroke_color ?? null,
          stroke_width: layer.stroke_width ?? null,
          box_color: layer.box_color ?? null,
          box_alpha: layer.box_alpha ?? null,
          start_sec: layer.start_sec ?? 0,
          end_sec: layer.end_sec ?? null,
          z_index: layer.z_index ?? index,
          region: layer.region ?? "hook",
        }));
        const { error: insertError } = await db.from("reach_template_text_layers").insert(rows);
        if (insertError) throw new Error("Reach layers insert failed");
      }
      return true;
    },
  };
}
