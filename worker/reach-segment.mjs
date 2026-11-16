/**
 * Какой кусок трендового ролика заменяем подложкой клиента: начало или середину.
 * Решение принимается по каждому ролику при разборе шаблона и хранится в
 * reach_templates (insert_position, insert_start_sec, insert_end_sec).
 * Чистая логика без ffmpeg — её покрывают юнит-тесты.
 *
 * Сигналы разбора:
 *  - монтажные стыки (scene cuts) — границы куска всегда ставим на стык;
 *  - текстовые слои хука (region=hook) — где в исходнике появляется надпись-хук;
 *  - человек в кадре (vision: person_start_sec) — где появляется говорящий.
 * Если надпись-хук или человек появляются не в первом плане, а на стыке
 * дальше по ролику, заменяем этот план (середина). Иначе — начало, как раньше.
 * Нет данных или они противоречивы — начало (обратная совместимость).
 */

import { FALLBACK_HOOK_SEC, MAX_HOOK_SEC, MIN_HOOK_SEC, pickCutPoint } from "./cut-detect.mjs";

export const INSERT_POSITIONS = ["start", "middle"];
/** Раньше этой секунды «середина» не отличается от начала. */
export const MIDDLE_MIN_START_SEC = 1.2;
/** Середина должна начинаться в первых 60 % ролика, иначе это уже концовка. */
export const MIDDLE_MAX_START_RATIO = 0.6;
/** После заменённого куска должен остаться хвост исходника. */
export const MIN_TAIL_SEC = 0.5;
/** Допуск между появлением надписи / человека и монтажным стыком. */
export const SNAP_SEC = 0.35;

function finite(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

function sortedCuts(scenes, duration) {
  return (Array.isArray(scenes) ? scenes : [])
    .map(Number)
    .filter((time) => Number.isFinite(time) && time > 0 && (!(duration > 0) || time < duration))
    .sort((a, b) => a - b);
}

/** Сегмент «начало»: от нуля до первого стыка после короткого хука (логика PR #38). */
export function startSegment(scenes, duration, reason = "default") {
  const end = pickCutPoint(sortedCuts(scenes, duration), duration);
  return { position: "start", start_sec: 0, end_sec: round3(end), reason };
}

/**
 * Приводит сохранённый или ручной сегмент к рабочему виду.
 * Пустое поле, неизвестная позиция или кривые времена — null (вызывающий берёт «начало»).
 */
export function normalizeInsertSegment(raw, duration) {
  if (!raw || typeof raw !== "object") return null;
  const position = raw.position ?? raw.insert_position;
  if (!INSERT_POSITIONS.includes(position)) return null;
  const end = finite(raw.end_sec ?? raw.insert_end_sec);
  if (end == null || end <= 0) return null;
  if (duration > 0 && end > duration) return null;
  if (position === "start") return { position, start_sec: 0, end_sec: round3(end) };
  const start = finite(raw.start_sec ?? raw.insert_start_sec);
  if (start == null || start <= 0 || end - start < 0.2) return null;
  return { position, start_sec: round3(start), end_sec: round3(end) };
}

/** Самое раннее появление надписи-хука, если оно не с первого кадра. */
export function hookTextAnchor(layers) {
  const starts = (Array.isArray(layers) ? layers : [])
    .filter((layer) => layer && (layer.region ?? "hook") === "hook")
    .map((layer) => finite(layer.start_sec) ?? 0);
  if (!starts.length) return null;
  return Math.min(...starts);
}

/**
 * Выбирает заменяемый кусок.
 * @param {object} options
 * @param {number[]} options.scenes — секунды монтажных стыков
 * @param {number} options.duration — длительность исходника
 * @param {object[]} [options.layers] — текстовые слои хука
 * @param {string} [options.hookType] — person / other / unknown
 * @param {number} [options.personStartSec] — когда в кадре появляется человек (vision)
 * @param {object} [options.manual] — ручной сегмент из шаблона (приоритетнее разбора)
 * @param {boolean} [options.allowMiddle] — сайт умеет хранить середину (есть upload для head)
 */
export function pickInsertSegment({
  scenes = [],
  duration,
  layers = [],
  hookType,
  personStartSec,
  manual,
  allowMiddle = true,
} = {}) {
  const total = Number(duration) || 0;
  const manualSegment = normalizeInsertSegment(manual, total);
  if (manualSegment && (manualSegment.position === "start" || allowMiddle)) {
    return { ...manualSegment, reason: "manual" };
  }
  if (!allowMiddle) return startSegment(scenes, total, "middle_unsupported");

  const cuts = sortedCuts(scenes, total);
  const textAnchor = hookTextAnchor(layers);
  const personAnchor = hookType === "person" ? finite(personStartSec) : null;
  const candidates = [
    textAnchor != null ? { anchor: textAnchor, reason: "hook_text" } : null,
    personAnchor != null ? { anchor: personAnchor, reason: "person" } : null,
  ].filter(Boolean);

  for (const { anchor, reason } of candidates) {
    if (anchor < MIDDLE_MIN_START_SEC) continue;
    if (total > 0 && anchor > total * MIDDLE_MAX_START_RATIO) continue;
    // Начало куска — монтажный стык, на котором появляется надпись / человек.
    const before = cuts.filter((cut) => cut <= anchor + SNAP_SEC);
    const start = before.length ? before[before.length - 1] : null;
    if (start == null || start < MIDDLE_MIN_START_SEC) continue;
    // Конец — следующий стык в окне [MIN_HOOK_SEC, MAX_HOOK_SEC], иначе запасная длина.
    const next = cuts.find((cut) => cut >= start + MIN_HOOK_SEC && cut <= start + MAX_HOOK_SEC);
    let end = next ?? start + FALLBACK_HOOK_SEC;
    if (total > 0) end = Math.min(end, total - MIN_TAIL_SEC);
    if (end - start < MIN_HOOK_SEC) continue;
    return { position: "middle", start_sec: round3(start), end_sec: round3(end), reason };
  }
  return startSegment(cuts, total, candidates.length ? "anchor_in_opening" : "default");
}

/**
 * Текстовые слои для заменённого куска. Для начала — как есть (как в PR #38).
 * Для середины времена слоёв — по исходнику: оставляем только слои над куском
 * и переводим время в отсчёт от начала куска.
 */
export function layersForSegment(layers, segment) {
  const list = Array.isArray(layers) ? layers : [];
  if (!segment || segment.position !== "middle") return list;
  const from = Number(segment.start_sec);
  const to = Number(segment.end_sec);
  const length = to - from;
  return list
    .filter((layer) => (layer.region ?? "hook") === "hook")
    .filter((layer) => {
      const s = finite(layer.start_sec) ?? 0;
      const e = finite(layer.end_sec);
      return s < to && (e == null || e > from);
    })
    .map((layer) => {
      const s = finite(layer.start_sec) ?? 0;
      const e = finite(layer.end_sec);
      return {
        ...layer,
        start_sec: round3(Math.max(0, s - from)),
        end_sec: e == null ? null : round3(Math.min(length, e - from)),
      };
    });
}
