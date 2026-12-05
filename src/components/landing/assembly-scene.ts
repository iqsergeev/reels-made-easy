import {
  BACKING_COUNT,
  DESKTOP_SCENE,
  FLOW,
  HOOK_COUNT,
  MOBILE_SCENE,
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
const TRAY = "#fafafa";
const MACHINE = "#111111";
const ON_MACHINE = "#f5f5f5";
const SOFT = "#d6d6d6";
const GOOD = "#3d6b45";
const FONT = 'Inter, "Segoe UI", Arial, sans-serif';

export type HookTrayLayout = {
  panel: { x: number; y: number; w: number; h: number; r: number };
  cols: number;
  rows: number;
  cardW: number;
  cardH: number;
  left: number;
  top: number;
  colStep: number;
  rowStep: number;
};

/** Сетка хуков на десктопе: карточки с зазором внутри плитки, без наложения. */
export const DESKTOP_HOOK_TRAY: HookTrayLayout = {
  panel: { x: 40, y: 18, w: 400, h: 318, r: 18 },
  cols: 2,
  rows: 6,
  cardW: 176,
  cardH: 36,
  left: 68,
  top: 78,
  colStep: 186,
  rowStep: 42,
};

/** Сетка хуков на мобиле: три ряда по две карточки, текст обрезается с многоточием. */
export const MOBILE_HOOK_TRAY: HookTrayLayout = {
  panel: { x: 16, y: 12, w: 340, h: 188, r: 18 },
  cols: 2,
  rows: 3,
  cardW: 142,
  cardH: 36,
  left: 32,
  top: 72,
  colStep: 156,
  rowStep: 42,
};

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

function clipOutsidePanels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  panels: { x: number; y: number; w: number; h: number; r: number }[],
) {
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  for (const p of panels) ctx.roundRect(p.x, p.y, p.w, p.h, p.r);
  ctx.clip("evenodd");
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
  const padY = 6;
  const maxLines = h >= 34 ? 2 : 1;
  const size = Math.max(8, Math.min(11, h >= 34 ? 10 : 9));
  wrapText(ctx, label, -w / 2 + padX, -h / 2 + padY + size, w - padX * 2, size, INK, maxLines, 500, true);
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
    const bw = w * 0.88;
    const bh = Math.max(16, h * 0.22);
    box(ctx, -bw / 2, h / 2 - bh - 6, bw, bh, 4, "rgba(255,255,255,0.92)");
    wrapText(ctx, hook, -bw / 2 + 4, h / 2 - bh + 8, bw - 8, Math.max(6, Math.min(10, bh * 0.38)), INK, 2, 700);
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
  x: number,
  y: number,
  w: number,
  title: string,
  sub: string,
  count: number,
) {
  text(ctx, title, x + 18, y + 28, 20, INK, 700);
  text(ctx, String(count), x + w - 18, y + 28, 22, INK, 600, "right");
  text(ctx, sub, x + 18, y + 46, 10, MUTED, 500);
}

function chevrons(ctx: CanvasRenderingContext2D, x: number, y: number, color = SOFT) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const dy of [0, 10]) {
    ctx.beginPath();
    ctx.moveTo(x - 10, y + dy);
    ctx.lineTo(x, y + 8 + dy);
    ctx.lineTo(x + 10, y + dy);
    ctx.stroke();
  }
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
  cx: number,
  cy: number,
  t: number,
  total: number,
  copy: AssemblyCopy,
) {
  const processEnd = processDuration(total);
  const finish = t > processEnd + 0.25;
  const active = t > 0.55 && t < processEnd + 0.2;
  const w = 400;
  const h = 318;
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.1)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  box(ctx, x, y, w, h, 26, PAPER, LINE, 1.2);
  ctx.shadowColor = "transparent";
  box(ctx, x + 16, y + 16, w - 32, 44, 12, STAGE);
  const dot = finish || active ? "#6aa06f" : "#b5b5b5";
  box(ctx, x + 32, y + 32, 10, 10, 5, dot);
  const status = finish ? copy.machineDone : active ? copy.machineWork : copy.machineIdle;
  text(ctx, status, x + 50, y + 42, 13, MUTED, 600);
  box(ctx, x + 26, y + 72, w - 52, 148, 16, MACHINE);
  text(ctx, copy.brand, cx, y + 158, 44, ON_MACHINE, 700, "center");
  const prog = finish ? 1 : clamp((t - 0.6) / (processEnd - 0.6));
  box(ctx, x + 40, y + 240, w - 120, 10, 5, "#e8e8e8");
  box(ctx, x + 40, y + 240, (w - 120) * prog, 10, 5, INK);
  // тихое «дыхание» справа от прогресса
  for (let i = 0; i < 7; i += 1) {
    const bar = active ? 8 + rand(i + Math.floor(t * 10)) * 26 : 7;
    box(ctx, x + w - 66 + i * 6, y + 250 - bar, 4, bar, 2, i % 2 ? INK : "#c8c8c8");
  }
  ctx.restore();
  const caption = finish ? copy.captionDone : active ? copy.captionWork : copy.captionIdle;
  text(ctx, caption, cx, y + h + 28, 16, MUTED, 600, "center");
  text(ctx, copy.subline, cx, y + h + 48, 13, MUTED, 400, "center");
}

