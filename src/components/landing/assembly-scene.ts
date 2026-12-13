import {
  BACKING_COUNT,
  FLOW,
  HOOK_COUNT,
  TOTAL_REELS,
  clamp,
  countLabel,
  ease,
  mix,
  processDuration,
  rand,
  readyCount,
  recipeFor,
  reelStart,
  type AssemblyCopy,
} from "@/lib/assembly-demo";

const INK = "#111111";
const MUTED = "#6b6b6b";
const LINE = "#e4e4e4";
const PAPER = "#ffffff";
const STAGE = "#f5f5f5";
const MACHINE = "#111111";
const ON_MACHINE = "#f5f5f5";
const GOOD = "#3d6b45";
const FONT = 'Inter, "Segoe UI", Arial, sans-serif';


export type Rect = { x: number; y: number; w: number; h: number };
export type Panel = Rect & { r: number };

export type HookTrayLayout = {
  panel: Panel;
  cols: number;
  rows: number;
  cardW: number;
  cardH: number;
  left: number;
  top: number;
  colStep: number;
  rowStep: number;
};

export type PileLayout = { x: number; y: number; w: number; h: number; ang: number }[];

export type SceneLayout = {
  width: number;
  height: number;
  tray: HookTrayLayout;
  backs: Panel;
  pile: PileLayout;
  ready: Panel;
  grid: { cols: number; rows: number; cardW: number; cardH: number; gapX: number; gapY: number; x: number; y: number };
  machine: { cx: number; cy: number; w: number; h: number };
  hintY: number;
};

const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Раскладка сцены считается от реального размера холста в CSS-пикселях (масштаб 1:1), поэтому текст и карточки
 * не уменьшаются вместе с экраном. Компьютер: слева хуки и подложки, по центру сборка, справа готовые рилс.
 * Телефон и планшет: те же четыре части столбиком сверху вниз.
 */
export function desktopLayout(width: number, height: number): SceneLayout {
  const padL = 28;
  const padR = 44;
  const gap = 16;
  const top = 8;
  const bottom = height - 8;
  const iw = width - padL - padR;
  const leftW = clampN(Math.round(iw * 0.3), 280, 420);
  const rightW = clampN(Math.round(iw * 0.4), 360, 600);
  const leftX = padL;
  const rightX = width - padR - rightW;
  const centerX0 = leftX + leftW + gap;
  const centerW = rightX - gap - centerX0;
  const colH = bottom - top;

  const hooksH = Math.round((colH - gap) * 0.5);
  const hookCardH = 40;
  const hookHeader = 60;
  const hookAvail = hooksH - hookHeader - 12;
  const hookRows = clampN(Math.floor((hookAvail + 6) / (hookCardH + 6)), 2, 5);
  const hookCardHFit = Math.min(48, Math.floor((hookAvail - (hookRows - 1) * 6) / hookRows));
  const cardW = Math.floor((leftW - 28 - 8) / 2);
  const tray: HookTrayLayout = {
    panel: { x: leftX, y: top, w: leftW, h: hooksH, r: 18 },
    cols: 2,
    rows: hookRows,
    cardW,
    cardH: hookCardHFit,
    left: leftX + 14,
    top: top + hookHeader,
    colStep: cardW + 8,
    rowStep: hookCardHFit + 6,
  };

  const backs: Panel = { x: leftX, y: top + hooksH + gap, w: leftW, h: colH - hooksH - gap, r: 18 };
  const photoH = clampN(Math.round((backs.h - 60) * 0.55), 70, 120);
  const photoW = Math.round(photoH * 0.62);
  const pileCols = clampN(Math.floor((leftW - 28 - photoW) / (photoW * 0.92)) + 1, 3, 7);
  const pileStepX = pileCols > 1 ? (leftW - 28 - photoW) / (pileCols - 1) : 0;
  const pileStepY = Math.round(photoH * 0.52);
  const pileRows = clampN(Math.floor((backs.h - 56 - 10 - photoH) / pileStepY) + 1, 1, 3);
  const pile: PileLayout = [];
  for (let i = 0; i < pileCols * pileRows; i += 1) {
    pile.push({
      x: leftX + 14 + photoW / 2 + (i % pileCols) * pileStepX,
      y: backs.y + 56 + photoH / 2 + Math.floor(i / pileCols) * pileStepY,
      w: photoW,
      h: photoH,
      ang: (rand(i + 9) - 0.5) * 0.18,
    });
  }

  const ready: Panel = { x: rightX, y: top, w: rightW, h: colH, r: 18 };
  const gridCols = rightW >= 440 ? 5 : 4;
  const gapG = 8;
  const gCardW = Math.floor((rightW - 28 - (gridCols - 1) * gapG) / gridCols);
  const hintH = 30;
  const gBody = ready.h - 56 - hintH - 6;
  const gRows = clampN(Math.floor((gBody + gapG) / (gCardW * 1.5 + gapG)), 2, 5);
  const gCardH = Math.floor((gBody - (gRows - 1) * gapG) / gRows);

  const mw = clampN(centerW, 200, 340);
  const mh = clampN(colH - 70, 230, 330);
  return {
    width,
    height,
    tray,
    backs,
    pile,
    ready,
    grid: { cols: gridCols, rows: gRows, cardW: gCardW, cardH: Math.min(gCardH, Math.round(gCardW * 1.7)), gapX: gapG, gapY: gapG, x: rightX + 14, y: top + 56 },
    machine: { cx: centerX0 + centerW / 2, cy: top + (colH - 44) / 2, w: mw, h: mh },
    hintY: top + colH - 12,
  };
}

