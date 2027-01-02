/**
 * Клиентский Canvas 2D рендер для всех 8 утверждённых шаблонов каруселей xReels (1080x1350, 4:5).
 * Повторяет композицию серверного Satori-рендерера: обложка, чередование внутренних слайдов и финал CTA.
 */
import type { CarouselDoc, CarouselPresetId } from "./carousel";
import { drawBoardingPass, drawComic, drawCutoutCollage, drawCyberHud, drawInvestigationBoard, drawMessenger, drawRetroOs, drawRpgHero } from "./carousel-canvas-presets-batch2";
import { sanitizeDashes } from "./hook-text";
import {
  extractCompareBlock,
  extractCtaKeyword,
  extractSlideBullets,
  pad2,
  resolveContentVariant,
  resolveSlideKind,
  splitTwoColumns,
  splitContrastFormula,
} from "./carousel-template-helpers";

const W = 1080;
let H = 1440;

type SlideBg = CanvasImageSource & { width: number; height: number };

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: SlideBg, x: number, y: number, w: number, h: number, grayscale = false) {
  if (!img || img.width <= 0 || img.height <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (grayscale && "filter" in ctx) ctx.filter = "grayscale(100%) contrast(115%)";
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k;
  const dh = img.height * k;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 6): string[] {
  const clean = sanitizeDashes(text).trim();
  if (!clean) return [];
  const out: string[] = [];
  for (const para of clean.split(/\r?\n/)) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const next = line ? line + " " + w : w;
      if (ctx.measureText(next).width <= maxW || !line) line = next;
      else {
        out.push(line);
        line = w;
        if (out.length >= maxLines) return out;
      }
    }
    if (line) out.push(line);
    if (out.length >= maxLines) return out.slice(0, maxLines);
  }
  return out.slice(0, maxLines);
}

function drawLines(ctx: CanvasRenderingContext2D, lines: string[], x: number, y: number, lh: number): number {
  let cur = y;
  for (const line of lines) {
    ctx.fillText(line, x, cur);
    cur += lh;
  }
  return cur;
}

function clean(s: string | undefined, fallback = ""): string {
  return sanitizeDashes(s ?? "").trim() || fallback;
}