function drawMobileMachine(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  t: number,
  total: number,
  copy: AssemblyCopy,
) {
  const processEnd = processDuration(total);
  const finish = t > processEnd + 0.25;
  const active = t > 0.55 && t < processEnd + 0.2;
  const w = 560;
  const h = 176;
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.12)";
  ctx.shadowBlur = 16;
  box(ctx, x, y, w, h, 22, MACHINE);
  ctx.shadowColor = "transparent";
  // входы сверху
  box(ctx, cx - 86, y - 10, 52, 16, 6, "#d8d8d8");
  box(ctx, cx + 34, y - 10, 52, 16, 6, "#d8d8d8");
  text(ctx, copy.brand, cx, y + 78, 36, ON_MACHINE, 700, "center");
  const prog = finish ? 1 : clamp((t - 0.6) / (processEnd - 0.6));
  box(ctx, x + 48, y + 108, w - 96, 7, 4, "#3a3a3a");
  box(ctx, x + 48, y + 108, (w - 96) * prog, 7, 4, "#e8e8e8");
  const status = finish ? copy.finishLine(total) : active ? copy.machineWork : copy.machineIdle;
  text(ctx, status, cx, y + 152, 16, "#d0d0d0", 500, "center");
  box(ctx, cx - 28, y + h - 8, 56, 14, 7, "#e8e8e8");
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

