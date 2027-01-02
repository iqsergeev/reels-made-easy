/**
 * Клиентский Canvas 2D рендер для шаблонов каруселей №09-№16 (1080x1350, 4:5).
 */
import type { CarouselDoc } from "./carousel";
import { sanitizeDashes } from "./hook-text";
import {
  extractCompareBlock,
  extractCtaKeyword,
  extractSlideBullets,
  pad2,
  resolveContentVariant,
  resolveSlideKind,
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

function drawCoverImage(ctx: CanvasRenderingContext2D, img: SlideBg, x: number, y: number, w: number, h: number) {
  if (!img || img.width <= 0 || img.height <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k;
  const dh = img.height * k;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 5): string[] {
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

export function drawRetroOs(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Твоя карусель скучная?");
  const sub = clean(s.subtitle);
  const page = pad2(index + 1);

  ctx.fillStyle = "#008080";
  ctx.fillRect(0, 0, W, H);

  // Главное окно Win95
  ctx.fillStyle = "#C0C0C0";
  ctx.fillRect(64, 70, W - 128, H - 180);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 4;
  ctx.strokeRect(64, 70, W - 128, H - 180);
  ctx.fillStyle = "#000080";
  ctx.fillRect(72, 78, W - 144, 54);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.fillText(kind === "cta" ? "Готово - OKI.txt" : "xreels.exe - Слайд " + page, 92, 114);

  // Внутренняя область
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(88, 152, W - 176, H - 284);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.textAlign = "center";
    ctx.fillStyle = "#111111";
    ctx.font = '400 34px "Press Start 2P", monospace';
    drawLines(ctx, wrapText(ctx, title, W - 260, 3), W / 2, 300, 52);
    ctx.fillStyle = "#000080";
    ctx.font = '400 92px "Press Start 2P", monospace';
    ctx.fillText(keyword, W / 2, 650);
    ctx.fillStyle = "#222222";
    ctx.font = '400 26px "IBM Plex Mono", monospace';
    drawLines(ctx, wrapText(ctx, instruction, W - 260, 3), W / 2, 770, 40);
    ctx.textAlign = "left";
  } else if (kind === "cover") {
    ctx.fillStyle = "#111111";
    ctx.font = '400 40px "Press Start 2P", monospace';
    const yEnd = drawLines(ctx, wrapText(ctx, title, W - 250, 4), 124, 260, 62);
    ctx.fillStyle = "#222222";
    ctx.font = '400 26px "IBM Plex Mono", monospace';
    drawLines(ctx, wrapText(ctx, sub, W - 250, 4), 124, yEnd + 34, 40);
    if (bg) drawCoverImage(ctx, bg, 124, 720, W - 248, 360);
  } else {
    const bullets = extractSlideBullets(s, 4);
    ctx.fillStyle = "#111111";
    ctx.font = '400 32px "Press Start 2P", monospace';
    let y = drawLines(ctx, wrapText(ctx, title, W - 250, 3), 124, 250, 52) + 34;
    bullets.forEach((b, i) => {
      ctx.fillStyle = i === 1 ? "#000080" : "#F2F2F2";
      ctx.fillRect(124, y, W - 248, 112);
      ctx.fillStyle = i === 1 ? "#FFFFFF" : "#111111";
      ctx.font = '700 26px "IBM Plex Mono", monospace';
      drawLines(ctx, wrapText(ctx, pad2(i + 1) + "  " + b, W - 290, 2), 148, y + 48, 36);
      y += 132;
    });
  }

  // Панель задач снизу
  ctx.fillStyle = "#C0C0C0";
  ctx.fillRect(0, H - 64, W, 64);
  ctx.fillStyle = "#111111";
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillText("Пуск   |   xreels.exe", 24, H - 24);
}

export function drawCutoutCollage(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Как сделать карусель, которую сохраняют");
  const sub = clean(s.subtitle);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.fillStyle = "#FF3B9A";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#F4EFE6";
    ctx.fillRect(80, 260, W - 160, 580);
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 6;
    ctx.strokeRect(80, 260, W - 160, 580);
    ctx.textAlign = "center";
    ctx.fillStyle = "#111111";
    ctx.font = '800 32px "Inter", sans-serif';
    ctx.fillText("Напиши в комментариях", W / 2, 360);
    ctx.fillStyle = "#FF2E88";
    ctx.font = '400 148px "Russo One", sans-serif';
    ctx.fillText(keyword, W / 2, 580);
    ctx.fillStyle = "#111111";
    ctx.font = '700 28px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 260, 3), W / 2, 680, 40);
    ctx.textAlign = "left";
    return;
  }

  const variant = resolveContentVariant(s, index);
  ctx.fillStyle = kind === "cover" ? "#F7C927" : variant === 0 ? "#F2ECE1" : "#234BFF";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#F4EFE6";
  ctx.fillRect(64, 140, W - 128, 460);
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 5;
  ctx.strokeRect(64, 140, W - 128, 460);

  ctx.fillStyle = "#111111";
  ctx.font = '400 58px "Russo One", sans-serif';
  const yEnd = drawLines(ctx, wrapText(ctx, title.toUpperCase(), W - 200, 4), 100, 236, 68);
  ctx.font = '600 28px "Inter", sans-serif';
  drawLines(ctx, wrapText(ctx, sub, W - 200, 3), 100, yEnd + 24, 40);

  if (bg && kind === "cover") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(W - 460, 680, 390, 420);
    drawCoverImage(ctx, bg, W - 444, 696, 358, 388);
  } else {
    const bullets = extractSlideBullets(s, 4);
    let y = 660;
    bullets.forEach((b, i) => {
      ctx.fillStyle = "#FFFFFF";
      rr(ctx, 64, y, W - 128, 120, 20);
      ctx.fill();
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#FF2E88";
      ctx.font = '400 46px "Russo One", sans-serif';
      ctx.fillText(String(i + 1), 98, y + 76);
      ctx.fillStyle = "#111111";
      ctx.font = '700 28px "Inter", sans-serif';
      drawLines(ctx, wrapText(ctx, b, W - 260, 2), 168, y + 56, 36);
      y += 144;
    });
  }
}