function drawEditorial(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Почему тебя смотрят, но не запоминают");
  const sub = clean(s.subtitle);
  const label = clean(doc.label, "ЛИЧНЫЙ БРЕНД").toUpperCase();
  const page = pad2(index + 1);

  if (kind === "cover" || kind === "cta") {
    ctx.fillStyle = "#1B1714";
    ctx.fillRect(0, 0, W, H);
    if (bg) drawCoverImage(ctx, bg, 0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "rgba(20,12,8,0.65)");
    g.addColorStop(0.35, "rgba(20,12,8,0.22)");
    g.addColorStop(0.7, "rgba(20,12,8,0.75)");
    g.addColorStop(1, "rgba(20,12,8,0.95)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(64, 56, W - 128, 2);
    ctx.font = '700 52px "PT Serif", Georgia, serif';
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.fillText("xReels.", 64, 122);
    ctx.font = '600 21px "Inter", sans-serif';
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.textAlign = "right";
    ctx.fillText(label, W - 64, 102);
    ctx.fillText("СТР. " + page, W - 64, 130);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(64, 146, W - 128, 1);

    ctx.textAlign = "left";
    if (kind === "cover") {
      ctx.font = '700 84px "PT Serif", Georgia, serif';
      const lines = wrapText(ctx, title, W - 128, 4);
      const yStart = H - 180 - lines.length * 94;
      ctx.fillStyle = "#FFFFFF";
      drawLines(ctx, lines, 64, yStart, 94);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(64, H - 118, W - 128, 1);
      ctx.font = '600 22px "Inter", sans-serif';
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.fillText("XREELS.ONE", 64, H - 72);
      ctx.textAlign = "right";
      ctx.fillText("ЛИСТАЙ ->", W - 64, H - 72);
    } else {
      const { keyword, instruction } = extractCtaKeyword(s);
      ctx.font = '700 72px "PT Serif", Georgia, serif';
      ctx.fillStyle = "#FFFFFF";
      const lines = wrapText(ctx, title, W - 128, 3);
      const afterTitle = drawLines(ctx, lines, 64, 340, 84);
      // Разведённая красная плашка OKI (без наложения на заголовок)
      const boxY = afterTitle + 36;
      ctx.font = '700 116px "PT Serif", Georgia, serif';
      const kwW = Math.min(W - 128, Math.max(320, ctx.measureText(keyword).width + 96));
      ctx.fillStyle = "#B83C24";
      ctx.fillRect(64, boxY, kwW, 152);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(keyword, 112, boxY + 114);
      ctx.font = '400 32px "Inter", sans-serif';
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      drawLines(ctx, wrapText(ctx, instruction, W - 128, 2), 64, boxY + 216, 44);
      // Имитация комментария
      ctx.fillStyle = "#FFFFFF";
      rr(ctx, 64, H - 170, W - 128, 108, 28);
      ctx.fill();
      ctx.fillStyle = "#1B1714";
      ctx.beginPath();
      ctx.arc(124, H - 116, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '700 26px "Inter", sans-serif';
      ctx.fillStyle = "#1B1714";
      ctx.fillText("xreels.one   " + keyword, 174, H - 118);
      ctx.font = '400 20px "Inter", sans-serif';
      ctx.fillStyle = "#7B746C";
      ctx.fillText("Ответить · 2 мин", 174, H - 88);
    }
    return;
  }

  const variant = resolveContentVariant(s, index);
  if (variant === 1) {
    ctx.fillStyle = "#1A1613";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(242,236,225,0.2)";
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, W - 96, H - 96);
    ctx.font = '700 150px "PT Serif", Georgia, serif';
    ctx.fillStyle = "#D45333";
    ctx.textAlign = "left";
    ctx.fillText("“", 104, 240);
    ctx.font = '400 74px "PT Serif", Georgia, serif';
    ctx.fillStyle = "#F2ECE1";
    const lines = wrapText(ctx, title, W - 220, 5);
    const yEnd = drawLines(ctx, lines, 104, 460, 88);
    if (sub) {
      ctx.font = '400 32px "Inter", sans-serif';
      ctx.fillStyle = "rgba(242,236,225,0.74)";
      drawLines(ctx, wrapText(ctx, sub, W - 220, 3), 104, yEnd + 44, 46);
    }
    ctx.fillStyle = "#D45333";
    ctx.fillRect(104, H - 130, 72, 3);
    ctx.font = '600 22px "Inter", sans-serif';
    ctx.fillStyle = "rgba(242,236,225,0.7)";
    ctx.fillText("ИЗ ВЫПУСКА XREELS.", 196, H - 122);
    return;
  }

  // Вариант 0: фото сверху + кремовая страница + 2 колонки
  ctx.fillStyle = "#F2ECE1";
  ctx.fillRect(0, 0, W, H);
  const photoH = 640;
  ctx.fillStyle = "#2A241E";
  ctx.fillRect(0, 0, W, photoH);
  if (bg) drawCoverImage(ctx, bg, 0, 0, W, photoH);
  ctx.fillStyle = "#F2ECE1";
  ctx.fillRect(56, photoH - 68, 320, 42);
  ctx.font = '700 19px "Inter", sans-serif';
  ctx.fillStyle = "#1B1714";
  ctx.textAlign = "left";
  ctx.fillText("КАДР " + page + " · " + label.slice(0, 14), 72, photoH - 40);

  ctx.font = 'italic 700 62px "PT Serif", Georgia, serif';
  ctx.fillStyle = "#B83C24";
  ctx.fillText(pad2(index), 64, photoH + 92);
  ctx.font = '700 50px "PT Serif", Georgia, serif';
  ctx.fillStyle = "#1B1714";
  const tLines = wrapText(ctx, title, W - 220, 3);
  const afterT = drawLines(ctx, tLines, 160, photoH + 86, 58);
  ctx.fillStyle = "rgba(27,23,20,0.22)";
  ctx.fillRect(64, afterT + 14, W - 128, 1);
  const [c1, c2] = splitTwoColumns(sub || "Если в первом кадре нет лица, движения или вопроса, зритель листает дальше.");
  ctx.font = '400 27px "PT Serif", Georgia, serif';
  ctx.fillStyle = "#2D2722";
  const colW = (W - 168) / 2;
  drawLines(ctx, wrapText(ctx, c1, colW, 7), 64, afterT + 60, 40);
  if (c2) drawLines(ctx, wrapText(ctx, c2, colW, 7), 64 + colW + 40, afterT + 60, 40);
}

function drawDarkCinema(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Почему твой рилс не цепляет").toUpperCase();
  const sub = clean(s.subtitle);
  ctx.fillStyle = "#070707";
  ctx.fillRect(0, 0, W, H);
  if (bg) {
    ctx.save();
    ctx.globalAlpha = kind === "cta" ? 0.3 : 0.72;
    drawCoverImage(ctx, bg, 0, 0, W, H);
    ctx.restore();
  }
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "rgba(0,0,0,0.68)");
  g.addColorStop(0.4, "rgba(0,0,0,0.28)");
  g.addColorStop(0.8, "rgba(0,0,0,0.92)");
  g.addColorStop(1, "#070707");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (kind === "cover") {
    ctx.fillStyle = "#E8262D";
    ctx.beginPath();
    ctx.arc(74, 88, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.textAlign = "left";
    ctx.fillText("REC", 94, 96);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.textAlign = "right";
    ctx.fillText("00:00:03:12", W - 64, 96);

    ctx.textAlign = "left";
    ctx.font = '700 100px "Roboto Condensed", "Inter", sans-serif';
    const lines = wrapText(ctx, title, W - 128, 4);
    const yStart = H - 180 - lines.length * 102;
    ctx.fillStyle = "#FFFFFF";
    drawLines(ctx, lines, 64, yStart, 102);
    ctx.font = '400 22px "IBM Plex Mono", monospace';
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fillText("xReels. ORIGINAL", 64, H - 68);
    ctx.textAlign = "right";
    ctx.fillText("ЛИСТАЙ ->", W - 64, H - 68);
    return;
  }

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.textAlign = "center";
    ctx.font = '400 24px "IBM Plex Mono", monospace';
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fillText("ФИНАЛЬНЫЙ КАДР", W / 2, 130);
    ctx.font = '700 80px "Roboto Condensed", "Inter", sans-serif';
    ctx.fillStyle = "#FFFFFF";
    const lines = wrapText(ctx, title, W - 128, 3);
    const yEnd = drawLines(ctx, lines, W / 2, 340, 86);
    ctx.fillStyle = "#E8262D";
    ctx.fillRect(64, yEnd + 36, W - 128, 220);
    ctx.font = '700 154px "Roboto Condensed", "Inter", sans-serif';
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(keyword, W / 2, yEnd + 196);
    ctx.font = '400 32px "Inter", sans-serif';
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    drawLines(ctx, wrapText(ctx, instruction, W - 160, 2), W / 2, yEnd + 320, 44);
    ctx.textAlign = "left";
    return;
  }

  const variant = resolveContentVariant(s, index);
  if (variant === 1) {
    // Контактный лист из 3 кадров
    ctx.fillStyle = "#0B0B0C";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "left";
    ctx.font = '700 64px "Roboto Condensed", "Inter", sans-serif';
    ctx.fillStyle = "#FFFFFF";
    drawLines(ctx, wrapText(ctx, title, 660, 2), 56, 120, 68);
    ctx.font = '400 20px "IBM Plex Mono", monospace';
    ctx.fillStyle = "#E8262D";
    ctx.textAlign = "right";
    ctx.fillText("КОНТАКТНЫЙ ЛИСТ", W - 56, 98);
    ctx.fillStyle = "#18181A";
    ctx.fillRect(56, 280, W - 112, 760);
    const bullets = extractSlideBullets(s, 3);
    const caps = [bullets[0] || "Лицо крупно", bullets[1] || "Движение в кадре", bullets[2] || "Резкий поворот"];
    const fw = (W - 112 - 72) / 3;
    for (let i = 0; i < 3; i++) {
      const fx = 74 + i * (fw + 18);
      ctx.fillStyle = "#111";
      ctx.fillRect(fx, 330, fw, 660);
      if (bg) drawCoverImage(ctx, bg, fx, 330, fw, 660);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(fx, 330, fw, 660);
      ctx.strokeStyle = i === 0 ? "#E8262D" : "rgba(255,255,255,0.2)";
      ctx.lineWidth = i === 0 ? 4 : 1;
      ctx.strokeRect(fx, 330, fw, 660);
      ctx.textAlign = "left";
      ctx.font = '400 18px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#E8262D";
      ctx.fillText(String(12 + i) + "A", fx + 18, 880);
      ctx.font = '700 28px "Roboto Condensed", "Inter", sans-serif';
      ctx.fillStyle = "#FFFFFF";
      drawLines(ctx, wrapText(ctx, caps[i]!.toUpperCase(), fw - 36, 2), fx + 18, 920, 34);
    }
    return;
  }

  ctx.textAlign = "left";
  ctx.font = '400 24px "IBM Plex Mono", monospace';
  ctx.fillStyle = "#E8262D";
  ctx.fillText("КАДР " + pad2(index + 1), 64, 110);
  ctx.font = '700 230px "Roboto Condensed", "Inter", sans-serif';
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.textAlign = "right";
  ctx.fillText(pad2(index), W - 64, 290);
  ctx.textAlign = "left";
  ctx.font = '700 88px "Roboto Condensed", "Inter", sans-serif';
  ctx.fillStyle = "#FFFFFF";
  const lines = wrapText(ctx, title, W - 128, 3);
  const yEnd = drawLines(ctx, lines, 64, 780, 92);
  if (sub) {
    ctx.font = '400 32px "Inter", sans-serif';
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    drawLines(ctx, wrapText(ctx, sub, W - 128, 4), 64, yEnd + 36, 44);
  }
}

