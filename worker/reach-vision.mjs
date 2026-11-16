/**
 * Разбор хука охватного ролика: тип (человек / другое) и текстовые слои.
 * Подключаемый модуль: если ключа vision нет, берём ручной JSON
 * (reach_templates.manual_layers) либо оставляем слои пустыми и статус needs_review.
 * Секреты в репозиторий не кладём и в логи не пишем.
 */

export function normalizeLayer(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const content = String(raw.content ?? raw.text ?? "").trim();
  if (!content) return null;
  const num = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    content,
    x: num(raw.x, 0.5),
    y: num(raw.y, 0.12),
    width: raw.width == null ? null : num(raw.width, null),
    height: raw.height == null ? null : num(raw.height, null),
    align: ["left", "center", "right"].includes(raw.align) ? raw.align : "center",
    font_size: raw.font_size == null ? 64 : Math.round(num(raw.font_size, 64)),
    font_weight: raw.font_weight === "regular" ? "regular" : "bold",
    font_color: raw.font_color ?? "white",
    stroke_color: raw.stroke_color ?? "black",
    stroke_width: raw.stroke_width == null ? 4 : num(raw.stroke_width, 4),
    box_color: raw.box_color ?? null,
    box_alpha: raw.box_alpha == null ? null : num(raw.box_alpha, null),
    start_sec: num(raw.start_sec, 0),
    end_sec: raw.end_sec == null ? null : num(raw.end_sec, null),
    z_index: raw.z_index == null ? index : Math.round(num(raw.z_index, index)),
    region: raw.region === "tail" ? "tail" : "hook",
  };
}

export function normalizeLayers(list) {
  if (!Array.isArray(list)) return [];
  return list.map((item, index) => normalizeLayer(item, index)).filter(Boolean);
}

function hookTypeFrom(value) {
  if (value === "person" || value === "other" || value === "unknown") return value;
  return null;
}

/**
 * env: REACH_VISION_URL (необязательно) и REACH_VISION_API_KEY — только из окружения.
 * fetchImpl — для тестов. Ни ключ, ни URL не логируются.
 */
export async function recognizeReachHook({
  manualLayers,
  manualHookType,
  env = process.env,
  fetchImpl = fetch,
  frames = [],
} = {}) {
  const layers = normalizeLayers(manualLayers);
  if (layers.length) {
    return {
      hook_type: hookTypeFrom(manualHookType) ?? "unknown",
      layers,
      status: "ready",
      source: "manual",
      person_start_sec: null,
    };
  }

  const url = typeof env?.REACH_VISION_URL === "string" ? env.REACH_VISION_URL.trim() : "";
  const key = typeof env?.REACH_VISION_API_KEY === "string" ? env.REACH_VISION_API_KEY.trim() : "";
  if (!url || !key) {
    return {
      hook_type: hookTypeFrom(manualHookType) ?? "unknown",
      layers: [],
      status: "needs_review",
      source: "none",
      person_start_sec: null,
    };
  }

  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${key}` };
  const response = await fetchImpl(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ frames: frames.map((frame) => ({ name: frame.name, media_type: frame.media_type })) }),
  });
  if (!response.ok) {
    return {
      hook_type: "unknown",
      layers: [],
      status: "needs_review",
      source: "vision_error",
      person_start_sec: null,
    };
  }
  const data = await response.json();
  const recognized = normalizeLayers(data?.layers ?? data?.text_layers);
  const personStart = Number(data?.person_start_sec);
  return {
    hook_type: hookTypeFrom(data?.hook_type) ?? "unknown",
    layers: recognized,
    status: recognized.length ? "ready" : "needs_review",
    source: "vision",
    // Когда в кадре появляется человек (если vision это отдаёт) — сигнал для «середины».
    person_start_sec: data?.person_start_sec != null && Number.isFinite(personStart) && personStart >= 0 ? personStart : null,
  };
}
