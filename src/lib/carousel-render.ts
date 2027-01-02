/**
 * Карусели: рисуем слайд 1080x1350 (4:5) на canvas. Одна функция и для превью, и для скачивания.
 */
import { FONTS, PALETTES, slideFileName, type CarouselDoc, type CarouselSlide } from "./carousel";
import { isStructuredLayout } from "./carousel-structure";
import { drawPresetSlide, setPresetSlideHeight } from "./carousel-canvas-presets";
import { setPresetSlideHeight as setBatch2SlideHeight } from "./carousel-canvas-presets-batch2";
import { carouselSlideHeight } from "./ig-content-sizes";
import type { CarouselAspect } from "./carousel";
import { makePdf, makeZip } from "./carousel-export";

export const SLIDE_W = 1080;
/** Высота слайда по умолчанию: 3:4, 1080x1440. */
export const SLIDE_H = 1440;
/** Прежняя высота 4:5, остаётся для выбранного формата 4:5. */
export const SLIDE_H_4_5 = 1350;
const PAD = 88;

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const next = line ? line + " " + w : w;
      if (ctx.measureText(next).width <= max || !line) line = next;
      else {
        lines.push(line);
        line = w;
      }
    }
    lines.push(line);
  }
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Фон слайда от нейросети, уже загруженный (ImageBitmap или картинка). */
export type SlideBg = CanvasImageSource & { width: number; height: number };

export function drawSlide(
  ctx: CanvasRenderingContext2D,
  doc: CarouselDoc,
  index: number,
  bg?: SlideBg | null,
  aspect: CarouselAspect = "3:4",
): void {
  const prevH = SLIDE_H_ACTIVE;
  setSlideHeight(carouselSlideHeight(aspect));
  try {
    drawSlideAtHeight(ctx, doc, index, bg);
  } finally {
    setSlideHeight(prevH);
  }
}

/** Текущая высота холста. Рисование синхронное, поэтому одно значение на модуль безопасно. */
let SLIDE_H_ACTIVE = SLIDE_H;

function setSlideHeight(height: number): void {
  SLIDE_H_ACTIVE = height;
  setPresetSlideHeight(height);
  setBatch2SlideHeight(height);
}