export function mobileLayout(width: number, height: number): SceneLayout {
  const padL = 10;
  const padR = 28;
  const gap = 8;
  const iw = width - padL - padR;
  const top = 4;
  const bottom = height - 4;
  const machineH = clampN(Math.round(height * 0.09), 50, 66);
  const rest = bottom - top - machineH - gap * 3;
  const hooksH = Math.round(rest * 0.33);
  const backsH = Math.round(rest * 0.2);
  const hookCols = iw < 520 ? 2 : 3;
  const hookCardH = 36;
  const hookHeader = 28;
  const hookRows = clampN(Math.floor((hooksH - hookHeader - 8 + 5) / (hookCardH + 5)), 1, 4);
  // Плитка хуков ровно по строкам, остаток высоты уходит готовым рилс.
  const hooksFit = hookHeader + hookRows * (hookCardH + 5) + 3;
  const readyH = rest - hooksFit - backsH;
  const cardW = Math.floor((iw - 20 - (hookCols - 1) * 8) / hookCols);
  const tray: HookTrayLayout = {
    panel: { x: padL, y: top, w: iw, h: hooksFit, r: 14 },
    cols: hookCols,
    rows: hookRows,
    cardW,
    cardH: hookCardH,
    left: padL + 10,
    top: top + hookHeader,
    colStep: cardW + 8,
    rowStep: hookCardH + 5,
  };

  const backs: Panel = { x: padL, y: top + hooksFit + gap, w: iw, h: backsH, r: 14 };
  const photoH = clampN(backs.h - 32, 40, 96);
  const photoW = Math.round(photoH * 0.66);
  const pileCols = clampN(Math.floor((iw - 20 - photoW) / (photoW * 0.8)) + 1, 3, 9);
  const stepX = (iw - 20 - photoW) / (pileCols - 1);
  const pile: PileLayout = [];
  for (let i = 0; i < pileCols; i += 1) {
    pile.push({ x: padL + 10 + photoW / 2 + i * stepX, y: backs.y + 28 + photoH / 2, w: photoW, h: photoH, ang: (rand(i + 3) - 0.5) * 0.16 });
  }

  const machineY = backs.y + backs.h + gap;
  const ready: Panel = { x: padL, y: machineY + machineH + gap, w: iw, h: readyH, r: 14 };
  const gapG = 8;
  const gCols = clampN(Math.floor((iw - 20 + gapG) / (74 + gapG)), 3, 8);
  const gCardW = Math.floor((iw - 20 - (gCols - 1) * gapG) / gCols);
  const gBody = ready.h - 28 - 8;
  const gRows = clampN(Math.round((gBody + gapG) / (gCardW * 1.3 + gapG)), 1, 4);
  const gCardH = Math.floor((gBody - (gRows - 1) * gapG) / gRows);

  return {
    width,
    height,
    tray,
    backs,
    pile,
    ready,
    grid: { cols: gCols, rows: gRows, cardW: gCardW, cardH: Math.min(gCardH, Math.round(gCardW * 1.7)), gapX: gapG, gapY: gapG, x: padL + 10, y: ready.y + 28 },
    machine: { cx: padL + iw / 2, cy: machineY + machineH / 2, w: iw, h: machineH },
    hintY: ready.y + ready.h - 8,
  };
}