function drawDesktopScene(ctx: CanvasRenderingContext2D, t: number, materials: SceneMaterials) {
  const { width, height } = DESKTOP_SCENE;
  const hooks = materials.hooks.slice(0, HOOK_COUNT);
  const hookN = Math.max(1, hooks.length);
  const backN = Math.max(1, materials.images.length || BACKING_COUNT);
  const total = Math.min(TOTAL_REELS, hookN * backN);
  const arrived = readyCount(t, total);
  const processEnd = processDuration(total);
  const finish = t > processEnd + 0.25;
  const copy = materials.copy;

  ctx.fillStyle = STAGE;
  ctx.fillRect(0, 0, width, height);

  const leftX = 40;
  const leftW = 400;
  const tray = DESKTOP_HOOK_TRAY;
  const backsPanel = { x: leftX, y: 350, w: leftW, h: 288, r: 18 };
  box(ctx, tray.panel.x, tray.panel.y, tray.panel.w, tray.panel.h, tray.panel.r, PAPER, LINE);
  panelHeader(ctx, leftX, 18, leftW, copy.hooksTitle, copy.hooksSub, hookN);

  box(ctx, backsPanel.x, backsPanel.y, backsPanel.w, backsPanel.h, backsPanel.r, PAPER, LINE);
  panelHeader(ctx, leftX, 350, leftW, copy.backsTitle, copy.backsSub, backN);
  const pileCols = 5;
  const pileRows = 3;

  const rightX = 1048;
  const rightW = 512;
  box(ctx, rightX, 18, rightW, 620, 18, PAPER, LINE);
  panelHeader(ctx, rightX, 18, rightW, copy.readyTitle, "", arrived);

  const machineX = 744;
  const machineY = 300;

  // Летящие исходники рисуем в два прохода: внутри плитки (обрезка) и снаружи, чтобы они не вылезали поверх сетки.
  const intake: IntakeSprite[] = [];
  const [intakeFirst, intakeLast] = intakeRange(t, total);
  for (let i = intakeFirst; i <= intakeLast; i += 1) {
    const q = intakeProgress(t, i);
    if (q <= 0 || q >= 1) continue;
    const e = ease(q);
    if (i % 2 === 0) {
      const s = hookSlotCenter(tray, i >> 1);
      const sc = intakeShrink(q, 0.18);
      intake.push({
        kind: "hook",
        x: mix(s.x, machineX - 140, e),
        y: mix(s.y, machineY - 20, e),
        w: tray.cardW * sc,
        h: tray.cardH * sc,
        label: hookLabel(hooks, i),
      });
    } else {
      const col = (i >> 1) % 5;
      const sx = leftX + 48 + col * 74;
      const sy = 430 + ((i >> 1) % 3) * 58;
      const sc = intakeShrink(q, 0.2);
      intake.push({
        kind: "back",
        x: mix(sx, machineX - 120, e),
        y: mix(sy, machineY + 30, e),
        w: 70 * sc,
        h: 114 * sc,
        image: imageAt(materials.images, i),
        ang: (rand(i) - 0.5) * 0.2 * (1 - e),
      });
    }
  }

  ctx.save();
  const hooksBody = panelBody(tray.panel);
  clipRound(ctx, hooksBody.x, hooksBody.y, hooksBody.w, hooksBody.h, hooksBody.r);
  for (let i = 0; i < tray.cols * tray.rows; i += 1) {
    const s = hookSlotCenter(tray, i);
    drawHookCard(ctx, s.x, s.y, tray.cardW, tray.cardH, hookLabel(hooks, i));
  }
  ctx.restore();

  ctx.save();
  const backsBody = panelBody(backsPanel);
  clipRound(ctx, backsBody.x, backsBody.y, backsBody.w, backsBody.h, backsBody.r);
  for (let i = pileCols * pileRows - 1; i >= 0; i -= 1) {
    const col = i % pileCols;
    const row = Math.floor(i / pileCols);
    const x = leftX + 48 + col * 74;
    const y = 430 + row * 58;
    const ang = (rand(i + 9) - 0.5) * 0.22;
    drawPhotoCard(ctx, x, y, 70, 114, imageAt(materials.images, i), ang);
  }
  ctx.restore();

  ctx.save();
  clipOutsidePanels(ctx, width, height, [tray.panel, backsPanel]);
  for (const sprite of intake) drawIntakeSprite(ctx, sprite);
  ctx.restore();

  drawDesktopMachine(ctx, machineX, machineY, t, total, copy);

  // Готовые рилсы: только видимое окно последних карточек.
  const cols = 8;
  const rows = 6;
  const capacity = cols * rows;
  const cardW = 50;
  const cardH = 78;
  const gridX = rightX + 28;
  const gridY = 70;
  const gapX = (rightW - 56 - cols * cardW) / Math.max(1, cols - 1);
  const gapY = 6;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(rightX + 8, 58, rightW - 16, 530, 12);
  ctx.clip();
  const first = Math.max(0, arrived - capacity);
  for (let i = first; i < arrived; i += 1) {
    const local = i - first;
    const start = reelStart(i);
    const q = clamp((t - start) / FLOW.outputDuration);
    const settle = ease(q);
    const col = local % cols;
    const row = Math.floor(local / cols);
    const tx = gridX + col * (cardW + gapX) + cardW / 2;
    const ty = gridY + row * (cardH + gapY) + cardH / 2;
    const launch = clamp(q / 0.28);
    const x = q < 0.28 ? mix(machineX + 140, tx, ease(launch)) : mix(machineX + 140, tx, 1);
    const y = mix(machineY + 40, ty, settle);
    const w = mix(36, cardW, settle);
    const h = mix(58, cardH, settle);
    const rec = recipeFor(i, hookN, backN);
    const ang = (rand(i + 14) - 0.5) * 0.12 * (1 - settle * 0.7);
    drawPhotoCard(ctx, x, y, w, h, imageAt(materials.images, rec.back), ang, hookLabel(hooks, rec.hook));
  }

  ctx.restore();
  if (arrived === 0) {
    text(ctx, copy.gridHint, rightX + 24, 616, 12, MUTED, 500);
  } else if (finish) {
    box(ctx, rightX + 20, 598, rightW - 40, 26, 10, "#eef3ee");
    text(ctx, copy.gridDone, rightX + rightW / 2, 616, 12, GOOD, 600, "center");
  } else {
    text(ctx, copy.gridHint, rightX + 24, 616, 12, MUTED, 500);
  }

  const formula = `${countLabel(hookN, copy.hookOne, copy.hookFew, copy.hookMany)}  ×  ${countLabel(
    backN,
    copy.backOne,
    copy.backFew,
    copy.backMany,
  )}  =  ${total} ${copy.reelsWord}`;
  text(ctx, formula, 48, 690, 16, INK, 500);
  text(ctx, copy.tagline, 1552, 690, 14, MUTED, 400, "right");
}