function drawSlideAtHeight(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null): void {
  const s = doc.slides[index];
  if (!s) return;
  if (doc.preset) {
    drawPresetSlide(ctx, doc.preset, doc, index, bg);
    return;
  }
  if (isStructuredLayout(s.layout)) {
    drawStructuredSlide(ctx, doc, index, bg);
    return;
  }
  const base = PALETTES[doc.palette];
  // На фото текст всегда светлый, акцент - из палитры.
  const pal = bg ? { ...base, text: "#ffffff", muted: "rgba(255,255,255,0.88)" } : base;
  const font = FONTS[doc.font];
  const total = doc.slides.length;
  const cover = index === 0;
  const g = ctx.createLinearGradient(0, 0, SLIDE_W, SLIDE_H_ACTIVE);
  g.addColorStop(0, pal.bg);
  g.addColorStop(1, pal.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H_ACTIVE);
  if (bg && bg.width > 0 && bg.height > 0) {
    // Фон «cover» по центру, сверху затемнение и градиент - текст читается на любом фото.
    const k = Math.max(SLIDE_W / bg.width, SLIDE_H_ACTIVE / bg.height);
    const w = bg.width * k;
    const h = bg.height * k;
    ctx.drawImage(bg, (SLIDE_W - w) / 2, (SLIDE_H_ACTIVE - h) / 2, w, h);
    ctx.fillStyle = "rgba(0,0,0,0.38)";
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H_ACTIVE);
    const shade = ctx.createLinearGradient(0, 0, 0, SLIDE_H_ACTIVE);
    shade.addColorStop(0, "rgba(0,0,0,0.45)");
    shade.addColorStop(0.3, "rgba(0,0,0,0.1)");
    shade.addColorStop(0.65, "rgba(0,0,0,0.35)");
    shade.addColorStop(1, "rgba(0,0,0,0.8)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H_ACTIVE);
  } else {
    // Декор: круг акцентного цвета в углу.
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(SLIDE_W - 60, cover ? 220 : SLIDE_H_ACTIVE - 120, cover ? 300 : 200, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.textBaseline = "alphabetic";
  ctx.font = "600 28px " + FONTS.inter.family;
  ctx.fillStyle = pal.muted;
  ctx.textAlign = "left";
  if (doc.label) ctx.fillText(doc.label.toUpperCase(), PAD, 110);
  if (s.showNumber) {
    ctx.textAlign = "right";
    ctx.fillText(index + 1 + " / " + total, SLIDE_W - PAD, 110);
  }

  const maxW = SLIDE_W - PAD * 2;
  let titleSize = cover ? 104 : 84;
  let titleLines: string[] = [];
  for (; titleSize >= 52; titleSize -= 4) {
    ctx.font = font.weight + " " + titleSize + "px " + font.family;
    titleLines = s.title ? wrap(ctx, s.title, maxW) : [];
    if (titleLines.length <= (cover ? 5 : 4)) break;
  }
  const titleLH = Math.round(titleSize * 1.08);
  let subSize = cover ? 40 : 40;
  let subLines: string[] = [];
  const subMax = cover ? maxW - 56 : maxW - 36;
  for (; subSize >= 28; subSize -= 2) {
    ctx.font = "500 " + subSize + "px " + FONTS.inter.family;
    subLines = s.subtitle ? wrap(ctx, s.subtitle, subMax) : [];
    if (subLines.length <= 9) break;
  }
  const subLH = Math.round(subSize * 1.35);
  const subH = subLines.length ? subLines.length * subLH + (cover ? 40 : 0) : 0;
  const ctaH = s.cta ? 96 : 0;
  const blockH = titleLines.length * titleLH + (subH ? 40 + subH : 0) + (ctaH ? 56 + ctaH : 0);
  const top = 200;
  const bottom = SLIDE_H_ACTIVE - (s.username ? 190 : 140);
  let y = s.alignV === "top" ? top : s.alignV === "bottom" ? bottom - blockH : top + (bottom - top - blockH) / 2;
  y = Math.max(top, y);
  const x = s.alignH === "left" ? PAD : s.alignH === "right" ? SLIDE_W - PAD : SLIDE_W / 2;
  const align: CanvasTextAlign = s.alignH === "left" ? "left" : s.alignH === "right" ? "right" : "center";

  ctx.font = font.weight + " " + titleSize + "px " + font.family;
  ctx.fillStyle = pal.text;
  ctx.textAlign = align;
  for (const line of titleLines) {
    y += titleLH;
    ctx.fillText(line, x, y - titleLH * 0.18);
  }
  if (subLines.length) {
    y += 40;
    ctx.font = "500 " + subSize + "px " + FONTS.inter.family;
    if (cover) {
      // Обложка: подзаголовок на плашке акцентного цвета.
      const w = Math.min(maxW, Math.max(...subLines.map((l) => ctx.measureText(l).width)) + 56);
      const bx = align === "left" ? PAD : align === "right" ? SLIDE_W - PAD - w : (SLIDE_W - w) / 2;
      ctx.fillStyle = pal.accent;
      roundRect(ctx, bx, y, w, subH, 18);
      ctx.fill();
      ctx.fillStyle = pal.accentText;
      let ly = y + 20;
      const tx = align === "left" ? bx + 28 : align === "right" ? bx + w - 28 : bx + w / 2;
      for (const line of subLines) {
        ly += subLH;
        ctx.fillText(line, tx, ly - subLH * 0.28);
      }
      y += subH;
    } else {
      const textX = align === "left" ? x + 36 : align === "right" ? x - 36 : x;
      if (align !== "center") {
        ctx.fillStyle = pal.accent;
        ctx.fillRect(align === "left" ? x : x - 8, y + 6, 8, subH - 6);
      }
      ctx.fillStyle = pal.muted;
      for (const line of subLines) {
        y += subLH;
        ctx.fillText(line, textX, y - subLH * 0.28);
      }
    }
  }
  if (s.cta) {
    y += 56;
    ctx.font = "700 40px " + FONTS.inter.family;
    const w = ctx.measureText(s.cta).width + 96;
    const bx = align === "left" ? PAD : align === "right" ? SLIDE_W - PAD - w : (SLIDE_W - w) / 2;
    ctx.fillStyle = pal.accent;
    roundRect(ctx, bx, y, w, ctaH, ctaH / 2);
    ctx.fill();
    ctx.fillStyle = pal.accentText;
    ctx.textAlign = "center";
    ctx.fillText(s.cta, bx + w / 2, y + ctaH / 2 + 14);
  }
  if (s.username) {
    ctx.font = "600 32px " + FONTS.inter.family;
    ctx.fillStyle = pal.muted;
    ctx.textAlign = "left";
    const name = s.username.startsWith("@") ? s.username : "@" + s.username;
    ctx.fillText(name, PAD, SLIDE_H_ACTIVE - 96);
  }
  if (cover && s.layout === "hook") {
    // Подсказка свайпа на первом слайде.
    ctx.font = "600 26px " + FONTS.inter.family;
    ctx.fillStyle = pal.muted;
    ctx.textAlign = "right";
    const hint = "ЛИСТАЙ";
    const hx = SLIDE_W - PAD - 70;
    ctx.fillText(hint, hx, SLIDE_H_ACTIVE - 96);
    ctx.strokeStyle = pal.muted;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx + 16, SLIDE_H_ACTIVE - 105);
    ctx.lineTo(hx + 60, SLIDE_H_ACTIVE - 105);
    ctx.lineTo(hx + 48, SLIDE_H_ACTIVE - 116);
    ctx.moveTo(hx + 60, SLIDE_H_ACTIVE - 105);
    ctx.lineTo(hx + 48, SLIDE_H_ACTIVE - 94);
    ctx.stroke();
    ctx.textAlign = "left";
  }
}

/** Макеты акцентного, цифрового, статистического, сравнительного и чек-лист слайдов (canvas, 1080x1350). */
function drawStructuredSlide(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null): void {
  const s: CarouselSlide = doc.slides[index]!;
  const base = PALETTES[doc.palette];
  const pal = bg ? { ...base, text: "#ffffff", muted: "rgba(255,255,255,0.88)" } : base;
  const font = FONTS[doc.font];
  const g = ctx.createLinearGradient(0, 0, SLIDE_W, SLIDE_H_ACTIVE);
  g.addColorStop(0, pal.bg);
  g.addColorStop(1, pal.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H_ACTIVE);
  if (bg && bg.width > 0 && bg.height > 0) {
    const k = Math.max(SLIDE_W / bg.width, SLIDE_H_ACTIVE / bg.height);
    ctx.drawImage(bg, (SLIDE_W - bg.width * k) / 2, (SLIDE_H_ACTIVE - bg.height * k) / 2, bg.width * k, bg.height * k);
    ctx.fillStyle = "rgba(0,0,0,0.58)";
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H_ACTIVE);
  }
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = "600 28px " + FONTS.inter.family;
  ctx.fillStyle = pal.muted;
  if (doc.label) ctx.fillText(doc.label.toUpperCase(), PAD, 110);
  if (s.showNumber) {
    ctx.textAlign = "right";
    ctx.fillText(String(index + 1).padStart(2, "0"), SLIDE_W - PAD, 110);
    ctx.textAlign = "left";
  }
  const maxW = SLIDE_W - PAD * 2;
  const layout = s.layout;
  const fitTitle = (maxLines: number, start: number) => {
    let size = start;
    let lines: string[] = [];
    for (; size >= 44; size -= 4) {
      ctx.font = font.weight + " " + size + "px " + font.family;
      lines = s.title ? wrap(ctx, s.title, maxW) : [];
      if (lines.length <= maxLines) break;
    }
    return { size, lines, lh: Math.round(size * 1.08) };
  };
  const drawLines = (lines: string[], x: number, y: number, lh: number, color: string) => {
    ctx.fillStyle = color;
    for (const line of lines) {
      y += lh;
      ctx.fillText(line, x, y - lh * 0.2);
    }
    return y;
  };
  const bodyLines = (text: string, size: number, width: number) => {
    ctx.font = "500 " + size + "px " + FONTS.inter.family;
    return text ? wrap(ctx, text, width) : [];
  };

  let y = 200;
  if (layout === "number") {
    const t = fitTitle(3, 72);
    ctx.font = font.weight + " " + t.size + "px " + font.family;
    y = drawLines(t.lines, PAD, y, t.lh, pal.text);
    const num = (s.bigNum ?? "").trim();
    let numSize = num.length <= 3 ? 340 : num.length <= 5 ? 270 : 200;
    ctx.font = "800 " + numSize + "px " + font.family;
    while (numSize > 90 && ctx.measureText(num).width > maxW) {
      numSize -= 10;
      ctx.font = "800 " + numSize + "px " + font.family;
    }
    y += 70 + numSize * 0.82;
    ctx.fillStyle = doc.palette === "snow" && !bg ? pal.accent : pal.text;
    ctx.fillText(num, PAD, y);
    const sub = s.subtitle.replace(num, "").trim() || s.subtitle;
    const lines = bodyLines(sub, 42, maxW);
    y += 40;
    ctx.font = "500 42px " + FONTS.inter.family;
    drawLines(lines.slice(0, 4), PAD, y, 58, pal.muted);
  } else if (layout === "stats" && s.stats?.length) {
    const t = fitTitle(3, 76);
    ctx.font = font.weight + " " + t.size + "px " + font.family;
    y = drawLines(t.lines, PAD, y, t.lh, pal.text) + 50;
    for (const row of s.stats.slice(0, 4)) {
      ctx.strokeStyle = pal.muted;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo(PAD, y);
      ctx.lineTo(SLIDE_W - PAD, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.font = "600 48px " + font.family;
      ctx.fillStyle = pal.text;
      ctx.fillText(row.label, PAD, y + 84);
      ctx.font = "700 64px " + FONTS.inter.family;
      ctx.textAlign = "right";
      ctx.fillText(row.value, SLIDE_W - PAD, y + 88);
      ctx.textAlign = "left";
      y += 124;
    }
  } else if (layout === "compare" && s.compare) {
    const t = fitTitle(3, 76);
    ctx.font = font.weight + " " + t.size + "px " + font.family;
    y = drawLines(t.lines, PAD, y, t.lh, pal.text) + 60;
    const gap = 28;
    const bw = (maxW - gap) / 2;
    const bh = 520;
    const cols = [
      { label: s.compare.leftLabel || "До", text: s.compare.left, strong: false },
      { label: s.compare.rightLabel || "После", text: s.compare.right, strong: true },
    ];
    cols.forEach((c, i) => {
      const x = PAD + i * (bw + gap);
      ctx.fillStyle = c.strong ? pal.accent : "rgba(127,127,127,0.14)";
      roundRect(ctx, x, y, bw, bh, 20);
      ctx.fill();
      ctx.font = "700 24px " + FONTS.inter.family;
      ctx.fillStyle = c.strong ? pal.accentText : pal.muted;
      ctx.fillText(c.label.toUpperCase(), x + 36, y + 64);
      ctx.font = "600 40px " + font.family;
      const lines = wrap(ctx, c.text, bw - 72);
      drawLines(lines.slice(0, 7), x + 36, y + 120, 50, c.strong ? pal.accentText : pal.text);
    });
  } else if (layout === "checklist") {
    const t = fitTitle(3, 78);
    ctx.font = font.weight + " " + t.size + "px " + font.family;
    y = drawLines(t.lines, PAD, y, t.lh, pal.text) + 50;
    const items = (s.items?.length ? s.items : s.subtitle.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-•*✓✔]|\d{1,2}[.)])\s+/, "").trim()).filter(Boolean)).slice(0, 5);
    items.forEach((item, i) => {
      ctx.font = "italic 700 64px " + font.family;
      ctx.fillStyle = doc.palette === "snow" && !bg ? pal.accent : pal.text;
      ctx.fillText(String(i + 1).padStart(2, "0"), PAD, y + 64);
      ctx.font = "500 38px " + FONTS.inter.family;
      const lines = wrap(ctx, item, maxW - 120).slice(0, 2);
      drawLines(lines, PAD + 120, y, 48, pal.text);
      y += Math.max(110, lines.length * 48 + 50);
    });
  } else {
    // Акцентный слайд: полоса, крупный заголовок и одно сильное утверждение.
    const t = fitTitle(5, 96);
    const sub = bodyLines(s.subtitle, 46, maxW).slice(0, 5);
    const blockH = 10 + 46 + t.lines.length * t.lh + (sub.length ? 40 + sub.length * 62 : 0);
    y = Math.max(200, (SLIDE_H_ACTIVE - blockH) / 2);
    ctx.fillStyle = doc.palette === "snow" && !bg ? pal.accent : pal.text;
    roundRect(ctx, PAD, y, 120, 10, 5);
    ctx.fill();
    y += 56;
    ctx.font = font.weight + " " + t.size + "px " + font.family;
    y = drawLines(t.lines, PAD, y, t.lh, pal.text);
    if (sub.length) {
      y += 40;
      ctx.font = "500 46px " + FONTS.inter.family;
      drawLines(sub, PAD, y, 62, pal.muted);
    }
  }
  if (s.username) {
    ctx.font = "600 32px " + FONTS.inter.family;
    ctx.fillStyle = pal.muted;
    ctx.textAlign = "left";
    ctx.fillText(s.username.startsWith("@") ? s.username : "@" + s.username, PAD, SLIDE_H_ACTIVE - 96);
  }
}