export function hookSlotCenter(layout: HookTrayLayout, index: number): { x: number; y: number } {
  const n = layout.cols * layout.rows;
  const k = ((index % n) + n) % n;
  const col = k % layout.cols;
  const row = Math.floor(k / layout.cols);
  return {
    x: layout.left + col * layout.colStep + layout.cardW / 2,
    y: layout.top + row * layout.rowStep + layout.cardH / 2,
  };
}

export function hookSlotRect(layout: HookTrayLayout, index: number): { x: number; y: number; w: number; h: number } {
  const c = hookSlotCenter(layout, index);
  return { x: c.x - layout.cardW / 2, y: c.y - layout.cardH / 2, w: layout.cardW, h: layout.cardH };
}

function clipRound(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
}


export type SceneMaterials = {
  hooks: string[];
  images: (HTMLImageElement | null)[];
  copy: AssemblyCopy;
};

function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  width = 1,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 400,
  align: CanvasTextAlign = "left",
) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(value, x, y);
}

function truncateEllipsis(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string {
  if (ctx.measureText(value).width <= maxWidth) return value;
  const ell = "...";
  if (ctx.measureText(ell).width > maxWidth) return "";
  let low = 0;
  let high = value.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(value.slice(0, mid) + ell).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return `${value.slice(0, low).trimEnd()}${ell}`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  color: string,
  maxLines = 2,
  weight = 500,
  ellipsis = false,
) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const words = value.split(" ");
  let line = "";
  let row = 0;
  const lh = size * 1.22;
  const paintLine = (text: string, last: boolean) => {
    const out = ellipsis && (last || ctx.measureText(text).width > maxWidth) ? truncateEllipsis(ctx, text, maxWidth) : text;
    ctx.fillText(out, x, y + row * lh);
  };
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i] ?? "";
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      if (row >= maxLines - 1) {
        const rest = [line, ...words.slice(i)].join(" ");
        paintLine(ellipsis ? rest : line, true);
        return;
      }
      paintLine(line, false);
      line = word;
      row += 1;
    } else {
      line = next;
    }
  }
  if (row < maxLines && line) paintLine(line, true);
}

function coverImage(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const r = Math.max(w / image.width, h / image.height);
  const dw = image.width * r;
  const dh = image.height * r;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function clipCard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
}

function drawHookCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  scale = 1,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  box(ctx, -w / 2, -h / 2, w, h, 8, PAPER, LINE);
  ctx.save();
  clipCard(ctx, -w / 2, -h / 2, w, h, 8);
  const padX = 8;
  const maxLines = h >= 34 ? 2 : 1;
  const size = clampN(Math.round(h * 0.31), 8, 13);
  const padY = Math.max(4, (h - size * 1.22 * maxLines) / 2);
  wrapText(ctx, label, -w / 2 + padX, -h / 2 + padY + size * 0.9, w - padX * 2, size, INK, maxLines, 500, true);
  ctx.restore();
  ctx.restore();
}

function drawPhotoCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  image: HTMLImageElement | null,
  angle = 0,
  hook?: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.shadowColor = "rgba(0,0,0,0.14)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  box(ctx, -w / 2, -h / 2, w, h, 8, "#ddd");
  ctx.shadowColor = "transparent";
  ctx.save();
  clipCard(ctx, -w / 2, -h / 2, w, h, 8);
  if (image && image.complete && image.naturalWidth > 0) {
    coverImage(ctx, image, -w / 2, -h / 2, w, h);
  } else {
    ctx.fillStyle = "#cfcfcf";
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }
  if (hook) {
    const bw = w * 0.9;
    const bh = Math.max(16, h * 0.3);
    const fs = clampN(bh * 0.3, 6.5, 12);
    box(ctx, -bw / 2, h / 2 - bh - 4, bw, bh, 4, "rgba(255,255,255,0.94)");
    wrapText(ctx, hook, -bw / 2 + 4, h / 2 - bh + fs * 0.95, bw - 8, fs, INK, bh >= 34 ? 3 : 2, 700, true);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 8);
  ctx.stroke();
  ctx.restore();
}


function panelHeader(
  ctx: CanvasRenderingContext2D,
  panel: Panel,
  title: string,
  sub: string,
  count: number,
  compact = false,
) {
  if (compact) {
    text(ctx, title, panel.x + 14, panel.y + 21, 16, INK, 700);
    text(ctx, String(count), panel.x + panel.w - 14, panel.y + 21, 17, INK, 600, "right");
    return;
  }
  text(ctx, title, panel.x + 18, panel.y + 30, 22, INK, 700);
  text(ctx, String(count), panel.x + panel.w - 18, panel.y + 30, 24, INK, 600, "right");
  if (sub) text(ctx, sub, panel.x + 18, panel.y + 48, 12, MUTED, 500);
}