function drawIphoneNotes(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Как перестать терять зрителя на 2-й секунде");
  const sub = clean(s.subtitle);
  const bullets = extractSlideBullets(s, 5);

  ctx.fillStyle = kind === "cta" ? "#DCDCE0" : "#FFFFFF";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "left";
  ctx.font = '700 28px "Inter", sans-serif';
  ctx.fillStyle = "#1C1C1E";
  ctx.fillText("9:41", 68, 56);
  ctx.font = '600 34px "Inter", sans-serif';
  ctx.fillStyle = "#D99E00";
  ctx.fillText("< Заметки", 56, 128);
  ctx.textAlign = "right";
  ctx.fillText("Готово", W - 56, 128);
  ctx.textAlign = "center";
  ctx.font = '400 22px "Inter", sans-serif';
  ctx.fillStyle = "#8E8E93";
  ctx.fillText("26 декабря 2026 г., 09:41", W / 2, 174);
  ctx.textAlign = "left";

  ctx.font = '800 58px "Inter", sans-serif';
  ctx.fillStyle = "#1C1C1E";
  const yAfterTitle = drawLines(ctx, wrapText(ctx, title, W - 128, 3), 64, 260, 68);

  if (kind === "cover") {
    ctx.font = '400 34px "Inter", sans-serif';
    ctx.fillStyle = "#3A3A3C";
    const yAfterSub = drawLines(ctx, wrapText(ctx, sub || "Дело в первой фразе и первом кадре.", W - 128, 3), 64, yAfterTitle + 26, 48);
    ctx.fillStyle = "#FDF6DC";
    rr(ctx, 64, yAfterSub + 36, W - 128, 86, 22);
    ctx.fill();
    ctx.font = '700 28px "Inter", sans-serif';
    ctx.fillStyle = "#1C1C1E";
    ctx.fillText("Папка «Идеи для рилсов»", 92, yAfterSub + 88);
    ctx.font = '400 24px "Inter", sans-serif';
    ctx.fillStyle = "#8E8E93";
    ctx.fillText("xReels. · личные заметки", 64, H - 64);
    return;
  }

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.font = '400 34px "Inter", sans-serif';
    ctx.fillStyle = "#2C2C2E";
    const yInst = drawLines(ctx, wrapText(ctx, instruction, W - 128, 3), 64, yAfterTitle + 26, 46);
    ctx.save();
    ctx.translate(64, yInst + 36);
    ctx.rotate(-0.035);
    ctx.fillStyle = "#E8B800";
    rr(ctx, 0, 0, 460, 154, 28);
    ctx.fill();
    ctx.font = '800 104px "Inter", sans-serif';
    ctx.fillStyle = "#1C1C1E";
    ctx.fillText(keyword, 44, 114);
    ctx.restore();
    ctx.fillStyle = "#FFFFFF";
    rr(ctx, 56, H - 300, W - 112, 240, 36);
    ctx.fill();
    ctx.font = '700 30px "Inter", sans-serif';
    ctx.fillStyle = "#1C1C1E";
    ctx.fillText("Поделиться заметкой", 94, H - 240);
    return;
  }

  const variant = resolveContentVariant(s, index);
  const items = bullets.length >= 2 ? bullets.slice(0, 5) : ["Лицо или движение в первом кадре", "Одна мысль на слайд", "Текст читается без звука", "В конце понятный следующий шаг"];
  let cy = yAfterTitle + 36;
  if (variant === 1) {
    items.slice(0, 3).forEach((item, idx) => {
      ctx.font = '800 34px "Inter", sans-serif';
      ctx.fillStyle = "#D99E00";
      ctx.fillText(String(idx + 1) + ".", 64, cy);
      ctx.font = '400 32px "Inter", sans-serif';
      ctx.fillStyle = "#1C1C1E";
      cy = drawLines(ctx, wrapText(ctx, item, W - 180, 2), 116, cy, 42) + 18;
    });
    if (bg) {
      ctx.save();
      rr(ctx, 64, H - 410, W - 128, 340, 28);
      ctx.clip();
      drawCoverImage(ctx, bg, 64, H - 410, W - 128, 340);
      ctx.restore();
    }
    return;
  }

  items.forEach((item, idx) => {
    const checked = idx < Math.ceil(items.length / 2);
    ctx.beginPath();
    ctx.arc(86, cy - 10, 20, 0, Math.PI * 2);
    if (checked) {
      ctx.fillStyle = "#E0A800";
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = '800 22px "Inter", sans-serif';
      ctx.fillText("✓", 78, cy - 2);
    } else {
      ctx.strokeStyle = "#E0A800";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.font = '400 32px "Inter", sans-serif';
    ctx.fillStyle = checked ? "#8E8E93" : "#1C1C1E";
    cy = drawLines(ctx, wrapText(ctx, item, W - 190, 2), 128, cy, 42) + 22;
  });
  ctx.fillStyle = "#FFF0A8";
  rr(ctx, 64, H - 150, W - 128, 86, 12);
  ctx.fill();
  ctx.font = '600 28px "Inter", sans-serif';
  ctx.fillStyle = "#1C1C1E";
  ctx.fillText("Если хотя бы один пункт пустой - зритель уйдёт", 86, H - 96);
}

