/**
 * Слой титров и плашек через ASS (libass): работает там, где нет браузерного рендера оверлея.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

function assColor(hex, fallback = "FFFFFF") {
  const m = String(hex ?? "").replace("#", "");
  const rgb = /^[0-9a-fA-F]{6}/.test(m) ? m.slice(0, 6) : fallback;
  const a = m.length === 8 ? 255 - parseInt(m.slice(6, 8), 16) : 0;
  const r = rgb.slice(0, 2), g = rgb.slice(2, 4), b = rgb.slice(4, 6);
  return `&H${a.toString(16).padStart(2, "0")}${b}${g}${r}`.toUpperCase();
}
const inlineColor = (hex) => `&H${assColor(hex).slice(4)}&`;

function ts(sec) {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000), m = Math.floor((cs % 360000) / 6000), s = Math.floor((cs % 6000) / 100), c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}
const esc = (t) => String(t ?? "").replace(/[{}\\]/g, "").replace(/\s+/g, " ").trim();
const fmt = (w, c) => (c === "upper" ? w.toUpperCase() : c === "lower" ? w.toLowerCase() : w);

export function buildAssOverlay({ template, timeline, captionY }) {
  const { w, h } = template.canvas;
  const cap = template.captions;
  const k = w / 1080;
  const font = "Noto Sans";
  const size = Math.round(cap.font.size_px * 1.25);
  const stroke = Math.max(Math.round(6 * k), Math.round(Number(cap.colors.stroke_px ?? 6)));
  const left = Math.round((cap.safe_zone.left_pct / 100) * w);
  const right = Math.round((cap.safe_zone.right_pct / 100) * w);
  const top = Math.round((cap.safe_zone.top_pct / 100) * h);
  const y = Math.round(captionY ?? (cap.position.y_pct / 100) * h);
  const cx = Math.round(left + (w - left - right) / 2);

  const styles = [
    `Style: Cap,${font},${size},${assColor(cap.colors.base)},${assColor(cap.colors.active)},${assColor(stroke >= 6 && Number(cap.colors.stroke_px ?? 6) < 5 ? "#000000" : cap.colors.stroke, "000000")},&H80000000,-1,0,0,0,100,100,0,0,1,${stroke},${Math.round(3 * k)},8,${left},${right},0,1`,
  ];
  const events = [];
  timeline.overlays.forEach((o, i) => {
    if (o.type === "progress_bar") {
      const bw = w - left - right;
      const ms = Math.max(100, Math.round((o.end - o.start) * 1000));
      events.push(`Dialogue: 0,${ts(o.start)},${ts(o.end)},Cap,,0,0,0,,{\\an7\\pos(${left},${top})\\bord0\\shad0\\1c${inlineColor(cap.colors.active)}\\fscx0\\t(0,${ms},\\fscx100)\\p1}m 0 0 l ${bw} 0 ${bw} ${Math.round(10 * k)} 0 ${Math.round(10 * k)}{\\p0}`);
      return;
    }
    const text = esc(o.text);
    if (!text) return;
    const fs = Math.round(o.font_size_px * 1.25);
    const bg = assColor(o.bg_color, "111111");
    const oy = Math.max(top, Math.round((o.y_pct / 100) * h));
    const clear = bg.startsWith("&HFF");
    if (o.type === "sticker") {
      const sx = Math.round(Math.min(0.8, Math.max(0.2, o.x_pct / 100)) * w);
      styles.push(`Style: O${i},${font},${Math.round(fs * 1.3)},${assColor(o.text_color)},${assColor(o.text_color)},&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.round(5 * k)},${Math.round(3 * k)},5,${left},${right},0,1`);
      events.push(`Dialogue: 1,${ts(o.start)},${ts(o.end)},O${i},,0,0,0,,{\\an5\\pos(${sx},${oy})\\fad(120,150)\\fscx60\\fscy60\\t(0,160,\\fscx100\\fscy100)}${text}`);
      return;
    }
    const x = Math.min(Math.round(w * 0.4), Math.max(left, Math.round((o.x_pct / 100) * w)));
    if (clear) {
      styles.push(`Style: O${i},${font},${fs},${assColor(o.text_color)},${assColor(o.text_color)},&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.round(6 * k)},${Math.round(3 * k)},7,${x},${right},0,1`);
    } else styles.push(`Style: O${i},${font},${fs},${assColor(o.text_color)},${assColor(o.text_color)},${bg},${bg},-1,0,0,0,100,100,0,0,3,${Math.round(18 * k)},0,7,${x},${right},0,1`);
    const anim = o.animation === "slide_in_left"
      ? `\\move(${x - Math.round(100 * k)},${oy},${x},${oy},0,240)\\fad(200,180)`
      : o.animation === "slide_in_right"
        ? `\\move(${x + Math.round(100 * k)},${oy},${x},${oy},0,240)\\fad(200,180)`
        : `\\pos(${x},${oy})\\fad(200,180)`;
    events.push(`Dialogue: 1,${ts(o.start)},${ts(o.end)},O${i},,0,0,0,,{\\an7${anim}}${text}`);
  });

  const groups = timeline.captionGroups;
  groups.forEach((g, gi) => {
    const next = groups[gi + 1];
    const gEnd = next ? Math.min(g.end + 0.25, next.start) : g.end + 0.3;
    const words = g.words.map((x) => esc(fmt(String(x.word), cap.font.case)));
    const hl = cap.animation.highlight !== "none";
    g.words.forEach((wd, wi) => {
      const s = wi === 0 ? g.start : wd.start;
      const e = wi === g.words.length - 1 ? gEnd : g.words[wi + 1].start;
      if (e <= s) return;
      const line = words.map((t, j) => (hl && j === wi ? `{\\1c${inlineColor(cap.colors.active)}}${t}{\\1c${inlineColor(cap.colors.base)}}` : t)).join(" ");
      const pop = wi === 0 && cap.animation.in !== "none" ? "\\fscx92\\fscy92\\t(0,120,\\fscx100\\fscy100)" : "";
      events.push(`Dialogue: 2,${ts(s)},${ts(e)},Cap,,0,0,0,,{\\an8\\pos(${cx},${y})${pop}}${line}`);
    });
  });

  return [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${w}`, `PlayResY: ${h}`, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...styles, "", "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events, "",
  ].join("\n");
}

export async function writeAssOverlay({ template, timeline, captionY, workDir }) {
  const path = join(workDir, "overlay.ass");
  await writeFile(path, buildAssOverlay({ template, timeline, captionY }), "utf8");
  return path;
}