const INTAKE_VISIBLE = 6;

function intakeStep(): number {
  return FLOW.intakeDuration / INTAKE_VISIBLE;
}

function intakeRange(t: number, total: number): [number, number] {
  if (t >= processDuration(total) || t < FLOW.intakeStart) return [1, 0];
  const step = intakeStep();
  const first = Math.max(0, Math.floor((t - FLOW.intakeStart - FLOW.intakeDuration) / step) + 1);
  const last = Math.floor((t - FLOW.intakeStart) / step);
  return [first, last];
}

function intakeProgress(t: number, slot: number): number {
  const start = FLOW.intakeStart + slot * intakeStep();
  return clamp((t - start) / FLOW.intakeDuration);
}

function drawDesktopMachine(
  ctx: CanvasRenderingContext2D,
  m: { cx: number; cy: number; w: number; h: number },
  t: number,
  total: number,
  copy: AssemblyCopy,
) {
  const processEnd = processDuration(total);
  const finish = t > processEnd + 0.25;
  const active = t > 0.55 && t < processEnd + 0.2;
  const { cx, w, h } = m;
  const x = cx - w / 2;
  const y = m.cy - h / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.1)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  box(ctx, x, y, w, h, 24, PAPER, LINE, 1.2);
  ctx.shadowColor = "transparent";
  box(ctx, x + 14, y + 14, w - 28, 42, 12, STAGE);
  const dot = finish || active ? "#6aa06f" : "#b5b5b5";
  box(ctx, x + 28, y + 30, 10, 10, 5, dot);
  const status = finish ? copy.machineDone : active ? copy.machineWork : copy.machineIdle;
  text(ctx, status, x + 46, y + 40, 15, MUTED, 600);
  const screenH = h - 56 - 14 - 56;
  box(ctx, x + 22, y + 66, w - 44, screenH, 16, MACHINE);
  text(ctx, copy.brand, cx, y + 66 + screenH / 2 + 14, 46, ON_MACHINE, 700, "center");
  const prog = finish ? 1 : clamp((t - 0.6) / (processEnd - 0.6));
  const py = y + h - 40;
  box(ctx, x + 32, py, w - 112, 10, 5, "#e8e8e8");
  box(ctx, x + 32, py, (w - 112) * prog, 10, 5, INK);
  for (let i = 0; i < 7; i += 1) {
    const bar = active ? 8 + rand(i + Math.floor(t * 10)) * 26 : 7;
    box(ctx, x + w - 62 + i * 6, py + 10 - bar, 4, bar, 2, i % 2 ? INK : "#c8c8c8");
  }
  ctx.restore();
  const caption = finish ? copy.captionDone : active ? copy.captionWork : copy.captionIdle;
  text(ctx, caption, cx, y + h + 26, 17, MUTED, 600, "center");
  text(ctx, copy.subline, cx, y + h + 46, 14, MUTED, 400, "center");
}

function drawMobileMachine(
  ctx: CanvasRenderingContext2D,
  m: { cx: number; cy: number; w: number; h: number },
  t: number,
  total: number,
  copy: AssemblyCopy,
) {
  const processEnd = processDuration(total);
  const finish = t > processEnd + 0.25;
  const active = t > 0.55 && t < processEnd + 0.2;
  const { w, h } = m;
  const x = m.cx - w / 2;
  const y = m.cy - h / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.12)";
  ctx.shadowBlur = 12;
  box(ctx, x, y, w, h, 14, MACHINE);
  ctx.shadowColor = "transparent";
  text(ctx, copy.brand, x + 16, y + h / 2 + 10, 28, ON_MACHINE, 700);
  const bx = x + 16 + 104;
  const bw = w - 16 - 104 - 16;
  const status = finish ? copy.finishLine(total) : active ? copy.machineWork : copy.machineIdle;
  text(ctx, status, bx, y + h / 2 - 2, 14, "#d0d0d0", 600);
  const prog = finish ? 1 : clamp((t - 0.6) / (processEnd - 0.6));
  box(ctx, bx, y + h / 2 + 9, bw, 7, 4, "#3a3a3a");
  box(ctx, bx, y + h / 2 + 9, bw * prog, 7, 4, "#e8e8e8");
  ctx.restore();
}

