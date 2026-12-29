/**
 * Схема монтажа для нишевых шаблонов витрины: читаемые титры, плашки из полей шаблона
 * и раскладка сцен (фото объекта, планировка, превращение интерьера, ведущий).
 */
import { VideoTemplateSchema, type TemplateOverlay, type VideoTemplate } from "./schema";
import type {
  NicheShowcaseTemplate,
  TemplateAssemblyFormat,
  TemplateNiche,
} from "./niche-showcase";

const ACCENT: Record<TemplateNiche, string> = {
  real_estate: "#F2C46D",
  business_marketing: "#7CC4FF",
  beauty: "#FFB3C7",
  content: "#FFE14D",
};

const T = 20;
/** Поля, которые не выводятся на экран, а управляют генерацией. */
const HIDDEN_SLOTS = new Set(["interior_style"]);

export function buildNicheSpec(tpl: NicheShowcaseTemplate): VideoTemplate {
  const accent = ACCENT[tpl.niche];
  const visible = tpl.slotFields.filter((f) => !HIDDEN_SLOTS.has(f.key));
  const cta = visible.find((f) => f.key === "cta_text");
  const body = visible.filter((f) => f.key !== "cta_text");
  const overlays: TemplateOverlay[] = [];
  const span = (cta ? 16 : 19) / Math.max(1, body.length);
  body.forEach((f, i) => {
    const start = i === 0 ? 0.2 : i * span;
    const end = body.length === 1 ? 7 : Math.min(cta ? 16 : 19.5, start + span - 0.2);
    overlays.push({
      id: `slot_${i}`,
      type: i === 0 ? "title" : "badge",
      text_slot: f.key,
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      animation: i % 2 === 0 ? "slide_in_left" : "slide_in_right",
      position: { x_pct: 7, y_pct: 13 },
      style: {
        bg_color: i === 0 ? "#111111E6" : "#FFFFFFF0",
        text_color: i === 0 ? "#FFFFFF" : "#111111",
        font_size_px: i === 0 ? 54 : 46,
      },
    });
  });
  if (cta) {
    overlays.push({
      id: "cta",
      type: "badge",
      text_slot: "cta_text",
      start: 16.2,
      end: T,
      animation: "slide_up_pop",
      position: { x_pct: 7, y_pct: 13 },
      style: { bg_color: accent, text_color: "#111111", font_size_px: 48 },
    });
  }
  overlays.push({
    id: "progress",
    type: "progress_bar",
    start: 0,
    end: T,
    animation: "none",
    position: { x_pct: 7, y_pct: 10 },
  });

  const avatar = tpl.assemblyFormat === "avatar_voice";
  const scenes = avatar
    ? [0, 5, 10, 15].map((s, i) => ({
        id: `s${i}`,
        start: s,
        end: s + 5,
        source: "avatar_video",
        camera: { punch_in: i % 2 === 0 ? 1 : 1.08 },
        transition_out: { type: "hard_cut" as const, duration_frames: 0 },
      }))
    : [{ id: "main", start: 0, end: T, source: "avatar_video", camera: { punch_in: 1 } }];

  return VideoTemplateSchema.parse({
    template_id: tpl.id,
    name: tpl.title.ru.slice(0, 120),
    description: tpl.description.ru.slice(0, 500),
    canvas: { w: 1080, h: 1920, fps: 30 },
    duration: { mode: "follow_voice", min_s: 5, max_s: 60, target_s: T },
    slots: {
      avatar_video: { type: "video", required: false },
      voice: { type: "audio", required: false },
      script_text: { type: "text", required: true },
      music: { type: "audio", required: false },
      brand: { logo: null, colors: {}, font: null },
    },
    scenes,
    captions: {
      style: "clean_bold",
      font: { family: "Noto Sans", weight: 800, size_px: 78, case: "none" },
      colors: { base: "#FFFFFF", active: accent, stroke: "#000000", stroke_px: 5 },
      position: { anchor: "lower_third", y_pct: 66, avoid_face: avatar },
      safe_zone: { top_pct: 10, bottom_pct: 18, right_pct: 8, left_pct: 8 },
      grouping: { max_words: 3, max_chars: 20 },
      animation: { in: "pop", in_ms: 120, per_word: true, highlight: "active_word" },
    },
    overlays,
    audio: {
      music_gain_db: -24,
      duck_under_voice: true,
      loudness_lufs: -14,
      sfx: overlays
        .filter((o) => o.type !== "progress_bar" && o.start > 1)
        .map((o, i) => ({ id: `pop_${i}`, at_s: o.start, gain_db: -20 })),
      trimSilences: { enabled: false },
      backgroundBeat: {
        enabled: true,
        bpm: tpl.niche === "beauty" ? 90 : 104,
        gainDb: -26,
        style: "lo_fi",
      },
    },
    uniquification: { enabled: true, noise_strength: 0 },
  });
}

export type AssemblyScene = {
  kind: "video" | "image" | "plan" | "morph";
  url: string;
  after_url?: string;
  weight: number;
  sync?: boolean;
};

/** Раскладка сцен для форматов с фото объекта. */
export function planAssembly(opts: {
  format: TemplateAssemblyFormat;
  photos: string[];
  after?: (string | null | undefined)[];
  floorplan?: string | null;
  presenter?: string | null;
}): AssemblyScene[] {
  const objects: AssemblyScene[] = opts.photos.map((url, i) => {
    const after = opts.after?.[i];
    return after
      ? { kind: "morph", url, after_url: after, weight: 1.8 }
      : { kind: "image", url, weight: 1 };
  });
  if (opts.floorplan) {
    const at = Math.min(objects.length, Math.max(1, Math.ceil(objects.length / 2)));
    objects.splice(at, 0, { kind: "plan", url: opts.floorplan, weight: 1.1 });
  }
  if (opts.format === "hybrid" && opts.presenter) {
    const mid = objects.reduce((a, s) => a + s.weight, 0) || 1;
    const scaled = objects.map((s) => ({ ...s, weight: (s.weight / mid) * 2 }));
    return [
      { kind: "video", url: opts.presenter, weight: 1, sync: true },
      ...scaled,
      { kind: "video", url: opts.presenter, weight: 0.8, sync: true },
    ];
  }
  return objects;
}

export function interiorPrompt(style: string | undefined, hasPlan: boolean): string {
  const look = (style ?? "").trim() || "warm modern minimalism, light wood, soft daylight";
  return [
    "Transform the unfinished room in the first photo into a finished, furnished designer interior.",
    `Style: ${look}.`,
    "Keep the exact same camera angle, framing, room geometry, ceiling height, door and window positions.",
    hasPlan
      ? "The second image is the floor plan: use it only to understand the room layout, never draw it."
      : "",
    "Photorealistic real estate photography, no people, no text, no watermark.",
  ]
    .filter(Boolean)
    .join(" ");
}