let fontsReady: Promise<unknown> | null = null;
export function ensureSlideFonts(): Promise<unknown> {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  if (!fontsReady) {
    const defs: Array<[string, string, FontFaceDescriptors]> = [
      ["PT Serif", "/fonts/carousel/PTSerif-Regular.ttf", { weight: "400", style: "normal" }],
      ["PT Serif", "/fonts/carousel/PTSerif-Bold.ttf", { weight: "700", style: "normal" }],
      ["PT Serif", "/fonts/carousel/PTSerif-Italic.ttf", { weight: "400", style: "italic" }],
      ["PT Serif", "/fonts/carousel/PTSerif-BoldItalic.ttf", { weight: "700", style: "italic" }],
      ["Roboto Condensed", "/fonts/carousel/Narrow-Bold.ttf", { weight: "700", style: "normal" }],
      ["IBM Plex Mono", "/fonts/carousel/IBMPlexMono-Regular.ttf", { weight: "400", style: "normal" }],
      ["IBM Plex Mono", "/fonts/carousel/IBMPlexMono-Bold.ttf", { weight: "700", style: "normal" }],
      ["Bad Script", "/fonts/carousel/BadScript-Regular.ttf", { weight: "400", style: "normal" }],
    ];
    const register =
      typeof FontFace !== "undefined"
        ? defs.map(async ([family, url, desc]) => {
            try {
              const ff = new FontFace(family, `url(${url})`, desc);
              const loaded = await ff.load();
              document.fonts.add(loaded);
            } catch {
              // ignore font load errors in jsdom/offline
            }
          })
        : [];
    fontsReady = Promise.all([
      ...register,
      document.fonts.load('800 80px "Inter"', "Аа"),
      document.fonts.load('500 40px "Inter"', "Аа"),
    ]).catch(() => undefined);
  }
  return fontsReady;
}

