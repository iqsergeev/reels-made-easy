/**
 * «Видео с аватаром» (1.443), сервер: доступ, лимит, запуск у HeyGen по ключу пользователя и статус.
 * У себя храним только ссылку на генерацию: строка generated_content с task_id "heygen:<video_id>".
 * Готовый файл и статус каждый раз берём у сервиса (ссылка на видео у него временная).
 */
import { heygenVideoId, isHeygenTask } from "./avatar-video";
import { getHeygenVideo } from "./heygen.server";
import { loadModuleKey } from "./module-keys.server";

export type AvatarGate = "subscription" | null;

export type AvatarGateDeps = { isPaid: (u: string) => Promise<boolean>; isAdmin: (u: string) => Promise<boolean>; onlyBackings?: (u: string) => Promise<boolean> };

const realDeps: AvatarGateDeps = {
  isPaid: async (u) => (await import("./unpack.server")).loadUnpackPaid(u),
  onlyBackings: async (u) => (await (await import("./yaping-entitlement.server")).resolveVerifiedProductionOffer(u)) === "backings",
  isAdmin: async (u) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { loadUserFeatures } = await import("./user-features");
      return (await loadUserFeatures(supabaseAdmin, u)).admin;
    } catch {
      return false;
    }
  },
};

/** Генерация только для подписки и админов - проверка на сервере. */
export async function checkAvatarAccess(userId: string, deps: AvatarGateDeps = realDeps): Promise<AvatarGate> {
  if (await deps.isAdmin(userId)) return null;
  if (await deps.onlyBackings?.(userId)) return "subscription";
  return (await deps.isPaid(userId)) ? null : "subscription";
}

type HeygenRow = { id: string; status: string; task_id?: string | null; created_at: string };

const MAX_WAIT_MS = 6 * 3600_000;

/**
 * Статус и свежие ссылки по строкам HeyGen (не больше limit последних). Возвращает id -> url готового видео.
 * Меняет статус строки в базе, когда сервис ответил «готово» или «ошибка».
 */
export async function resolveHeygenRows(userId: string, rows: HeygenRow[], limit = 12): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const mine = rows.filter((r) => isHeygenTask(r.task_id) && r.status !== "failed").slice(0, limit);
  if (!mine.length) return out;
  const key = await loadModuleKey(userId, "heygen");
  if (!key) return out;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await Promise.all(
    mine.map(async (r) => {
      const vid = heygenVideoId(r.task_id);
      if (!vid) return;
      const st = await getHeygenVideo(key, vid);
      if (st.state === "ready") {
        out.set(r.id, st.url);
        if (r.status !== "ready") {
          r.status = "ready";
          const { data: readyRows } = await supabaseAdmin.from("generated_content").update({ status: "ready", finished_at: new Date().toISOString() } as never).eq("id", r.id).eq("user_id", userId).neq("status", "ready").select("id");
          if (readyRows && readyRows.length > 0) {
            const { notifyVideoReadyInBackground } = await import("./video-ready-notify.server");
            notifyVideoReadyInBackground(userId, "gen:" + r.id);
          }
        }
      } else if (st.state === "failed" || (st.state === "pending" && Date.now() - Date.parse(r.created_at) > MAX_WAIT_MS)) {
        r.status = "failed";
        const error = st.state === "failed" ? st.message : "timeout";
        console.error("avatar video failed", r.id, error);
        await supabaseAdmin.from("generated_content").update({ status: "failed", error: error.slice(0, 300) } as never).eq("id", r.id).eq("user_id", userId);
      }
    }),
  );
  return out;
}