function drawNewspaper(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Рилсы стали скучными. Вот почему").toUpperCase();
  const sub = clean(s.subtitle);
  ctx.fillStyle = "#E9E2D2";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#1A1A1A";

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.fillStyle = "#F3EEE1";
    ctx.fillRect(56, 56, W - 112, H - 112);
    ctx.strokeStyle = "#1A1A1A";
    ctx.lineWidth = 5;
    ctx.strokeRect(56, 56, W - 112, H - 112);
    ctx.lineWidth = 2;
    ctx.strokeRect(72, 72, W - 144, H - 144);
    ctx.textAlign = "center";
    ctx.font = '700 24px "Inter", sans-serif';
    ctx.fillStyle = "#575248";
    ctx.fillText("· · · ВЫРЕЖИ И СОХРАНИ · · ·", W / 2, 150);
    ctx.font = '700 88px "Roboto Condensed", "Inter", sans-serif';
    ctx.fillStyle = "#1A1A1A";
    drawLines(ctx, wrapText(ctx, title, W - 220, 2), W / 2, 270, 92);
    ctx.setLineDash([12, 8]);
    ctx.lineWidth = 4;
    ctx.strokeRect(120, 500, W - 240, 340);
    ctx.setLineDash([]);
    ctx.font = 'italic 400 32px "PT Serif", Georgia, serif';
    ctx.fillText("Напиши в комментариях кодовое слово", W / 2, 580);
    ctx.font = '800 172px "Inter", sans-serif';
    ctx.fillText(keyword, W / 2, 768);
    ctx.font = '400 34px "PT Serif", Georgia, serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 240, 2), W / 2, 960, 46);
    ctx.textAlign = "left";
    return;
  }

  ctx.textAlign = "center";
  ctx.fillRect(52, 48, W - 104, 3);
  ctx.font = '700 80px "PT Serif", Georgia, serif';
  ctx.fillText("XREELS TIMES", W / 2, 146);
  ctx.fillRect(52, 166, W - 104, 3);
  ctx.textAlign = "left";

  if (kind === "cover") {
    ctx.font = '700 86px "Roboto Condensed", "Inter", sans-serif';
    ctx.textAlign = "center";
    const lines = wrapText(ctx, title, W - 120, 3);
    lines.forEach((l, i) => {
      const y = 278 + i * 94;
      if (i === 1) {
        const mw = ctx.measureText(l).width + 48;
        ctx.fillStyle = "#1A1A1A";
        ctx.fillRect(W / 2 - mw / 2, y - 74, mw, 88);
        ctx.fillStyle = "#E9E2D2";
      } else {
        ctx.fillStyle = "#1A1A1A";
      }
      ctx.fillText(l, W / 2, y);
    });
    ctx.fillStyle = "#1A1A1A";
    ctx.textAlign = "left";
    ctx.fillStyle = "#262626";
    ctx.fillRect(52, 760, 560, 480);
    if (bg) drawCoverImage(ctx, bg, 52, 760, 560, 480, true);
    ctx.fillStyle = "#1A1A1A";
    ctx.fillRect(640, 760, 2, 480);
    ctx.font = '800 24px "Inter", sans-serif';
    ctx.fillText("В НОМЕРЕ", 664, 796);
    ctx.font = '400 24px "PT Serif", Georgia, serif';
    drawLines(ctx, wrapText(ctx, sub || "Почему одинаковые слайды усыпляют зрителя и как это исправить.", 350, 9), 664, 844, 36);
    return;
  }

  const variant = resolveContentVariant(s, index);
  if (variant === 1) {
    const cmp = extractCompareBlock(s, "МИФ", "ФАКТ");
    ctx.fillStyle = "#F6F2E8";
    ctx.fillRect(72, 210, W - 144, H - 290);
    ctx.font = '700 72px "Roboto Condensed", "Inter", sans-serif';
    ctx.fillStyle = "#1A1A1A";
    drawLines(ctx, wrapText(ctx, title, W - 220, 2), 116, 320, 78);
    ctx.fillRect(116, 430, W - 232, 3);
    ctx.fillRect(116, 470, 120, 42);
    ctx.fillStyle = "#F6F2E8";
    ctx.font = '800 24px "Inter", sans-serif';
    ctx.fillText(cmp.leftLabel.toUpperCase(), 132, 500);
    ctx.fillStyle = "#1A1A1A";
    ctx.strokeStyle = "#1A1A1A";
    ctx.lineWidth = 3;
    ctx.strokeRect(560, 470, 130, 42);
    ctx.fillText(cmp.rightLabel.toUpperCase(), 576, 500);
    ctx.font = '400 28px "PT Serif", Georgia, serif';
    drawLines(ctx, wrapText(ctx, cmp.leftItems.join(" "), 400, 6), 116, 560, 40);
    drawLines(ctx, wrapText(ctx, cmp.rightItems.join(" "), 400, 6), 560, 560, 40);
    return;
  }

  ctx.font = '700 78px "Roboto Condensed", "Inter", sans-serif';
  drawLines(ctx, wrapText(ctx, title, W - 112, 3), 56, 280, 82);
  const [c1, c2] = splitTwoColumns(sub || "Ритм держит чередование: фото, крупная цитата, список, цифра.");
  ctx.font = '400 28px "PT Serif", Georgia, serif';
  const cw = (W - 152) / 2;
  drawLines(ctx, wrapText(ctx, c1, cw, 8), 56, 580, 42);
  if (c2) drawLines(ctx, wrapText(ctx, c2, cw, 8), 96 + cw, 580, 42);
}