function hookLabel(hooks: string[], i: number): string {
  return hooks[i % hooks.length] ?? "";
}

function imageAt(images: (HTMLImageElement | null)[], i: number): HTMLImageElement | null {
  if (!images.length) return null;
  return images[i % images.length] ?? null;
}


type IntakeSprite =
  | { kind: "hook"; x: number; y: number; w: number; h: number; label: string }
  | { kind: "back"; x: number; y: number; w: number; h: number; image: HTMLImageElement | null; ang: number };

function intakeShrink(q: number, to: number): number {
  return mix(1, to, Math.pow(q, 0.65));
}

// Хуки и подложки летят к машине на одной линии: к доле пути LINE_JOIN карточка
// выходит на общую высоту lineY, дальше обе идут по одной траектории к центру машины.
const LINE_JOIN = 0.45;

function intakeLineY(srcY: number, lineY: number, endY: number, q: number, e: number): number {
  if (q < LINE_JOIN) return mix(srcY, lineY, ease(q / LINE_JOIN));
  const u = (q - LINE_JOIN) / (1 - LINE_JOIN);
  return mix(lineY, endY, ease(u));
}

function drawIntakeSprite(ctx: CanvasRenderingContext2D, sprite: IntakeSprite) {
  if (sprite.kind === "hook") {
    drawHookCard(ctx, sprite.x, sprite.y, sprite.w, sprite.h, sprite.label);
  } else {
    drawPhotoCard(ctx, sprite.x, sprite.y, sprite.w, sprite.h, sprite.image, sprite.ang);
  }
}

