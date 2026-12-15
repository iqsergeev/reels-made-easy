/**
 * Карусели «с продолжением» (1.487): рисуем слайд 1080x1350 на canvas. Разбиение берём из carousel-flow.ts,
 * сами ничего не переносим - только рисуем. Связка между слайдами: окно редактора и кольцо фона уходят за край
 * и продолжаются на следующем слайде, срезанная строка кода, «…» и «дальше →» в тексте.
 */
import { FONTS, type CarouselDoc } from "./carousel";
import {
  FLOW_GEOM as G,
  FLOW_PALETTES,
  highlight,
  layoutFlow,
  pageHeight,
  paraGap,
  textWidth,
  wrapText,
  type CodePage,
  type CodeRow,
  type FlowLayout,
  type FlowSpec,
  type Palette,
  type TextPage,
} from "./carousel-flow";

export const MONO_FAMILY =
  '"JetBrains Mono", "SFMono-Regular", Menlo, Consolas, "DejaVu Sans Mono", monospace';
const SANS = FONTS.inter.family;
const SERIF = 'Georgia, "Times New Roman", serif';

const cache = new Map<string, FlowLayout>();
/** Разбиение слайдов (с кэшем: превью перерисовываются часто). */
export function flowLayoutCached(spec: FlowSpec): FlowLayout {
  const key = JSON.stringify([spec.mode, spec.style, spec.body, spec.pages]);
  let l = cache.get(key);
  if (!l) {
    l = layoutFlow(spec);
    if (cache.size > 20) cache.clear();
    cache.set(key, l);
  }
  return l;
}