function drawSwissPoster(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "5 ошибок в рилсах").toUpperCase();
  const sub = clean(s.subtitle);
  const variant = resolveContentVariant(s, index);
  const isRed = kind === "content" && variant === 0;
  const isDark = kind === "cta";
  const bgCol = isDark ? "#111111" : isRed ? "#E63329" : "#F1F0EC";
  const fgCol = isDark || isRed ? "#FFFFFF" : "#111111";

  ctx.fillStyle = bgCol;
  ctx.fillRect(0, 0, W, H);
  // Сетка 180px
  ctx.strokeStyle = isDark || isRed ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)";
  ctx.lineWidth = 1;
  for (let x = 180; x < W; x += 180) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 180; y < H; y += 180) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  ctx.fillStyle = fgCol;
  ctx.fillRect(58, 48, W - 116, 3);
  ctx.font = '800 22px "Inter", sans-serif';
  ctx.textAlign = "left";
  ctx.fillText("XREELS.", 58, 84);
  ctx.textAlign = "right";
  ctx.fillText(pad2(index + 1) + " / " + pad2(doc.slides.length), W - 58, 84);
  ctx.textAlign = "left";

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.font = '800 72px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, title, W - 116, 3), 58, 220, 78);
    ctx.font = '800 220px "Inter", sans-serif';
    ctx.fillStyle = "#E63329";
    ctx.fillText(keyword, 58, 790);
    ctx.font = '400 30px "Inter", sans-serif';
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    drawLines(ctx, wrapText(ctx, instruction, 640, 3), 58, 1080, 42);
    return;
  }

  if (isRed) {
    ctx.font = '800 260px "Inter", sans-serif';
    ctx.fillText(s.bigNum || pad2(index), 58, 420);
    ctx.font = '800 78px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, title + " ->", W - 116, 3), 58, 620, 82);
    if (sub) {
      ctx.font = '400 32px "Inter", sans-serif';
      drawLines(ctx, wrapText(ctx, sub, 760, 4), 58, 980, 44);
    }
    return;
  }

  if (kind === "cover") {
    ctx.font = '800 96px "Inter", sans-serif';
    const lines = wrapText(ctx, title, W - 116, 5);
    lines.forEach((l, i) => {
      ctx.fillStyle = i === lines.length - 1 ? "#E63329" : "#111111";
      ctx.fillText(l, 58, 250 + i * 98);
    });
    ctx.fillStyle = "#111111";
    ctx.font = '400 30px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, sub || "Разбор по пунктам. Проверь себя на каждом слайде.", 640, 3), 58, 1080, 42);
    ctx.fillStyle = "#E63329";
    ctx.fillRect(0, H - 18, W, 18);
    return;
  }

  // Вариант 1: светлый швейцарский слайд с цифрой справа и сравнением
  ctx.fillStyle = "#E63329";
  ctx.font = '800 210px "Inter", sans-serif';
  ctx.textAlign = "right";
  ctx.fillText(s.bigNum || pad2(index), W - 58, 330);
  ctx.textAlign = "left";
  ctx.fillStyle = "#111111";
  ctx.font = '800 76px "Inter", sans-serif';
  drawLines(ctx, wrapText(ctx, title, W - 116, 3), 58, 560, 80);
  const cmp = extractCompareBlock(s, "× ТАК НЕ НАДО", "✓ ТАК ЛУЧШЕ");
  ctx.fillRect(58, 920, W - 116, 3);
  ctx.font = '800 22px "Inter", sans-serif';
  ctx.fillStyle = "#E63329";
  ctx.fillText(cmp.leftLabel.toUpperCase(), 58, 964);
  ctx.fillStyle = "#111111";
  ctx.fillText(cmp.rightLabel.toUpperCase(), 560, 964);
  ctx.font = '400 26px "Inter", sans-serif';
  drawLines(ctx, wrapText(ctx, cmp.leftItems.join(" "), 450, 4), 58, 1008, 36);
  drawLines(ctx, wrapText(ctx, cmp.rightItems.join(" "), 450, 4), 560, 1008, 36);
}

function drawSeamless(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Один путь. Четыре шага.");
  const sub = clean(s.subtitle);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#F8F1E4");
  g.addColorStop(1, "#F6D3BE");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Холм и сквозная дорога через стыки
  const yPts = [0.84, 0.78, 0.85, 0.74, 0.81, 0.76];
  const yIn = H * yPts[index % yPts.length]!;
  const yOut = H * yPts[(index + 1) % yPts.length]!;
  const yMid = (yIn + yOut) / 2 + (index % 2 === 0 ? -46 : 46);
  ctx.fillStyle = "rgba(229,193,155,0.75)";
  ctx.beginPath();
  ctx.moveTo(0, H * 0.64);
  ctx.quadraticCurveTo(W * 0.5, H * 0.58, W, H * 0.64);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#231E1B";
  ctx.lineWidth = 86;
  ctx.beginPath();
  ctx.moveTo(-20, yIn);
  ctx.quadraticCurveTo(W * 0.5, yMid, W + 20, yOut);
  ctx.stroke();
  ctx.strokeStyle = "#FFF8EE";
  ctx.lineWidth = 6;
  ctx.setLineDash([28, 24]);
  ctx.beginPath();
  ctx.moveTo(-20, yIn);
  ctx.quadraticCurveTo(W * 0.5, yMid, W + 20, yOut);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = "left";
  ctx.fillStyle = "#D65A31";
  ctx.font = '800 22px "Inter", sans-serif';
  ctx.fillText(kind === "cover" ? "ОТ ИДЕИ ДО ПУБЛИКАЦИИ" : kind === "cta" ? "ФИНИШ" : "ШАГ " + pad2(index), 64, 156);

  ctx.fillStyle = "#1D1A17";
  ctx.font = '800 84px "Inter", sans-serif';
  const yEnd = drawLines(ctx, wrapText(ctx, title, W - 128, 3), 64, 246, 88);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.fillStyle = "#141210";
    rr(ctx, 64, yEnd + 42, W - 128, 430, 36);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = '400 30px "Inter", sans-serif';
    ctx.fillText("Напиши в комментариях", 112, yEnd + 112);
    ctx.fillStyle = "#FFB057";
    ctx.font = '800 156px "Inter", sans-serif';
    ctx.fillText(keyword, 112, yEnd + 286);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = '400 30px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 220, 2), 112, yEnd + 360, 40);
    return;
  }

  if (sub) {
    ctx.font = '400 32px "Inter", sans-serif';
    ctx.fillStyle = "#4B3F35";
    drawLines(ctx, wrapText(ctx, sub, 760, 3), 64, yEnd + 36, 44);
  }
  if (bg) {
    ctx.save();
    ctx.translate(W - 460, H - 510);
    ctx.rotate(index % 2 === 0 ? 0.05 : -0.05);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, 390, 320);
    drawCoverImage(ctx, bg, 14, 14, 362, 292);
    ctx.restore();
  }
}