export function drawCyberHud(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Твой контент под сканером");
  const sub = clean(s.subtitle);
  const page = pad2(index + 1);

  ctx.fillStyle = "#060B14";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#00F0FF";
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.textAlign = "center";
    ctx.fillStyle = "#A8FF35";
    ctx.font = '400 58px "Russo One", sans-serif';
    ctx.fillText("ДОСТУП ОТКРЫТ", W / 2, 260);
    ctx.strokeStyle = "#00F0FF";
    ctx.lineWidth = 5;
    ctx.strokeRect(120, 420, W - 240, 320);
    ctx.fillStyle = "#00F0FF";
    ctx.font = '400 132px "Russo One", sans-serif';
    ctx.fillText(keyword, W / 2, 625);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 30px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 220, 3), W / 2, 860, 44);
    ctx.textAlign = "left";
    return;
  }

  ctx.fillStyle = "#00F0FF";
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillText("HUD // SLIDE " + page, 72, 98);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '400 56px "Russo One", sans-serif';
  const yEnd = drawLines(ctx, wrapText(ctx, title, W - 144, 3), 72, 196, 68);

  if (kind === "cover" && bg) {
    ctx.strokeStyle = "#A8FF35";
    ctx.lineWidth = 5;
    drawCoverImage(ctx, bg, 180, yEnd + 44, W - 360, 560);
    ctx.strokeRect(180, yEnd + 44, W - 360, 560);
    ctx.fillStyle = "#FF2EC4";
    ctx.fillRect(180, yEnd + 320, W - 360, 6);
  } else {
    const bullets = extractSlideBullets(s, 4);
    const cols = ["#00F0FF", "#A8FF35", "#FF2EC4", "#00F0FF"];
    let y = yEnd + 46;
    bullets.forEach((b, i) => {
      ctx.strokeStyle = cols[i % cols.length]!;
      ctx.lineWidth = 3;
      ctx.strokeRect(72, y, W - 144, 150);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = '700 28px "Inter", sans-serif';
      drawLines(ctx, wrapText(ctx, pad2(i + 1) + "  " + b, W - 200, 2), 98, y + 54, 38);
      ctx.fillStyle = cols[i % cols.length]!;
      ctx.fillRect(98, y + 110, (W - 200) * (0.9 - i * 0.14), 16);
      y += 178;
    });
  }
  ctx.fillStyle = "#9CC2D0";
  ctx.font = '400 24px "IBM Plex Mono", monospace';
  if (sub && kind === "cover") drawLines(ctx, wrapText(ctx, sub, W - 144, 2), 72, H - 140, 34);
}