export async function renderSlideJpeg(
  doc: CarouselDoc,
  index: number,
  bg?: SlideBg | null,
  aspect: CarouselAspect = "3:4",
): Promise<Uint8Array> {
  await ensureSlideFonts();
  const c = document.createElement("canvas");
  c.width = SLIDE_W;
  c.height = carouselSlideHeight(aspect);
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  drawSlide(ctx, doc, index, bg, aspect);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.92));
  if (!blob) throw new Error("no blob");
  return new Uint8Array(await blob.arrayBuffer());
}

function saveBytes(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export type SlideBgs = readonly (SlideBg | null | undefined)[];

export async function downloadSlide(doc: CarouselDoc, index: number, bgs: SlideBgs = [], aspect: CarouselAspect = "3:4"): Promise<void> {
  saveBytes(await renderSlideJpeg(doc, index, bgs[index], aspect), slideFileName(index), "image/jpeg");
}

async function allSlides(doc: CarouselDoc, bgs: SlideBgs, aspect: CarouselAspect = "3:4"): Promise<Uint8Array[]> {
  const out: Uint8Array[] = [];
  for (let i = 0; i < doc.slides.length; i++) out.push(await renderSlideJpeg(doc, i, bgs[i], aspect));
  return out;
}

export async function downloadArchive(doc: CarouselDoc, bgs: SlideBgs = [], aspect: CarouselAspect = "3:4"): Promise<void> {
  const jpgs = await allSlides(doc, bgs, aspect);
  const files = jpgs.map((data, i) => ({ name: slideFileName(i), data }));
  if (doc.caption) files.push({ name: "podpis.txt", data: new TextEncoder().encode(doc.caption) });
  saveBytes(makeZip(files), "xreels-karusel.zip", "application/zip");
}

export async function downloadPdf(doc: CarouselDoc, bgs: SlideBgs = [], aspect: CarouselAspect = "3:4"): Promise<void> {
  const jpgs = await allSlides(doc, bgs, aspect);
  saveBytes(makePdf(jpgs.map((data) => ({ data, width: SLIDE_W, height: carouselSlideHeight(aspect) }))), "xreels-karusel.pdf", "application/pdf");
}