function strokeCrimsonRope(ctx: CanvasRenderingContext2D, drawPath: () => void) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.save();
  ctx.translate(0, 12);
  ctx.strokeStyle = "rgba(68,28,27,0.24)";
  ctx.lineWidth = 28;
  ctx.beginPath();
  drawPath();
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = "#5A0203";
  ctx.lineWidth = 26;
  ctx.beginPath();
  drawPath();
  ctx.stroke();

  ctx.strokeStyle = "#A4141B";
  ctx.lineWidth = 20;
  ctx.beginPath();
  drawPath();
  ctx.stroke();

  ctx.strokeStyle = "#C9262D";
  ctx.lineWidth = 12;
  ctx.setLineDash([10, 16]);
  ctx.beginPath();
  drawPath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawSeamlessRibbon(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "СИСТЕМА, А НЕ ХАОС").toUpperCase();
  const sub = clean(s.subtitle);
  const brandMark = clean(s.username, "xReels.");
  const seamRatios = [0.548, 0.548, 0.534, 0.548, 0.534, 0.548];
  const yIn = Math.round(H * seamRatios[index % seamRatios.length]!);
  const yOut = Math.round(H * seamRatios[(index + 1) % seamRatios.length]!);

  // Тёплый студийный фон #D3C6C0 с симметричной радиальной виньеткой
  const rg = ctx.createRadialGradient(W * 0.5, H * 0.48, 60, W * 0.5, H * 0.48, W * 0.78);
  rg.addColorStop(0, "#D9CFCA");
  rg.addColorStop(0.66, "#D3C6C0");
  rg.addColorStop(1, "#CFC1BA");
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  // Верхний колонтитул
  ctx.textAlign = "left";
  ctx.fillStyle = "#441C1B";
  ctx.font = '400 25px "Onest", "Inter", sans-serif';
  ctx.fillText(brandMark, 72, 86);
  ctx.textAlign = "right";
  ctx.fillStyle = "#7B4A48";
  ctx.font = '400 20px "Onest", "Inter", sans-serif';
  ctx.fillText(kind === "cover" ? clean(doc.label, "СИСТЕМА КОНТЕНТА").toUpperCase() : kind === "cta" ? "ФИНАЛ" : pad2(index + 1) + " / " + pad2(doc.slides.length), W - 72, 84);

  if (kind === "cover") {
    ctx.textAlign = "right";
    ctx.fillStyle = "#5A2624";
    ctx.font = '300 76px "Onest", "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, title, W - 290, 4), W - 72, 232, 78);

    if (bg) {
      ctx.fillStyle = "#E8DFDA";
      rr(ctx, 64, Math.round(H * 0.44), 456, 580, 28);
      ctx.fill();
      ctx.save();
      rr(ctx, 76, Math.round(H * 0.44) + 12, 432, 556, 20);
      ctx.clip();
      drawCoverImage(ctx, bg, 76, Math.round(H * 0.44) + 12, 432, 556);
      ctx.restore();
    }

    strokeCrimsonRope(ctx, () => {
      ctx.moveTo(480, yOut + 18);
      ctx.bezierCurveTo(W * 0.62, yOut + 18, W * 0.78, yOut, W + 24, yOut);
    });

    if (sub) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#552728";
      ctx.font = '400 28px "Onest", "Inter", sans-serif';
      drawLines(ctx, wrapText(ctx, sub, 440, 4), W - 72, Math.round(H * 0.66), 38);
    }
    ctx.textAlign = "right";
    ctx.fillStyle = "#7B4A48";
    ctx.font = '600 20px "Onest", "Inter", sans-serif';
    ctx.fillText("ЛИСТАЙ ->", W - 72, H - 72);
    ctx.textAlign = "left";
    return;
  }

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.textAlign = "center";
    ctx.fillStyle = "#5A2624";
    ctx.font = '400 60px "Onest", "Inter", sans-serif';
    const yEnd = drawLines(ctx, wrapText(ctx, title, W - 144, 3), W / 2, 232, 66);
    if (sub) {
      ctx.fillStyle = "#552728";
      ctx.font = '400 27px "Onest", "Inter", sans-serif';
      drawLines(ctx, wrapText(ctx, sub, 760, 2), W / 2, yEnd + 28, 38);
    }

    const cx = W / 2;
    const cy = Math.round(Math.min(yIn - 36, H * 0.515));
    strokeCrimsonRope(ctx, () => {
      ctx.moveTo(-24, yIn);
      ctx.bezierCurveTo(W * 0.22, yIn, W * 0.34, cy, cx, cy);
    });
    strokeCrimsonRope(ctx, () => {
      ctx.moveTo(cx - 10, cy + 6);
      ctx.bezierCurveTo(cx - 46, cy + 62, cx - 98, cy + 98, cx - 122, cy + 144);
    });
    strokeCrimsonRope(ctx, () => {
      ctx.moveTo(cx + 10, cy + 6);
      ctx.bezierCurveTo(cx + 52, cy + 58, cx + 96, cy + 96, cx + 128, cy + 142);
    });
    strokeCrimsonRope(ctx, () => {
      ctx.moveTo(cx, cy);
      ctx.bezierCurveTo(cx - 64, cy - 108, cx - 196, cy - 86, cx - 168, cy + 4);
      ctx.bezierCurveTo(cx - 148, cy + 66, cx - 48, cy + 34, cx, cy);
    });
    strokeCrimsonRope(ctx, () => {
      ctx.moveTo(cx, cy);
      ctx.bezierCurveTo(cx + 64, cy - 108, cx + 196, cy - 86, cx + 168, cy + 4);
      ctx.bezierCurveTo(cx + 148, cy + 66, cx + 48, cy + 34, cx, cy);
    });
    ctx.fillStyle = "#A4141B";
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#5A2624";
    rr(ctx, 72, H - 456, W - 144, 384, 32);
    ctx.fill();
    ctx.fillStyle = "#E3D4CF";
    ctx.font = '400 21px "Onest", "Inter", sans-serif';
    ctx.fillText("НАПИШИ В КОММЕНТАРИЯХ", W / 2, H - 392);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 132px "Onest", "Inter", sans-serif';
    ctx.fillText(keyword, W / 2, H - 242);
    ctx.fillStyle = "#EAE0DC";
    ctx.font = '400 26px "Onest", "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 240, 2), W / 2, H - 164, 36);
    ctx.textAlign = "left";
    return;
  }

  // Внутренний слайд: сквозная верёвка + студийный кадр + подпись «X, А НЕ Y»
  strokeCrimsonRope(ctx, () => {
    ctx.moveTo(-24, yIn);
    ctx.bezierCurveTo(W * 0.32, yIn, W * 0.68, yOut, W + 24, yOut);
  });

  const variant = resolveContentVariant(s, index);
  if (variant === 1) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#5A2624";
    ctx.font = '400 52px "Onest", "Inter", sans-serif';
    const yEnd = drawLines(ctx, wrapText(ctx, title, W - 144, 3), 72, 210, 58);
    if (sub) {
      ctx.fillStyle = "#552728";
      ctx.font = '400 29px "Onest", "Inter", sans-serif';
      drawLines(ctx, wrapText(ctx, sub, W - 160, 4), 72, yEnd + 28, 40);
    }
    if (bg) {
      const topY = Math.round(H * 0.61);
      const boxH = H - topY - 72;
      ctx.fillStyle = "#E8DFDA";
      rr(ctx, 72, topY, W - 144, boxH, 28);
      ctx.fill();
      ctx.save();
      rr(ctx, 84, topY + 12, W - 168, boxH - 24, 20);
      ctx.clip();
      drawCoverImage(ctx, bg, 84, topY + 12, W - 168, boxH - 24);
      ctx.restore();
    }
    return;
  }

  const cardW = 620;
  const cardH = Math.min(680, Math.round(H * 0.5));
  const cardLeft = Math.round((W - cardW) / 2);
  const cardTop = Math.round(H * 0.165);
  if (bg) {
    ctx.fillStyle = "#E8DFDA";
    rr(ctx, cardLeft, cardTop, cardW, cardH, 32);
    ctx.fill();
    ctx.save();
    rr(ctx, cardLeft + 12, cardTop + 12, cardW - 24, cardH - 24, 22);
    ctx.clip();
    drawCoverImage(ctx, bg, cardLeft + 12, cardTop + 12, cardW - 24, cardH - 24);
    ctx.restore();
    const yMid = Math.round(cardTop + cardH * 0.73);
    strokeCrimsonRope(ctx, () => {
      ctx.moveTo(cardLeft - 14, yMid - 10);
      ctx.quadraticCurveTo(W / 2, yMid + 14, cardLeft + cardW + 14, yMid - 14);
    });
  }

  ctx.textAlign = "center";
  const parts = splitContrastFormula(title);
  ctx.fillStyle = parts ? "#5A2624" : "#552728";
  ctx.font = '600 42px "Onest", "Inter", sans-serif';
  const yCaptionEnd = drawLines(ctx, wrapText(ctx, title, W - 144, 3), W / 2, cardTop + cardH + 92, 50);
  if (sub) {
    ctx.fillStyle = "#6E4443";
    ctx.font = '400 25px "Onest", "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, sub, 820, 2), W / 2, yCaptionEnd + 22, 34);
  }
  ctx.textAlign = "left";
}