export function drawComic(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Почему твою карусель листают мимо?");
  const bullets = extractSlideBullets(s, 3);

  ctx.fillStyle = kind === "cta" ? "#E62229" : kind === "cover" ? "#FFC800" : "#FFFFFF";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 10;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.fillStyle = "#FFFFFF";
    rr(ctx, 120, 140, W - 240, 210, 90);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#111111";
    ctx.font = '400 42px "Russo One", sans-serif';
    ctx.fillText("НАПИШИ В КОММЕНТАРИЯХ", W / 2, 260);
    ctx.fillStyle = "#FFE01B";
    rr(ctx, 140, 440, W - 280, 360, 40);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#E62229";
    ctx.font = '400 144px "Russo One", sans-serif';
    ctx.fillText(keyword, W / 2, 670);
    ctx.fillStyle = "#111111";
    ctx.fillRect(90, 940, W - 180, 120);
    ctx.fillStyle = "#FFE01B";
    ctx.font = '400 30px "Russo One", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction.toUpperCase(), W - 220, 2), W / 2, 1005, 40);
    ctx.textAlign = "left";
    return;
  }

  ctx.fillStyle = "#FFFFFF";
  rr(ctx, 84, 150, W - 168, 360, 90);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#111111";
  ctx.font = '400 52px "Russo One", sans-serif';
  drawLines(ctx, wrapText(ctx, title.toUpperCase(), W - 260, 4), W / 2, 260, 62);
  ctx.textAlign = "left";

  if (kind === "cover" && bg) {
    drawCoverImage(ctx, bg, 160, 580, W - 320, 620);
    ctx.strokeRect(160, 580, W - 320, 620);
  } else {
    const panelCols = ["#6EC8F5", "#FF4F79", "#FFE01B"];
    let y = 560;
    bullets.forEach((b, i) => {
      ctx.fillStyle = panelCols[i % panelCols.length]!;
      ctx.fillRect(72, y, W - 144, 190);
      ctx.strokeRect(72, y, W - 144, 190);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(104, y + 32, W - 208, 126);
      ctx.strokeRect(104, y + 32, W - 208, 126);
      ctx.fillStyle = "#111111";
      ctx.font = '800 28px "Inter", sans-serif';
      drawLines(ctx, wrapText(ctx, b, W - 260, 2), 130, y + 86, 38);
      y += 220;
    });
  }
}

