/**
 * Макеты слайдов карусели по мотивам редакционного шаблона: акцентный второй слайд,
 * крупная цифра (.big-num), статистика (.stats), сравнение в две колонки и чек-лист.
 * Рисуется поверх палитры документа или фото-фона, 1080x1350 / 1080x1080.
 */
import { PALETTES, type CarouselSlide, type FontId, type PaletteId } from "./carousel";
import { sanitizeDashes } from "./hook-text";
import type { SlideLayout } from "./carousel-structure";
export { isStructuredLayout } from "./carousel-structure";
import type { VNode } from "./carousel-satori-presets.server";

export type CarouselAspect = "3:4" | "4:5" | "1:1";
type EditorialTheme = {
  text: string;
  muted: string;
  surface: string;
  border: string;
  accent: string;
  accentText: string;
  bgStart: string;
  bgEnd: string;
  isLight: boolean;
};

function themeFor(id: PaletteId | undefined): EditorialTheme {
  const p = PALETTES[id ?? "night"] ?? PALETTES.night;
  const isLight = id === "snow";
  return {
    text: p.text,
    muted: p.muted,
    surface: isLight ? "rgba(20,20,20,0.04)" : "rgba(255,255,255,0.06)",
    border: isLight ? "rgba(20,20,20,0.16)" : "rgba(255,255,255,0.16)",
    accent: p.accent,
    accentText: p.accentText,
    bgStart: p.bg,
    bgEnd: p.bg2,
    isLight,
  };
}


function h(type: string, style: Record<string, unknown>, ...children: (VNode | string | null | undefined | false)[]): VNode {
  const flat = children.filter((c): c is VNode | string => c !== null && c !== undefined && c !== false);
  return {
    type,
    props: {
      style: { boxSizing: "border-box", ...style },
      children: flat.length === 0 ? undefined : flat.length === 1 ? flat[0] : flat,
    },
  };
}

function headingFont(font: FontId | undefined): { family: string; weight: number } {
  if (font === "serif") return { family: "PT Serif", weight: 700 };
  if (font === "narrow") return { family: "Roboto Condensed", weight: 700 };
  return { family: "Inter", weight: 800 };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function titleSize(text: string, base: number): number {
  const len = text.length;
  if (len <= 24) return base;
  if (len <= 44) return Math.round(base * 0.86);
  if (len <= 70) return Math.round(base * 0.72);
  return Math.round(base * 0.6);
}

function bulletLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^(?:[-•*✓✔]|\d{1,2}[.)])\s+/, ""))
    .filter(Boolean);
}

export type LayoutRenderInput = {
  slide: CarouselSlide;
  index: number;
  total: number;
  label?: string | undefined;
  palette?: PaletteId | undefined;
  font?: FontId | undefined;
  aspect?: CarouselAspect | undefined;
  width: number;
  height: number;
  resolvedBg: string | null;
};