function drawScrapbook(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Мой маленький дневник рилсов");
  const sub = clean(s.subtitle);
  ctx.fillStyle = "#EFE3CF";
  ctx.fillRect(0, 0, W, H);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.fillStyle = "#FAF6ED";
    ctx.fillRect(88, 170, W - 176, H - 320);
    ctx.textAlign = "center";
    ctx.fillStyle = "#2D211A";
    ctx.font = '400 68px "Bad Script", cursive, serif';
    const yEnd = drawLines(ctx, wrapText(ctx, title, W - 280, 3), W / 2, 320, 78);
    ctx.fillStyle = "#D44D38";
    ctx.fillRect(W / 2 - 220, yEnd + 36, 440, 170);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '400 128px "Bad Script", cursive, serif';
    ctx.fillText(keyword, W / 2, yEnd + 160);
    ctx.fillStyle = "#3A2C22";
    ctx.font = '400 30px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 280, 2), W / 2, yEnd + 280, 42);
    ctx.textAlign = "left";
    return;
  }

  // Полароид сверху
  ctx.save();
  ctx.translate(220, 96);
  ctx.rotate(index % 2 === 0 ? -0.05 : 0.04);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, 620, 500);
  if (bg) drawCoverImage(ctx, bg, 18, 18, 584, 410);
  else {
    ctx.fillStyle = "#D8C8B4";
    ctx.fillRect(18, 18, 584, 410);
  }
  ctx.restore();

  // Записка снизу
  ctx.fillStyle = "#FDFBF6";
  ctx.fillRect(68, 660, W - 136, 600);
  ctx.textAlign = "left";
  ctx.fillStyle = "#2D211A";
  ctx.font = '400 62px "Bad Script", cursive, serif';
  const yEnd = drawLines(ctx, wrapText(ctx, title, W - 220, 3), 116, 760, 74);
  if (sub) {
    ctx.font = '400 31px "Inter", sans-serif';
    ctx.fillStyle = "#3A2C22";
    drawLines(ctx, wrapText(ctx, sub, W - 220, 5), 116, yEnd + 36, 46);
  }
}