export function drawInvestigationBoard(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Почему твои карусели не сохраняют?");

  ctx.fillStyle = "#4A321F";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#7C5836";
  ctx.fillRect(32, 32, W - 64, H - 64);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.fillStyle = "#F2E9D8";
    ctx.fillRect(110, 320, W - 220, 620);
    ctx.textAlign = "center";
    ctx.fillStyle = "#5C4736";
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.fillText("НАПИШИ В КОММЕНТАРИЯХ", W / 2, 410);
    ctx.fillStyle = "#C81E1E";
    ctx.font = '700 156px "Roboto Condensed", sans-serif';
    ctx.fillText(keyword, W / 2, 620);
    ctx.fillStyle = "#2B1E14";
    ctx.font = '400 38px "Bad Script", cursive';
    drawLines(ctx, wrapText(ctx, instruction, W - 280, 2), W / 2, 720, 48);
    ctx.strokeStyle = "#C81E1E";
    ctx.lineWidth = 6;
    ctx.strokeRect(W / 2 - 150, 810, 300, 74);
    ctx.fillStyle = "#C81E1E";
    ctx.font = '700 34px "IBM Plex Mono", monospace';
    ctx.fillText("РАСКРЫТО", W / 2, 860);
    ctx.textAlign = "left";
    return;
  }

  ctx.fillStyle = "#F2E9D8";
  ctx.fillRect(72, 84, W - 144, 340);
  ctx.fillStyle = "#1B1510";
  ctx.font = '700 66px "Roboto Condensed", sans-serif';
  drawLines(ctx, wrapText(ctx, title.toUpperCase(), W - 220, 3), 108, 184, 72);

  if (kind === "cover" && bg) {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(W / 2 - 220, 500, 440, 520);
    drawCoverImage(ctx, bg, W / 2 - 200, 520, 400, 420);
  } else {
    const bullets = extractSlideBullets(s, 3);
    const cols = ["#FFE66D", "#A5D8FF", "#FF9EC4"];
    let y = 480;
    bullets.forEach((b, i) => {
      ctx.fillStyle = cols[i % cols.length]!;
      ctx.fillRect(92, y, W - 184, 210);
      ctx.fillStyle = "#1B1510";
      ctx.font = '400 38px "Bad Script", cursive';
      drawLines(ctx, wrapText(ctx, b, W - 240, 3), 124, y + 72, 48);
      y += 245;
    });
  }
}

export function drawBoardingPass(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Твоя карусель застряла на полпути?");

  ctx.fillStyle = "#122B4A";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#F4EDE1";
  rr(ctx, 64, 84, W - 128, H - 168, 28);
  ctx.fill();

  ctx.fillStyle = "#C81E2B";
  ctx.fillRect(64, 84, W - 128, 110);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 40px "Roboto Condensed", sans-serif';
  ctx.fillText("BOARDING PASS", 104, 152);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.textAlign = "center";
    ctx.fillStyle = "#C81E2B";
    ctx.font = '700 156px "Roboto Condensed", sans-serif';
    ctx.fillText(keyword, W / 2, 640);
    ctx.fillStyle = "#122B4A";
    ctx.font = '700 30px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 240, 3), W / 2, 760, 44);
    ctx.textAlign = "left";
    return;
  }

  ctx.fillStyle = "#122B4A";
  ctx.font = '700 58px "Roboto Condensed", sans-serif';
  const yEnd = drawLines(ctx, wrapText(ctx, title.toUpperCase(), W - 220, 4), 104, 300, 66);

  if (kind === "cover" && bg) {
    drawCoverImage(ctx, bg, 104, yEnd + 44, W - 208, 460);
  } else {
    const cmp = extractCompareBlock(s);
    const items = cmp ? [...cmp.leftItems, ...cmp.rightItems] : extractSlideBullets(s, 4);
    let y = yEnd + 44;
    items.slice(0, 4).forEach((item, i) => {
      ctx.strokeStyle = i % 2 === 0 ? "#1D4ED8" : "#C81E2B";
      ctx.lineWidth = 5;
      rr(ctx, 104, y, W - 208, 130, 24);
      ctx.stroke();
      ctx.fillStyle = i % 2 === 0 ? "#1D4ED8" : "#C81E2B";
      ctx.font = '700 32px "Roboto Condensed", sans-serif';
      drawLines(ctx, wrapText(ctx, item.toUpperCase(), W - 260, 2), 136, y + 62, 40);
      y += 160;
    });
  }
}