export function buildLayoutSlideTree(input: LayoutRenderInput): VNode {
  const slide = input.slide;
  const layout = slide.layout ?? "text";
  const aspect = input.aspect ?? "3:4";
  const { width, height } = input;
  const base: EditorialTheme = themeFor(input.palette);
  const hasPhoto = Boolean(input.resolvedBg);
  const theme: EditorialTheme = hasPhoto
    ? { ...base, text: "#ffffff", muted: "rgba(255,255,255,0.86)", surface: "rgba(255,255,255,0.10)", border: "rgba(255,255,255,0.28)", isLight: false }
    : base;
  const head = headingFont(input.font);
  const title = sanitizeDashes(slide.title).trim();
  const subtitle = sanitizeDashes(slide.subtitle).trim();
  const label = sanitizeDashes(input.label ?? "").trim().toUpperCase();
  const square = aspect === "1:1";

  const layers: VNode[] = [];
  if (hasPhoto && input.resolvedBg) {
    layers.push({
      type: "img",
      props: {
        src: input.resolvedBg,
        width,
        height,
        style: { position: "absolute", top: 0, left: 0, width: width + "px", height: height + "px", objectFit: "cover" },
      },
    });
    layers.push(
      h("div", {
        position: "absolute",
        top: 0,
        left: 0,
        width: width + "px",
        height: height + "px",
        backgroundImage: "linear-gradient(180deg, rgba(8,10,14,0.62) 0%, rgba(8,10,14,0.55) 50%, rgba(8,10,14,0.86) 100%)",
      }),
    );
  }

  const topBar = h(
    "div",
    { display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" },
    h(
      "div",
      { display: "flex", fontFamily: "Inter", fontSize: 26, fontWeight: 600, letterSpacing: 3, color: theme.muted },
      label,
    ),
    slide.showNumber
      ? h(
          "div",
          { display: "flex", fontFamily: head.family, fontSize: 30, fontWeight: 500, fontStyle: "italic", color: theme.muted },
          pad2(input.index + 1),
        )
      : null,
  );

  const titleNode = (base: number) =>
    h(
      "div",
      {
        display: "flex",
        fontFamily: head.family,
        fontWeight: head.weight,
        fontSize: titleSize(title, square ? Math.round(base * 0.86) : base),
        lineHeight: 1.06,
        letterSpacing: -1,
        color: theme.text,
      },
      title,
    );

  const bodyNode = (text: string, size = 40) =>
    text
      ? h(
          "div",
          { display: "flex", fontFamily: "Inter", fontSize: size, fontWeight: 500, lineHeight: 1.38, color: theme.muted, whiteSpace: "pre-wrap" },
          text,
        )
      : null;

  let main: VNode;
  if (layout === "number") {
    const num = sanitizeDashes(slide.bigNum ?? "").trim();
    const numSize = num.length <= 3 ? 340 : num.length <= 5 ? 270 : 200;
    main = h(
      "div",
      { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, gap: square ? 24 : 40 },
      titleNode(72),
      h(
        "div",
        {
          display: "flex",
          fontFamily: head.family,
          fontWeight: 800,
          fontSize: square ? Math.round(numSize * 0.75) : numSize,
          lineHeight: 0.88,
          letterSpacing: -6,
          color: theme.isLight ? theme.accent : theme.text,
        },
        num,
      ),
      bodyNode(subtitle.replace(num, "").replace(/^\s*[-:]\s*/, "").trim() || subtitle, 42),
    );
  } else if (layout === "stats" && slide.stats?.length) {
    main = h(
      "div",
      { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, gap: 40 },
      titleNode(76),
      h(
        "div",
        { display: "flex", flexDirection: "column", width: "100%", borderTop: "2px solid " + theme.border },
        ...slide.stats.map((row, i) =>
          h(
            "div",
            {
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              padding: "26px 0",
              borderBottom: "2px solid " + theme.border,
            },
            h("div", { display: "flex", fontFamily: head.family, fontSize: 48, fontStyle: i === 0 ? "normal" : "italic", fontWeight: 600, color: theme.text }, row.label),
            h("div", { display: "flex", fontFamily: "Inter", fontSize: 64, fontWeight: 700, color: i === 0 ? (theme.isLight ? theme.accent : theme.text) : theme.text }, row.value),
          ),
        ),
      ),
      bodyNode(subtitle, 36),
    );
  } else if (layout === "compare" && slide.compare) {
    const c = slide.compare;
    const box = (lbl: string, text: string, strong: boolean) =>
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
          minHeight: square ? 360 : 520,
          padding: 40,
          borderRadius: 20,
          backgroundColor: strong ? theme.accent : theme.surface,
          border: "2px solid " + (strong ? theme.accent : theme.border),
        },
        h(
          "div",
          {
            display: "flex",
            fontFamily: "Inter",
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: 2,
            textTransform: "uppercase",
            color: strong ? theme.accentText : theme.muted,
          },
          lbl,
        ),
        h(
          "div",
          { display: "flex", fontFamily: head.family, fontSize: 40, fontWeight: 600, lineHeight: 1.2, color: strong ? theme.accentText : theme.text },
          text,
        ),
      );
    main = h(
      "div",
      { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, gap: 48 },
      titleNode(76),
      h("div", { display: "flex", flexDirection: "row", gap: 28, width: "100%" }, box(c.leftLabel || "До", c.left, false), box(c.rightLabel || "После", c.right, true)),
      bodyNode(subtitle, 36),
    );
  } else if (layout === "checklist") {
    const items = (slide.items?.length ? slide.items : bulletLines(subtitle)).slice(0, 5);
    main = h(
      "div",
      { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, gap: 44 },
      titleNode(78),
      h(
        "div",
        { display: "flex", flexDirection: "column", width: "100%" },
        ...items.map((item, i) =>
          h(
            "div",
            {
              display: "flex",
              alignItems: "baseline",
              gap: 30,
              padding: "22px 0",
              borderBottom: i === items.length - 1 ? "none" : "1px solid " + theme.border,
            },
            h(
              "div",
              { display: "flex", minWidth: 90, fontFamily: head.family, fontSize: 68, fontWeight: 700, fontStyle: "italic", lineHeight: 1, color: theme.isLight ? theme.accent : theme.text },
              pad2(i + 1),
            ),
            h("div", { display: "flex", fontFamily: "Inter", fontSize: 38, fontWeight: 500, lineHeight: 1.3, color: theme.text }, item),
          ),
        ),
      ),
    );
  } else {
    // Акцентный слайд: крупный заголовок по центру и одно сильное утверждение.
    main = h(
      "div",
      { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, gap: 36 },
      h("div", { display: "flex", width: 120, height: 10, borderRadius: 5, backgroundColor: theme.isLight ? theme.accent : theme.text }),
      titleNode(96),
      bodyNode(subtitle, 46),
    );
  }

  const username = sanitizeDashes(slide.username).trim();
  const footer = username
    ? h(
        "div",
        { display: "flex", fontFamily: "Inter", fontSize: 30, fontWeight: 600, color: theme.muted },
        username.startsWith("@") ? username : "@" + username,
      )
    : h("div", { display: "flex" });

  return h(
    "div",
    {
      position: "relative",
      display: "flex",
      flexDirection: "column",
      width: width + "px",
      height: height + "px",
      padding: (square ? 60 : 84) + "px 84px",
      backgroundImage: "linear-gradient(135deg, " + base.bgStart + " 0%, " + base.bgEnd + " 100%)",
      overflow: "hidden",
    },
    ...layers,
    h(
      "div",
      { position: "relative", display: "flex", flexDirection: "column", flex: 1, width: "100%" },
      topBar,
      main,
      footer,
    ),
  );
}