function drawMobileScene(ctx: CanvasRenderingContext2D, t: number, materials: SceneMaterials) {
  const { width, height } = MOBILE_SCENE;
  const hooks = materials.hooks.slice(0, HOOK_COUNT);
  const hookN = Math.max(1, hooks.length);
  const backN = Math.max(1, materials.images.length || BACKING_COUNT);
  const total = Math.min(TOTAL_REELS, hookN * backN);
  const arrived = readyCount(t, total);
  const processEnd = processDuration(total);
  const finish = t > processEnd + 0.25;
  const copy = materials.copy;

  ctx.fillStyle = STAGE;
  ctx.fillRect(0, 0, width, height);

  const tray = MOBILE_HOOK_TRAY;
  const backsPanel = { x: 364, y: 12, w: 340, h: 188, r: 18 };
  box(ctx, tray.panel.x, tray.panel.y, tray.panel.w, tray.panel.h, tray.panel.r, PAPER, LINE);
  text(ctx, countLabel(hookN, copy.hookOne, copy.hookFew, copy.hookMany), 186, 42, 20, INK, 700, "center");
  text(ctx, copy.hooksSub, 186, 60, 9, MUTED, 500, "center");

  box(ctx, backsPanel.x, backsPanel.y, backsPanel.w, backsPanel.h, backsPanel.r, PAPER, LINE);
  text(ctx, countLabel(backN, copy.backOne, copy.backFew, copy.backMany), 534, 42, 20, INK, 700, "center");
  text(ctx, copy.backsSub, 534, 60, 9, MUTED, 500, "center");

  chevrons(ctx, 360, 210);

  const machineX = 360;
  const machineY = 328;

  const intake: IntakeSprite[] = [];
  const [mobFirst, mobLast] = intakeRange(t, total);
  for (let i = mobFirst; i <= mobLast; i += 1) {
    const q = intakeProgress(t, i);
    if (q <= 0 || q >= 1) continue;
    const e = ease(q);
    if (i % 2 === 0) {
      const s = hookSlotCenter(tray, i >> 1);
      const sc = intakeShrink(q, 0.16);
      intake.push({
        kind: "hook",
        x: mix(s.x, machineX - 60, e),
        y: mix(s.y, machineY - 90, e),
        w: tray.cardW * sc,
        h: tray.cardH * sc,
        label: hookLabel(hooks, i),
      });
    } else {
      const sx = 404 + ((i >> 1) % 5) * 58;
      const sy = 128;
      const sc = intakeShrink(q, 0.18);
      intake.push({
        kind: "back",
        x: mix(sx, machineX + 60, e),
        y: mix(sy, machineY - 90, e),
        w: 62 * sc,
        h: 100 * sc,
        image: imageAt(materials.images, i),
        ang: 0,
      });
    }
  }

  ctx.save();
  const hooksBody = panelBody(tray.panel);
  clipRound(ctx, hooksBody.x, hooksBody.y, hooksBody.w, hooksBody.h, hooksBody.r);
  for (let i = 0; i < tray.cols * tray.rows; i += 1) {
    const s = hookSlotCenter(tray, i);
    drawHookCard(ctx, s.x, s.y, tray.cardW, tray.cardH, hookLabel(hooks, i));
  }
  ctx.restore();

  ctx.save();
  const backsBody = panelBody(backsPanel);
  clipRound(ctx, backsBody.x, backsBody.y, backsBody.w, backsBody.h, backsBody.r);
  for (let i = 4; i >= 0; i -= 1) {
    const x = 404 + i * 58;
    const y = 128;
    drawPhotoCard(ctx, x, y, 62, 100, imageAt(materials.images, i), (rand(i + 3) - 0.5) * 0.2);
  }
  ctx.restore();

  ctx.save();
  clipOutsidePanels(ctx, width, height, [tray.panel, backsPanel]);
  for (const sprite of intake) drawIntakeSprite(ctx, sprite);
  ctx.restore();

  drawMobileMachine(ctx, machineX, machineY, t, total, copy);
  chevrons(ctx, 360, 424);

  const cols = 6;
  const rows = 4;
  const capacity = cols * rows;
  const cardW = 88;
  const cardH = 124;
  const rowStep = cardH * 0.4;
  const gridLeft = 28;
  const gridTop = 468;
  const first = Math.max(0, arrived - capacity);
  if (arrived === 0) {
    for (let j = 0; j < cols; j += 1) {
      box(ctx, gridLeft + j * (cardW + 10), gridTop, cardW, cardH, 10, "#efefef");
    }
  }
  for (let i = first; i < arrived; i += 1) {
    const local = i - first;
    const start = reelStart(i);
    const q = clamp((t - start) / Math.max(FLOW.outputDuration, 0.08));
    const settle = ease(q);
    const col = local % cols;
    const row = Math.floor(local / cols);
    const tx = gridLeft + col * (cardW + 10) + cardW / 2;
    const ty = gridTop + row * rowStep + cardH / 2;
    const x = mix(machineX, tx, settle);
    const y = mix(machineY + 80, ty, settle);
    const rec = recipeFor(i, hookN, backN);
    const ang = (rand(i + 21) - 0.5) * 0.1 * (1 - settle * 0.75);
    drawPhotoCard(
      ctx,
      x,
      y,
      mix(40, cardW, settle),
      mix(64, cardH, settle),
      imageAt(materials.images, rec.back),
      ang,
      hookLabel(hooks, rec.hook),
    );
  }
  void height;
}

export function drawAssemblyScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  materials: SceneMaterials,
  mobile: boolean,
) {
  if (mobile) drawMobileScene(ctx, t, materials);
  else drawDesktopScene(ctx, t, materials);
}
