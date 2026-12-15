/**
 * Карусели: рисуем слайд 1080x1350 (4:5) на canvas. Одна функция и для превью, и для скачивания.
 */
import { FONTS, PALETTES, slideFileName, type CarouselDoc } from "./carousel";
import { makePdf, makeZip } from "./carousel-export";
import { drawFlowSlide } from "./carousel-flow-render";

export const SLIDE_W = 1080;
export const SLIDE_H = 1350;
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

export function drawSlide(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null): void {
  // Карусель «с продолжением» рисуется своим оформлением, фон от нейросети ей не нужен.
  if (doc.flow) return drawFlowSlide(ctx, doc, index);
  const s = doc.slides[index];
  if (!s) return;
  const base = PALETTES[doc.palette];
  // На фото текст всегда светлый, акцент - из палитры.
  const pal = bg ? { ...base, text: "#ffffff", muted: "rgba(255,255,255,0.88)" } : base;
  const font = FONTS[doc.font];
  const total = doc.slides.length;
  const cover = index === 0;
  const g = ctx.createLinearGradient(0, 0, SLIDE_W, SLIDE_H);
  g.addColorStop(0, pal.bg);
  g.addColorStop(1, pal.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
  if (bg && bg.width > 0 && bg.height > 0) {
    // Фон «cover» по центру, сверху затемнение и градиент - текст читается на любом фото.
    const k = Math.max(SLIDE_W / bg.width, SLIDE_H / bg.height);
    const w = bg.width * k;
    const h = bg.height * k;
    ctx.drawImage(bg, (SLIDE_W - w) / 2, (SLIDE_H - h) / 2, w, h);
    ctx.fillStyle = "rgba(0,0,0,0.38)";
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
    const shade = ctx.createLinearGradient(0, 0, 0, SLIDE_H);
    shade.addColorStop(0, "rgba(0,0,0,0.45)");
    shade.addColorStop(0.3, "rgba(0,0,0,0.1)");
    shade.addColorStop(0.65, "rgba(0,0,0,0.35)");
    shade.addColorStop(1, "rgba(0,0,0,0.8)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
  } else {
    // Декор: круг акцентного цвета в углу.
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(SLIDE_W - 60, cover ? 220 : SLIDE_H - 120, cover ? 300 : 200, 0, Math.PI * 2);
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
  const bottom = SLIDE_H - (s.username ? 190 : 140);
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
    ctx.fillText(name, PAD, SLIDE_H - 96);
  }
}

let fontsReady: Promise<unknown> | null = null;
export function ensureSlideFonts(): Promise<unknown> {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  fontsReady ??= Promise.all([document.fonts.load('800 80px "Inter"', "Аа"), document.fonts.load('500 40px "Inter"', "Аа")]).catch(() => undefined);
  return fontsReady;
}

export async function renderSlideJpeg(doc: CarouselDoc, index: number, bg?: SlideBg | null): Promise<Uint8Array> {
  await ensureSlideFonts();
  const c = document.createElement("canvas");
  c.width = SLIDE_W;
  c.height = SLIDE_H;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  drawSlide(ctx, doc, index, bg);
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

export async function downloadSlide(doc: CarouselDoc, index: number, bgs: SlideBgs = []): Promise<void> {
  saveBytes(await renderSlideJpeg(doc, index, bgs[index]), slideFileName(index), "image/jpeg");
}

async function allSlides(doc: CarouselDoc, bgs: SlideBgs): Promise<Uint8Array[]> {
  const out: Uint8Array[] = [];
  for (let i = 0; i < doc.slides.length; i++) out.push(await renderSlideJpeg(doc, i, bgs[i]));
  return out;
}

export async function downloadArchive(doc: CarouselDoc, bgs: SlideBgs = []): Promise<void> {
  const jpgs = await allSlides(doc, bgs);
  const files = jpgs.map((data, i) => ({ name: slideFileName(i), data }));
  if (doc.caption) files.push({ name: "podpis.txt", data: new TextEncoder().encode(doc.caption) });
  saveBytes(makeZip(files), "xreels-karusel.zip", "application/zip");
}

export async function downloadPdf(doc: CarouselDoc, bgs: SlideBgs = []): Promise<void> {
  const jpgs = await allSlides(doc, bgs);
  saveBytes(makePdf(jpgs.map((data) => ({ data, width: SLIDE_W, height: SLIDE_H }))), "xreels-karusel.pdf", "application/pdf");
}