/** Тот же цвет, но прозрачный: градиент в прозрачность без серой полосы на светлом фоне. */
export function clear(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "rgba(0,0,0,0)";
  const n = parseInt(m[1]!, 16);
  return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + ",0)";
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Строка, которая на настоящем шрифте вдруг шире места, сжимается по горизонтали - за край не вылезает. */
function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number) {
  const w = ctx.measureText(text).width;
  if (w <= maxW || w === 0) {
    ctx.fillText(text, x, y);
    return;
  }
  ctx.save();
  const k = maxW / w;
  const align = ctx.textAlign;
  const ox = align === "right" ? x : align === "center" ? x : x;
  ctx.translate(ox, y);
  ctx.scale(k, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Кольцо фона на стыке слайдов: половина здесь, половина на соседнем - при листании фон «перетекает». */
function seamRing(ctx: CanvasRenderingContext2D, pal: Palette, seam: number, x: number) {
  const y = 330 + ((seam * 337) % 640);
  const r = 230 + ((seam * 71) % 90);
  ctx.save();
  ctx.globalAlpha = 0.13;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 34;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  ctx.arc(x, y, r - 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function background(
  ctx: CanvasRenderingContext2D,
  spec: FlowSpec,
  pal: Palette,
  index: number,
  total: number,
) {
  const g = ctx.createLinearGradient(0, 0, G.W, G.H);
  g.addColorStop(0, pal.bg);
  g.addColorStop(1, pal.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, G.W, G.H);
  if (spec.style === "terminal") {
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = pal.text;
    for (let y = 36; y < G.H; y += 44) for (let x = 36; x < G.W; x += 44) ctx.fillRect(x, y, 3, 3);
    ctx.restore();
  } else if (spec.style === "paper") {
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = pal.text;
    // Детерминированное «зерно» бумаги.
    let s = 7 + index * 13;
    for (let i = 0; i < 900; i++) {
      s = (s * 9301 + 49297) % 233280;
      const x = (s / 233280) * G.W;
      s = (s * 9301 + 49297) % 233280;
      const y = (s / 233280) * G.H;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.restore();
  }
  if (index < total - 1) seamRing(ctx, pal, index, G.W);
  if (index > 0) seamRing(ctx, pal, index - 1, 0);
}

function header(
  ctx: CanvasRenderingContext2D,
  pal: Palette,
  left: string,
  index: number,
  total: number,
  showNumber: boolean,
) {
  ctx.textBaseline = "alphabetic";
  ctx.font = "500 26px " + MONO_FAMILY;
  ctx.fillStyle = pal.muted;
  ctx.textAlign = "left";
  if (left) fitText(ctx, left, G.pad, 120, G.W - G.pad * 2 - 160);
  if (showNumber) {
    ctx.textAlign = "right";
    ctx.fillText(
      String(index + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0"),
      G.W - G.pad,
      120,
    );
  }
}

function footer(ctx: CanvasRenderingContext2D, pal: Palette, username: string, hint: string) {
  ctx.textBaseline = "alphabetic";
  if (username) {
    ctx.font = "600 30px " + SANS;
    ctx.fillStyle = pal.muted;
    ctx.textAlign = "left";
    fitText(ctx, username.startsWith("@") ? username : "@" + username, G.pad, G.H - 84, 520);
  }
  if (hint) {
    ctx.font = "700 30px " + SANS;
    ctx.fillStyle = pal.accent;
    ctx.textAlign = "right";
    ctx.fillText(hint, G.W - G.pad, G.H - 84);
  }
}

/** Заголовок обложки и финала: автоподбор кегля, без висячих предлогов (тот же перенос, что у тела). */
function bigText(
  ctx: CanvasRenderingContext2D,
  text: string,
  o: {
    y: number;
    maxLines: number;
    sizes: number[];
    weight: number;
    serif: boolean;
    color: string;
    emColor: string;
    maxW?: number;
  },
): number {
  const maxW = o.maxW ?? G.W - G.pad * 2;
  let size = o.sizes[o.sizes.length - 1]!;
  let lines = wrapText(text, size, maxW, o.serif ? "serif" : "sans");
  for (const s of o.sizes) {
    const l = wrapText(text, s, maxW, o.serif ? "serif" : "sans");
    if (l.length <= o.maxLines) {
      size = s;
      lines = l;
      break;
    }
  }
  const lh = Math.round(size * 1.1);
  ctx.font = o.weight + " " + size + "px " + (o.serif ? SERIF : SANS);
  ctx.textAlign = "left";
  let y = o.y;
  for (const line of lines.slice(0, o.maxLines + 1)) {
    y += lh;
    drawWords(ctx, line.words, G.pad, y - lh * 0.2, maxW, o.color, o.emColor, false);
  }
  return y;
}

/** Слова строки по одному: акцентные - цветом (на «бумаге» - ещё и маркером). */
function drawWords(
  ctx: CanvasRenderingContext2D,
  words: { text: string; em: boolean }[],
  x0: number,
  y: number,
  maxW: number,
  color: string,
  emColor: string,
  marker: boolean,
  size = 0,
) {
  const space = ctx.measureText(" ").width;
  const full = ctx.measureText(words.map((w) => w.text).join(" ")).width;
  const k = full > maxW ? maxW / full : 1;
  ctx.save();
  ctx.translate(x0, y);
  ctx.scale(k, 1);
  let x = 0;
  for (const w of words) {
    const ww = ctx.measureText(w.text).width;
    if (w.em && marker && size) {
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = emColor;
      ctx.fillRect(x - 4, -size * 0.36, ww + 8, size * 0.5);
      ctx.restore();
    }
    ctx.fillStyle = w.em && !marker ? emColor : color;
    ctx.fillText(w.text, x, 0);
    x += ww + space;
  }
  ctx.restore();
}

// ---------- Код ----------

function codeRow(
  ctx: CanvasRenderingContext2D,
  pal: Palette,
  row: CodeRow,
  lang: string,
  y: number,
  size: number,
) {
  const gx = G.pad + G.winPadX;
  const charW = 0.6 * size;
  ctx.textAlign = "right";
  ctx.fillStyle = pal.gutter;
  ctx.font = "400 " + size + "px " + MONO_FAMILY;
  ctx.fillText(row.num === null ? "·" : String(row.num), gx + charW * G.gutterCols, y);
  ctx.textAlign = "left";
  let x = gx + charW * (G.gutterCols + 1);
  const maxX = G.W - G.pad - G.winPadX;
  for (const t of highlight(row.text, lang)) {
    ctx.fillStyle = pal.code[t.kind];
    ctx.font =
      (t.kind === "kw" ? "700 " : t.kind === "com" ? "italic 400 " : "400 ") +
      size +
      "px " +
      MONO_FAMILY;
    // Моноширинный шрифт: позицию считаем по сетке символов, а не по фактической ширине - колонки ровные.
    for (const ch of t.text) {
      if (x + charW > maxX + 1) return;
      ctx.fillText(ch, x, y);
      x += charW;
    }
  }
}

/** Окно одной высоты на всех слайдах (по самой длинной странице) и по центру между шапкой и подвалом. */
export function codeWindowBox(lay: FlowLayout): { top: number; bottom: number } {
  const rows = Math.max(1, ...lay.pages.map((p) => (p.kind === "code" ? p.rows.length : 0)));
  const h = Math.min(
    G.winBottom - G.winTop,
    G.winBar + G.winPadY * 2 + (rows + 1) * lay.lineHeight - Math.round(lay.lineHeight * 0.3),
  );
  const top = Math.round(G.winTop + (G.winBottom - G.winTop - h) / 2);
  return { top, bottom: top + h };
}

function codeWindow(
  ctx: CanvasRenderingContext2D,
  spec: FlowSpec,
  pal: Palette,
  page: CodePage,
  lay: FlowLayout,
  pi: number,
  pages: number,
) {
  const first = pi === 0;
  const last = pi === pages - 1;
  const x0 = first ? G.pad : -40;
  const x1 = last ? G.W - G.pad : G.W + 40;
  const { top, bottom } = codeWindowBox(lay);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = pal.win;
  roundRect(ctx, x0, top, x1 - x0, bottom - top, 28);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = pal.winBorder;
  ctx.lineWidth = 2;
  roundRect(ctx, x0, top, x1 - x0, bottom - top, 28);
  ctx.stroke();
  // Полоса окна.
  ctx.save();
  roundRect(ctx, x0, top, x1 - x0, bottom - top, 28);
  ctx.clip();
  ctx.fillStyle = pal.winBar;
  ctx.fillRect(x0, top, x1 - x0, G.winBar);
  ctx.fillStyle = pal.winBorder;
  ctx.fillRect(x0, top + G.winBar - 2, x1 - x0, 2);
  ctx.restore();
  const by = top + G.winBar / 2;
  if (first) {
    [pal.accent, pal.gutter, pal.muted].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(G.pad + 34 + i * 30, by, 9, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.font = "500 24px " + MONO_FAMILY;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.muted;
  const firstNum = page.rows.find((r) => r.num !== null)?.num ?? 1;
  const lastNum = [...page.rows].reverse().find((r) => r.num !== null)?.num ?? firstNum;
  const file = spec.file || "code" + (spec.lang ? "." + spec.lang : "");
  const tab = first ? file : file + "  ·  строки " + firstNum + "-" + lastNum;
  fitText(ctx, tab, G.pad + (first ? 140 : 28), by, G.W - G.pad * 2 - 200);
  if (spec.lang) {
    ctx.textAlign = "right";
    ctx.fillStyle = pal.gutter;
    ctx.fillText(spec.lang.toUpperCase(), G.W - G.pad - 28, by);
  }
  ctx.textBaseline = "alphabetic";
  // Строки.
  const lh = lay.lineHeight;
  const size = lay.size;
  const y0 = top + G.winBar + G.winPadY;
  page.rows.forEach((row, i) => codeRow(ctx, pal, row, spec.lang, y0 + i * lh + lh * 0.72, size));
  if (page.peek) {
    // Строка следующего слайда: видна верхняя половина, низ срезан краем окна и растворяется.
    const py = y0 + page.rows.length * lh;
    const cut = Math.min(bottom - 6, py + lh * 0.62);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, py, G.W, cut - py);
    ctx.clip();
    ctx.globalAlpha = 0.85;
    codeRow(ctx, pal, page.peek, spec.lang, py + lh * 0.72, size);
    ctx.restore();
    const fade = ctx.createLinearGradient(0, py, 0, cut);
    fade.addColorStop(0, clear(pal.win));
    ctx.save();
    ctx.globalAlpha = 0.9;
    fade.addColorStop(1, pal.win);
    ctx.fillStyle = fade;
    ctx.fillRect(G.pad + 4, py, G.W - G.pad - 4, cut - py);
    ctx.restore();
  }
  // Стрелка на стыке: половина на этом слайде, половина - на следующем.
  if (!last) seamArrow(ctx, pal, G.W, (top + bottom) / 2, "right");
  if (!first) seamArrow(ctx, pal, 0, (top + bottom) / 2, "left");
}

function seamArrow(
  ctx: CanvasRenderingContext2D,
  pal: Palette,
  x: number,
  y: number,
  side: "left" | "right",
) {
  ctx.save();
  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  ctx.arc(x, y, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.accentText;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Половина стрелки видна с каждой стороны стыка.
  const ax = side === "right" ? x - 26 : x + 4;
  ctx.beginPath();
  if (side === "right") {
    ctx.moveTo(ax - 4, y);
    ctx.lineTo(x, y);
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(ax + 8, y);
    ctx.moveTo(ax - 4, y - 12);
    ctx.lineTo(ax + 8, y);
    ctx.lineTo(ax - 4, y + 12);
  }
  ctx.stroke();
  ctx.restore();
}

// ---------- Текст ----------

/** Блок текста по центру между шапкой и подвалом, сдвиг один на все слайды - строки стоят на одной высоте. */
export function textOffset(lay: FlowLayout): number {
  const maxH = Math.max(
    0,
    ...lay.pages.map((p) => (p.kind === "text" ? pageHeight(p.lines, lay.lineHeight) : 0)),
  );
  return Math.max(0, Math.round((G.textBottom - G.textTop - maxH) / 2));
}

function textPage(
  ctx: CanvasRenderingContext2D,
  spec: FlowSpec,
  pal: Palette,
  page: TextPage,
  lay: FlowLayout,
  pi: number,
) {
  const size = lay.size;
  const lh = lay.lineHeight;
  const top = G.textTop + textOffset(lay);
  const maxW = G.W - G.pad * 2;
  ctx.font = (pal.serif ? "400 " : "500 ") + size + "px " + (pal.serif ? SERIF : SANS);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  if (pi === 0) {
    // Открывающая кавычка - мысль начинается здесь.
    ctx.save();
    ctx.font = "700 200px " + SERIF;
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.9;
    ctx.fillText("«", G.pad - 10, top - 20);
    ctx.restore();
    ctx.font = (pal.serif ? "400 " : "500 ") + size + "px " + (pal.serif ? SERIF : SANS);
  }
  let y = top;
  page.lines.forEach((line, i) => {
    y += lh;
    const words =
      i === 0 && page.contFromPrev ? [{ text: "…", em: false }, ...line.words] : line.words;
    drawWords(
      ctx,
      words,
      G.pad,
      y - lh * 0.24,
      maxW,
      pal.text,
      pal.accent,
      spec.style === "paper",
      size,
    );
    if (line.paraEnd && i < page.lines.length - 1) y += paraGap(lh);
  });
  if (page.contToNext) {
    ctx.font = "500 " + size + "px " + (pal.serif ? SERIF : SANS);
    ctx.fillStyle = pal.muted;
    ctx.textAlign = "left";
    const last = page.lines[page.lines.length - 1]!;
    const w = ctx.measureText(last.words.map((x) => x.text).join(" ")).width;
    if (G.pad + w + 40 < G.W - G.pad) ctx.fillText("…", G.pad + w + 6, y - lh * 0.24);
  }
}

// ---------- Обложка и финал ----------

function cover(
  ctx: CanvasRenderingContext2D,
  spec: FlowSpec,
  pal: Palette,
  lay: FlowLayout,
  doc: CarouselDoc,
) {
  const chip =
    spec.mode === "code"
      ? "КОД" + (spec.lang ? " · " + spec.lang.toUpperCase() : "")
      : "ЧИТАТЬ ДО КОНЦА";
  ctx.font = "700 26px " + MONO_FAMILY;
  const cw = ctx.measureText(chip).width + 44;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 3;
  roundRect(ctx, G.pad, 96, cw, 56, 28);
  ctx.stroke();
  ctx.fillStyle = pal.accent;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(chip, G.pad + 22, 125);
  ctx.textBaseline = "alphabetic";
  const titleSerif = spec.mode === "text" && pal.serif;
  if (spec.mode === "code") {
    let y = bigText(ctx, spec.title, {
      y: 220,
      maxLines: 4,
      sizes: [104, 96, 88, 80, 72, 64],
      weight: 800,
      serif: false,
      color: pal.text,
      emColor: pal.accent,
    });
    if (spec.subtitle) {
      ctx.font = "500 38px " + SANS;
      ctx.fillStyle = pal.muted;
      for (const l of wrapText(spec.subtitle, 38, G.W - G.pad * 2, "sans").slice(0, 2)) {
        y += 54;
        drawWords(ctx, l.words, G.pad, y, G.W - G.pad * 2, pal.muted, pal.accent, false);
      }
    }
    // Окно редактора выглядывает снизу: первые строки кода, дальше - на следующем слайде.
    const top = Math.max(y + 110, G.H - 440);
    ctx.font = "700 30px " + SANS;
    ctx.fillStyle = pal.accent;
    ctx.textAlign = "right";
    ctx.fillText("листай →", G.W - G.pad, top - 30);
    const nick = doc.slides[0]?.username ?? "";
    if (nick) {
      ctx.font = "600 28px " + SANS;
      ctx.fillStyle = pal.muted;
      fitText(ctx, nick.startsWith("@") ? nick : "@" + nick, G.W - G.pad, 135, 420);
    }
    ctx.textAlign = "left";
    ctx.save();
    ctx.fillStyle = pal.win;
    roundRect(ctx, G.pad, top, G.W - G.pad + 60, 600, 28);
    ctx.fill();
    ctx.strokeStyle = pal.winBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.rect(0, top, G.W, G.H - top);
    ctx.clip();
    ctx.fillStyle = pal.winBar;
    ctx.fillRect(G.pad, top, G.W, G.winBar);
    [pal.accent, pal.gutter, pal.muted].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(G.pad + 34 + i * 30, top + G.winBar / 2, 9, 0, Math.PI * 2);
      ctx.fill();
    });
    const page = lay.pages[0];
    if (page && page.kind === "code") {
      page.rows
        .slice(0, 6)
        .forEach((row, i) =>
          codeRow(
            ctx,
            pal,
            row,
            spec.lang,
            top + G.winBar + G.winPadY + i * lay.lineHeight + lay.lineHeight * 0.72,
            lay.size,
          ),
        );
    }
    const fade = ctx.createLinearGradient(0, top + 120, 0, G.H);
    fade.addColorStop(0, clear(pal.bg2));
    fade.addColorStop(1, pal.bg2);
    ctx.fillStyle = fade;
    ctx.fillRect(0, top + 60, G.W, G.H - top);
    ctx.restore();
    return;
  } else {
    ctx.save();
    ctx.font = "700 320px " + SERIF;
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.95;
    ctx.fillText("«", G.pad - 18, 520);
    ctx.restore();
    let y = bigText(ctx, spec.title, {
      y: 560,
      maxLines: 5,
      sizes: [100, 92, 84, 76, 68, 60],
      weight: titleSerif ? 700 : 800,
      serif: titleSerif,
      color: pal.text,
      emColor: pal.accent,
    });
    if (spec.subtitle) {
      ctx.font = "500 38px " + SANS;
      for (const l of wrapText(spec.subtitle, 38, G.W - G.pad * 2, "sans").slice(0, 2)) {
        y += 56;
        drawWords(ctx, l.words, G.pad, y, G.W - G.pad * 2, pal.muted, pal.accent, false);
      }
    }
  }
  footer(ctx, pal, doc.slides[0]?.username ?? "", "листай →");
}

function finale(
  ctx: CanvasRenderingContext2D,
  spec: FlowSpec,
  pal: Palette,
  lay: FlowLayout,
  doc: CarouselDoc,
) {
  let y = 300;
  if (spec.mode === "code") {
    // Низ окна редактора сверху: последние строки и закрытие окна.
    const lastPage = lay.pages[lay.pages.length - 1];
    const rows = lastPage && lastPage.kind === "code" ? lastPage.rows.slice(-3) : [];
    const h = G.winPadY + rows.length * lay.lineHeight + G.winPadY;
    ctx.save();
    ctx.fillStyle = pal.win;
    roundRect(ctx, -40, -60, G.W - G.pad + 40, 60 + 40 + h, 28);
    ctx.fill();
    ctx.strokeStyle = pal.winBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    rows.forEach((row, i) =>
      codeRow(
        ctx,
        pal,
        row,
        spec.lang,
        40 + G.winPadY + i * lay.lineHeight + lay.lineHeight * 0.72,
        lay.size,
      ),
    );
    const fade = ctx.createLinearGradient(0, 0, 0, 120);
    fade.addColorStop(0, pal.win);
    fade.addColorStop(1, clear(pal.win));
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, G.W - G.pad, 110);
    ctx.restore();
    y = 40 + h + 160;
  } else {
    ctx.save();
    ctx.font = "700 320px " + SERIF;
    ctx.fillStyle = pal.accent;
    ctx.textAlign = "right";
    ctx.fillText("»", G.W - G.pad + 10, 440);
    ctx.restore();
    y = 470;
  }
  const textSerif = spec.mode === "text" && pal.serif;
  y = bigText(ctx, spec.outro || "Сохрани, чтобы не потерять.", {
    y,
    maxLines: 5,
    sizes: [76, 70, 64, 58, 52],
    weight: textSerif ? 700 : 800,
    serif: textSerif,
    color: pal.text,
    emColor: pal.accent,
  });
  const cta = doc.slides[doc.slides.length - 1]?.cta || spec.cta;
  if (cta) {
    y += 70;
    ctx.font = "700 40px " + SANS;
    const w = Math.min(G.W - G.pad * 2, ctx.measureText(cta).width + 100);
    ctx.fillStyle = pal.accent;
    roundRect(ctx, G.pad, y, w, 96, 48);
    ctx.fill();
    ctx.fillStyle = pal.accentText;
    ctx.textAlign = "center";
    fitText(ctx, cta, G.pad + w / 2, y + 62, w - 40);
  }
  footer(ctx, pal, doc.slides[0]?.username ?? "", "");
}

export function drawFlowSlide(
  ctx: CanvasRenderingContext2D,
  doc: CarouselDoc,
  index: number,
): void {
  const spec = doc.flow;
  if (!spec) return;
  const pal = FLOW_PALETTES[spec.style];
  const lay = flowLayoutCached(spec);
  const pages = lay.pages.length;
  const total = pages + 2;
  const i = Math.max(0, Math.min(total - 1, index));
  background(ctx, spec, pal, i, total);
  const showNumber = doc.slides[0]?.showNumber !== false;
  if (i === 0) return cover(ctx, spec, pal, lay, doc);
  if (i === total - 1) {
    header(ctx, pal, "", i, total, showNumber);
    return finale(ctx, spec, pal, lay, doc);
  }
  const page = lay.pages[i - 1]!;
  if (page.kind === "code") {
    header(ctx, pal, spec.title, i, total, showNumber);
    codeWindow(ctx, spec, pal, page, lay, i - 1, pages);
    footer(ctx, pal, doc.slides[0]?.username ?? "", "");
  } else {
    header(ctx, pal, spec.title, i, total, showNumber);
    textPage(ctx, spec, pal, page, lay, i - 1);
    footer(
      ctx,
      pal,
      doc.slides[0]?.username ?? "",
      page.contToNext || i < total - 2 ? "дальше →" : "",
    );
  }
}
