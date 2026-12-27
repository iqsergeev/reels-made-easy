/** Клиент внутреннего сервиса тренд-вотчинга xReels. */

export type TrendTemplateBeat = {
  time: string;
  label: string;
  detail: string;
};

export type TrendTemplate = {
  id: number;
  slug: string;
  title: string;
  title_en: string;
  platform: string;
  category: string;
  category_en: string;
  duration_label: string;
  hook_pattern: string;
  hook_pattern_en: string;
  structure: {
    ru: TrendTemplateBeat[];
    en: TrendTemplateBeat[];
  };
  prompt_template: string;
  prompt_template_en: string;
};

export type TrackedAccount = {
  id: number;
  platform: "instagram" | "tiktok";
  handle: string;
  url: string | null;
  niche: string | null;
  followers_count: number | null;
  status: string;
  created_at: string;
  last_polled_at: string | null;
  items_count: number;
  top_outlier: number | null;
};

export type TrendNiche = {
  id: string;
  label: string;
  label_en: string;
  count?: number;
};

export type TrendFeedItem = {
  niche?: string | null;
  niche_label?: string | null;
  niche_label_en?: string | null;
  id: number;
  account_id: number;
  account_handle: string;
  platform: "instagram" | "tiktok";
  url: string | null;
  caption: string | null;
  media_type: string | null;
  duration_sec: number | null;
  published_at: string | null;
  thumbnail_url: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  outlier_ratio: number | null;
  velocity_per_hour: number | null;
  engagement_rate: number | null;
  language?: string | null;
  duration_bucket?: string | null;
  audience_tier?: string | null;
  trend_status?: string | null;
  qualification_type?: string | null;
  niche_outlier_ratio?: number | null;
  author_outlier_ratio?: number | null;
  followers_count?: number | null;
};

function serviceConfig(): { url: string; token: string } | null {
  const url = (process.env["TRENDS_SERVICE_URL"] ?? "").trim().replace(/\/+$/, "");
  const token = (process.env["TRENDS_SERVICE_TOKEN"] ?? "").trim();
  if (!url || !token) return null;
  return { url, token };
}

export async function trendsServiceRequest<T>(
  path: string,
  init: { method?: "GET" | "POST" | "DELETE"; body?: unknown } = {},
): Promise<{ ok: true; status: number; data: T } | { ok: false; status: number; error: string }> {
  const cfg = serviceConfig();
  if (!cfg) {
    return { ok: false, status: 503, error: "trends_service_unconfigured" };
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${cfg.token}`,
    Accept: "application/json",
  };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  try {
    const resp = await fetch(`${cfg.url}${path}`, {
      method: init.method ?? "GET",
      headers,
      ...(body !== undefined ? { body } : {}),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await resp.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!resp.ok) {
      const errCode =
        typeof (parsed as { error?: unknown } | null)?.error === "string"
          ? String((parsed as { error: string }).error)
          : `upstream_${resp.status}`;
      return { ok: false, status: resp.status, error: errCode };
    }
    return { ok: true, status: resp.status, data: parsed as T };
  } catch {
    return { ok: false, status: 502, error: "trends_service_unavailable" };
  }
}