export function drawMessenger(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Почему твою карусель листают, но не пишут?");
  const sub = clean(s.subtitle);

  ctx.fillStyle = "#F8F7FC";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#7B42F6";
  ctx.fillRect(0, 0, W, 130);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '800 34px "Inter", sans-serif';
  ctx.fillText("xReels.  ·  в сети", 56, 82);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    const grad = ctx.createLinearGradient(120, 400, W - 80, 860);
    grad.addColorStop(0, "#FF3B9A");
    grad.addColorStop(1, "#8B3DFF");
    ctx.fillStyle = grad;
    rr(ctx, 120, 380, W - 180, 480, 36);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '800 156px "Inter", sans-serif';
    ctx.fillText(keyword, (120 + W - 60) / 2, 640);
    ctx.font = '600 28px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 280, 3), (120 + W - 60) / 2, 740, 40);
    ctx.textAlign = "left";
    return;
  }

  ctx.fillStyle = "#7B42F6";
  rr(ctx, 160, 220, W - 220, 360, 32);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '800 46px "Inter", sans-serif';
  drawLines(ctx, wrapText(ctx, title, W - 300, 4), 204, 306, 58);

  const bullets = extractSlideBullets(s, 3);
  let y = 640;
  bullets.forEach((b, i) => {
    ctx.fillStyle = i % 2 === 0 ? "#FFFFFF" : "#FFF5B8";
    rr(ctx, 64, y, W - 200, 150, 28);
    ctx.fill();
    ctx.fillStyle = "#1E1B2E";
    ctx.font = '700 28px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, b, W - 260, 2), 98, y + 66, 38);
    y += 182;
  });
  if (sub && kind === "cover") {
    ctx.fillStyle = "#5E5675";
    ctx.font = '600 24px "Inter", sans-serif';
    ctx.fillText(sub.slice(0, 64), 64, H - 64);
  }
}

export function drawRpgHero(ctx: CanvasRenderingContext2D, doc: CarouselDoc, index: number, bg?: SlideBg | null) {
  const s = doc.slides[index]!;
  const kind = resolveSlideKind(s, index, doc.slides.length);
  const title = clean(s.title, "Прокачай карусель до легендарной");

  ctx.fillStyle = "#180A36";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#F2B830";
  ctx.lineWidth = 5;
  rr(ctx, 56, 220, W - 112, H - 320, 30);
  ctx.stroke();

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(s);
    ctx.textAlign = "center";
    ctx.fillStyle = "#F2B830";
    ctx.font = '400 38px "Russo One", sans-serif';
    ctx.fillText("LEGENDARY REWARD", W / 2, 160);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '400 156px "Russo One", sans-serif';
    ctx.fillText(keyword, W / 2, 660);
    ctx.fillStyle = "#E8DCFF";
    ctx.font = '700 30px "Inter", sans-serif';
    drawLines(ctx, wrapText(ctx, instruction, W - 220, 3), W / 2, 780, 44);
    ctx.textAlign = "left";
    return;
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '400 50px "Russo One", sans-serif';
  drawLines(ctx, wrapText(ctx, title, W - 140, 2), W / 2, 120, 60);
  ctx.textAlign = "left";

  if (kind === "cover" && bg) {
    drawCoverImage(ctx, bg, 100, 270, 340, 420);
  }
  const bullets = extractSlideBullets(s, 4);
  const cols = ["#F59E0B", "#A855F7", "#34D399", "#F43F5E"];
  let y = kind === "cover" ? 750 : 300;
  bullets.forEach((b, i) => {
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 28px "Inter", sans-serif';
    ctx.fillText(pad2(i + 1) + " · " + b.slice(0, 44), 100, y);
    ctx.fillStyle = "#14082C";
    ctx.fillRect(100, y + 22, W - 200, 20);
    ctx.fillStyle = cols[i % cols.length]!;
    ctx.fillRect(100, y + 22, (W - 200) * (0.88 - i * 0.1), 20);
    y += 126;
  });
}

/** Высота слайда для следующего рисования: 1440 (3:4), 1350 (4:5) или 1080 (1:1). */
export function setPresetSlideHeight(height: number): void {
  H = height;
}