function drawBento(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Собери карусель как схему");
  const bullets = extractSlideBullets(s, 4);

  ctx.fillStyle = "#F3F1EA";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "left";
  ctx.fillStyle = "#14201B";
  ctx.font = '800 30px "Inter", sans-serif';
  ctx.fillText("xReels.", 56, 84);
  ctx.fillStyle = "#14201B";
  rr(ctx, W - 286, 52, 230, 48, 24);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 22px "Inter", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText(kind === "cover" ? "Схема" : kind === "cta" ? "Финал" : "Разбор", W - 171, 84);
  ctx.textAlign = "left";

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.fillStyle = "#D8F26A";
    rr(ctx, 56, 140, W - 112, 240, 44);
    ctx.fill();
    ctx.fillStyle = "#14201B";
    ctx.font = '800 60px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, title, W - 240, 2), 96, 232, 68);

    ctx.fillStyle = "#14201B";
    rr(ctx, 56, 412, W - 112, 790, 48);
    ctx.fill();
    ctx.fillStyle = "#D8F26A";
    ctx.font = '700 32px "Inter", sans-serif';
    ctx.fillText("Напиши в комментариях", 110, 500);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '800 184px "Inter", sans-serif';
    ctx.fillText(keyword, 110, 740);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = '400 32px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 240, 3), 110, 860, 46);
    return;
  }

  ctx.fillStyle = "#14201B";
  ctx.font = '800 72px "Inter", sans-serif';
  const yAfterTitle = drawLines(ctx, wrapText(ctx, title, W - 112, 3), 56, 210, 80);

  if (kind === "cover") {
    const cards = [
      { n: "01", t: bullets[0] || "Обложка с хуком", bg: "#D8F26A", fg: "#14201B" },
      { n: "02", t: bullets[1] || "Одна мысль на слайд", bg: "#14201B", fg: "#FFFFFF" },
      { n: "03", t: bullets[2] || "Ритм и акценты", bg: "#FFFFFF", fg: "#14201B" },
      { n: "04", t: bullets[3] || "Финал с кодовым словом", bg: "#1F6B4A", fg: "#FFFFFF" },
    ];
    const cw = (W - 136) / 2;
    const ch = 260;
    const topY = Math.max(yAfterTitle + 40, 680);
    cards.forEach((c, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 56 + col * (cw + 24);
      const y = topY + row * (ch + 24);
      ctx.fillStyle = c.bg;
      rr(ctx, x, y, cw, ch, 40);
      ctx.fill();
      ctx.fillStyle = c.fg;
      ctx.font = '800 40px "Inter", sans-serif';
      ctx.fillText(c.n, x + 32, y + 66);
      ctx.font = '700 28px "Inter", sans-serif';
      drawLines(ctx, wrapText(ctx, c.t, cw - 120, 3), x + 104, y + 62, 36);
    });
    return;
  }

  const variant = resolveContentVariant(s, index);
  if (variant === 0) {
    const cmp = extractCompareBlock(s, "До", "После");
    const cw = (W - 140) / 2;
    const y0 = Math.max(yAfterTitle + 36, 420);
    ctx.fillStyle = "#FFFFFF";
    rr(ctx, 56, y0, cw, H - y0 - 64, 44);
    ctx.fill();
    ctx.fillStyle = "#1F6B4A";
    rr(ctx, 84 + cw, y0, cw, H - y0 - 64, 44);
    ctx.fill();
    ctx.fillStyle = "#14201B";
    ctx.font = '800 28px "Inter", sans-serif';
    ctx.fillText(cmp.leftLabel, 92, y0 + 68);
    ctx.font = '400 28px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, cmp.leftItems.join(" · "), cw - 72, 8), 92, y0 + 130, 42);
    ctx.fillStyle = "#D8F26A";
    ctx.font = '800 28px "Inter", sans-serif';
    ctx.fillText(cmp.rightLabel, 120 + cw, y0 + 68);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '400 28px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, cmp.rightItems.join(" · "), cw - 72, 8), 120 + cw, y0 + 130, 42);
    return;
  }

  const checks = bullets.length >= 2 ? bullets.slice(0, 4) : ["Заголовок читается за 1 секунду", "Одна мысль на слайд", "Чередование композиций", "Понятный финал"];
  const y0 = Math.max(yAfterTitle + 30, 400);
  ctx.fillStyle = "#FFFFFF";
  rr(ctx, 56, y0, W - 112, 460, 40);
  ctx.fill();
  checks.forEach((it, idx) => {
    const cy = y0 + 78 + idx * 98;
    ctx.fillStyle = "#1F6B4A";
    rr(ctx, 92, cy - 30, 40, 40, 12);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '800 22px "Inter", sans-serif';
    ctx.fillText("✓", 103, cy - 2);
    ctx.fillStyle = "#14201B";
    ctx.font = '600 30px "Inter", sans-serif';
    ctx.fillText(it.slice(0, 46), 152, cy);
  });
  ctx.fillStyle = "#D8F26A";
  rr(ctx, 56, y0 + 492, W - 112, 300, 40);
  ctx.fill();
  ctx.fillStyle = "#14201B";
  ctx.font = '800 22px "Inter", sans-serif';
  ctx.fillText("ПОРЯДОК СБОРКИ", 92, y0 + 546);
  ctx.font = '700 28px "Inter", sans-serif';
  ctx.fillText("1. Хук  ->  2. Польза  ->  3. Пример  ->  4. Призыв", 92, y0 + 626);
}

export function drawPresetSlide(
  ctx: CanvasRenderingContext2D,
  preset: CarouselPresetId,
  doc: CarouselDoc,
  index: number,
  bg?: SlideBg | null,
): void {
  ctx.save();
  ctx.textBaseline = "alphabetic";
  switch (preset) {
    case "editorial":
      drawEditorial(ctx, doc, index, bg);
      break;
    case "dark-cinema":
      drawDarkCinema(ctx, doc, index, bg);
      break;
    case "iphone-notes":
      drawIphoneNotes(ctx, doc, index, bg);
      break;
    case "newspaper":
      drawNewspaper(ctx, doc, index, bg);
      break;
    case "swiss-poster":
      drawSwissPoster(ctx, doc, index);
      break;
    case "seamless":
      drawSeamless(ctx, doc, index, bg);
      break;
    case "seamless-ribbon":
      drawSeamlessRibbon(ctx, doc, index, bg);
      break;
    case "scrapbook":
      drawScrapbook(ctx, doc, index, bg);
      break;
    case "bento":
      drawBento(ctx, doc, index);
      break;
    case "retro-os":
      drawRetroOs(ctx, doc, index, bg);
      break;
    case "cutout-collage":
      drawCutoutCollage(ctx, doc, index, bg);
      break;
    case "cyber-hud":
      drawCyberHud(ctx, doc, index, bg);
      break;
    case "comic":
      drawComic(ctx, doc, index, bg);
      break;
    case "investigation-board":
      drawInvestigationBoard(ctx, doc, index, bg);
      break;
    case "boarding-pass":
      drawBoardingPass(ctx, doc, index, bg);
      break;
    case "messenger":
      drawMessenger(ctx, doc, index);
      break;
    case "rpg-hero":
      drawRpgHero(ctx, doc, index, bg);
      break;
  }
  ctx.restore();
}

/** Высота слайда для следующего рисования: 1440 (3:4), 1350 (4:5) или 1080 (1:1). */
export function setPresetSlideHeight(height: number): void {
  H = height;
}