function panelBody(panel: { x: number; y: number; w: number; h: number; r: number }, headerH = 56) {
  return { x: panel.x + 2, y: panel.y + headerH, w: panel.w - 4, h: Math.max(0, panel.h - headerH - 2), r: 12 };
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  materials: SceneMaterials,
  lay: SceneLayout,
  mobile: boolean,
) {
  const { width, height } = lay;
  const hooks = materials.hooks.slice(0, HOOK_COUNT);
  const hookN = Math.max(1, hooks.length);
  const backN = Math.max(1, materials.images.length || BACKING_COUNT);
  const total = Math.min(TOTAL_REELS, hookN * backN);
  const arrived = readyCount(t, total);
  const processEnd = processDuration(total);
  const finish = t > processEnd + 0.25;
  const copy = materials.copy;
  const { tray, backs, pile, ready, grid, machine } = lay;

  ctx.fillStyle = STAGE;
  ctx.fillRect(0, 0, width, height);

  box(ctx, tray.panel.x, tray.panel.y, tray.panel.w, tray.panel.h, tray.panel.r, PAPER, LINE);
  box(ctx, backs.x, backs.y, backs.w, backs.h, backs.r, PAPER, LINE);
  box(ctx, ready.x, ready.y, ready.w, ready.h, ready.r, PAPER, LINE);
  if (mobile) {
    panelHeader(ctx, tray.panel, countLabel(hookN, copy.hookOne, copy.hookFew, copy.hookMany), "", hookN, true);
    panelHeader(ctx, backs, countLabel(backN, copy.backOne, copy.backFew, copy.backMany), "", backN, true);
    panelHeader(ctx, ready, copy.readyTitle, "", arrived, true);
  } else {
    panelHeader(ctx, tray.panel, copy.hooksTitle, copy.hooksSub, hookN);
    panelHeader(ctx, backs, copy.backsTitle, copy.backsSub, backN);
    panelHeader(ctx, ready, copy.readyTitle, "", arrived);
  }

  // Летящие исходники рисуем снаружи плиток, чтобы они не вылезали поверх сеток.
  const intake: IntakeSprite[] = [];
  const [intakeFirst, intakeLast] = intakeRange(t, total);
  for (let i = intakeFirst; i <= intakeLast; i += 1) {
    // На телефоне хук и подложка одной пары летят вместе, чтобы идти на одной высоте.
    const q = intakeProgress(t, mobile ? i - (i % 2) : i);
    if (q <= 0 || q >= 1) continue;
    const e = ease(q);
    if (i % 2 === 0) {
      const s = hookSlotCenter(tray, i >> 1);
      const sc = intakeShrink(q, 0.2);
      intake.push({
        kind: "hook",
        x: mix(s.x, mobile ? machine.cx - 40 : machine.cx - machine.w * 0.3, e),
        y: intakeLineY(s.y, mobile ? backs.y + backs.h * 0.62 : machine.cy, machine.cy, q, e),
        w: tray.cardW * sc,
        h: tray.cardH * sc,
        label: hookLabel(hooks, i),
      });
    } else {
      const slot = pile[(i >> 1) % pile.length]!;
      const sc = intakeShrink(q, 0.22);
      intake.push({
        kind: "back",
        x: mix(slot.x, mobile ? machine.cx + 40 : machine.cx - machine.w * 0.25, e),
        y: intakeLineY(slot.y, mobile ? backs.y + backs.h * 0.62 : machine.cy, machine.cy, q, e),
        w: slot.w * sc,
        h: slot.h * sc,
        image: imageAt(materials.images, i),
        ang: (rand(i) - 0.5) * 0.2 * (1 - e),
      });
    }
  }

  ctx.save();
  const hooksBody = panelBody(tray.panel, mobile ? 26 : 58);
  clipRound(ctx, hooksBody.x, hooksBody.y, hooksBody.w, hooksBody.h, hooksBody.r);
  for (let i = 0; i < tray.cols * tray.rows; i += 1) {
    const s = hookSlotCenter(tray, i);
    drawHookCard(ctx, s.x, s.y, tray.cardW, tray.cardH, hookLabel(hooks, i));
  }
  ctx.restore();

  ctx.save();
  const backsBody = panelBody(backs, mobile ? 26 : 56);
  clipRound(ctx, backsBody.x, backsBody.y, backsBody.w, backsBody.h, backsBody.r);
  for (let i = pile.length - 1; i >= 0; i -= 1) {
    const p = pile[i]!;
    drawPhotoCard(ctx, p.x, p.y, p.w, p.h, imageAt(materials.images, i), p.ang);
  }
  ctx.restore();

  for (const sprite of intake) drawIntakeSprite(ctx, sprite);

  if (mobile) drawMobileMachine(ctx, machine, t, total, copy);
  else drawDesktopMachine(ctx, machine, t, total, copy);

  // Готовые рилсы: только видимое окно последних карточек.
  const capacity = grid.cols * grid.rows;
  ctx.save();
  const gridClip = panelBody(ready, mobile ? 26 : 56);
  clipRound(ctx, gridClip.x, gridClip.y, gridClip.w, gridClip.h - (mobile ? 0 : 34), gridClip.r);
  const first = Math.max(0, arrived - capacity);
  const fromX = machine.cx + (mobile ? 0 : machine.w / 2);
  const fromY = machine.cy + (mobile ? machine.h / 2 : 40);
  for (let i = first; i < arrived; i += 1) {
    const local = i - first;
    const q = clamp((t - reelStart(i)) / Math.max(FLOW.outputDuration, mobile ? 0.08 : 0));
    const settle = ease(q);
    const col = local % grid.cols;
    const row = Math.floor(local / grid.cols);
    const tx = grid.x + col * (grid.cardW + grid.gapX) + grid.cardW / 2;
    const ty = grid.y + row * (grid.cardH + grid.gapY) + grid.cardH / 2;
    const x = mix(fromX, tx, ease(clamp(q / (mobile ? 1 : 0.28))));
    const y = mix(fromY, ty, settle);
    const w = mix(mobile ? 40 : 36, grid.cardW, settle);
    const h = mix(mobile ? 64 : 58, grid.cardH, settle);
    const rec = recipeFor(i, hookN, backN);
    const ang = (rand(i + 14) - 0.5) * 0.1 * (1 - settle * 0.7);
    drawPhotoCard(ctx, x, y, w, h, imageAt(materials.images, rec.back), ang, hookLabel(hooks, rec.hook));
  }
  ctx.restore();

  if (!mobile) {
    const hx = ready.x + 18;
    if (finish) {
      box(ctx, ready.x + 14, lay.hintY - 20, ready.w - 28, 28, 10, "#eef3ee");
      text(ctx, copy.gridDone, ready.x + ready.w / 2, lay.hintY, 13, GOOD, 600, "center");
    } else {
      text(ctx, copy.gridHint, hx, lay.hintY, 13, MUTED, 500);
    }
  }
}

export function drawAssemblyScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  materials: SceneMaterials,
  mobile: boolean,
  width: number,
  height: number,
) {
  drawScene(ctx, t, materials, mobile ? mobileLayout(width, height) : desktopLayout(width, height), mobile);
}
