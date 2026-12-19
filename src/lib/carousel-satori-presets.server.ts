/**
 * 6 минималистичных фото-стилей каруселей xReels (1080x1350 4:5 и 1080x1080 1:1):
 * 1. editorial   - Кинокадр (полноэкранное фото + нижний градиент + чистая типографика)
 * 2. clean-frame - Белая галерея (тёплый белый фон + фото в скруглённой рамке + текст снизу)
 * 3. dark-glass  - Тёмное стекло (антрацит + фото + полупрозрачная тёмная плашка снизу)
 * 4. split-story - Две половины (чистое фото сверху + матовый светлый блок снизу)
 * 5. polaroid    - Карточка с воздухом (широкие поля + фото-карточка + заголовок антиквой)
 * 6. magazine    - Обложка 2026 (полноэкранный портрет + тонкая шапка + антиква без рамок)
 *
 * Строгие правила: без фиолетового и жёлтого, без визуального шума, короткое тире (-).
 */
import fs from "node:fs";
import path from "node:path";
import type { CarouselPresetId, CarouselSlide } from "./carousel";
import { getCarouselPreset } from "./carousel-presets";
import { sanitizeDashes } from "./hook-text";
import type { CarouselAspect, SlideKind } from "./carousel-satori.server";

export type VNode = {
  type: string;
  props: Record<string, unknown>;
};

export type PresetRenderContext = {
  preset: CarouselPresetId;
  slide: CarouselSlide;
  index: number;
  total: number;
  label: string;
  aspect: CarouselAspect;
  width: number;
  height: number;
  kind: SlideKind;
  resolvedBg: string | null;
};

type StyleMap = Record<string, string | number | undefined>;

function h(type: string, style: StyleMap, ...children: (VNode | string | null | undefined | false)[]): VNode {
  const flat = children.filter((c): c is VNode | string => c !== null && c !== undefined && c !== false);
  return {
    type,
    props: {
      style: { boxSizing: "border-box", ...style },
      children: flat.length === 0 ? undefined : flat.length === 1 ? flat[0] : flat,
    },
  };
}

function imgEl(src: string, style: StyleMap): VNode {
  return {
    type: "img",
    props: { src, style },
  };
}

function insetBox(
  top: number,
  right: number,
  bottom: number,
  left: number,
  style: StyleMap,
  ...children: (VNode | string | null | undefined | false)[]
): VNode {
  return h(
    "div",
    {
      position: "absolute",
      top,
      right,
      bottom,
      left,
      display: "flex",
      flexDirection: "column",
      ...style,
    },
    ...children,
  );
}

const photoCache = new Map<string, string | null>();

function resolvePhotoDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "public/templates/image"),
    path.resolve(process.cwd(), ".output/public/templates/image"),
    path.resolve(process.cwd(), "../public/templates/image"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

function loadDefaultPhotoDataUrl(preset: CarouselPresetId): string | null {
  const file = getCarouselPreset(preset).defaultPhotoFile;
  if (photoCache.has(file)) return photoCache.get(file) ?? null;
  const dir = resolvePhotoDir();
  if (!dir) {
    photoCache.set(file, null);
    return null;
  }
  const full = path.join(dir, file);
  if (!fs.existsSync(full)) {
    photoCache.set(file, null);
    return null;
  }
  const uri = "data:image/jpeg;base64," + fs.readFileSync(full).toString("base64");
  photoCache.set(file, uri);
  return uri;
}

function resolvePhoto(ctx: PresetRenderContext): string | null {
  return ctx.resolvedBg || loadDefaultPhotoDataUrl(ctx.preset);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function cleanText(raw: string): string {
  return sanitizeDashes(raw).trim();
}

function titleFontSize(text: string, base: number, aspect: CarouselAspect): number {
  const sq = aspect === "1:1" ? 0.92 : 1;
  const len = text.length;
  if (len <= 34) return Math.round(base * sq);
  if (len <= 56) return Math.round(base * 0.88 * sq);
  if (len <= 82) return Math.round(base * 0.78 * sq);
  return Math.round(base * 0.7 * sq);
}

function renderCtaPill(cta: string, darkOnLight: boolean): VNode | null {
  if (!cta) return null;
  return h(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      marginTop: 8,
      padding: "16px 30px",
      borderRadius: 999,
      backgroundColor: darkOnLight ? "#111214" : "#FFFFFF",
      color: darkOnLight ? "#FFFFFF" : "#111214",
      fontFamily: "Inter",
      fontSize: 23,
      fontWeight: 700,
    },
    cta,
  );
}

// ==========================================
// 1. Editorial (Кинокадр)
// ==========================================
function renderEditorial(ctx: PresetRenderContext): VNode {
  const { width, height, aspect } = ctx;
  const photo = resolvePhoto(ctx);
  const title = cleanText(ctx.slide.title);
  const subtitle = cleanText(ctx.slide.subtitle);
  const cta = cleanText(ctx.slide.cta);
  const label = (cleanText(ctx.label) || "ЛИЧНЫЙ БРЕНД").toUpperCase();
  const counter = pad2(ctx.index + 1) + " / " + pad2(ctx.total);
  const tSize = titleFontSize(title, 62, aspect);

  return h(
    "div",
    {
      display: "flex",
      position: "relative",
      width,
      height,
      backgroundColor: "#0E1013",
      overflow: "hidden",
      fontFamily: "Inter",
    },
    photo ? imgEl(photo, { position: "absolute", top: 0, left: 0, width, height, objectFit: "cover" }) : null,
    h("div", {
      position: "absolute",
      top: 0,
      left: 0,
      width,
      height: Math.round(height * 0.2),
      backgroundImage: "linear-gradient(180deg, rgba(10,11,14,0.52) 0%, rgba(10,11,14,0) 100%)",
    }),
    h("div", {
      position: "absolute",
      bottom: 0,
      left: 0,
      width,
      height: Math.round(height * 0.62),
      backgroundImage:
        "linear-gradient(180deg, rgba(10,11,14,0) 0%, rgba(10,11,14,0.52) 45%, rgba(10,11,14,0.92) 100%)",
    }),
    insetBox(
      54,
      68,
      68,
      68,
      { justifyContent: "space-between" },
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: width - 136 },
        h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.16em", color: "rgba(255,255,255,0.84)" }, label),
        ctx.slide.showNumber
          ? h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.12em", color: "rgba(255,255,255,0.84)" }, counter)
          : null,
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column", gap: 20, width: width - 136 },
        title
          ? h(
              "div",
              {
                fontSize: tSize,
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: "-0.03em",
                color: "#FFFFFF",
              },
              title,
            )
          : null,
        subtitle
          ? h(
              "div",
              {
                fontSize: aspect === "1:1" ? 25 : 28,
                fontWeight: 400,
                lineHeight: 1.38,
                color: "rgba(255,255,255,0.82)",
              },
              subtitle,
            )
          : null,
        renderCtaPill(cta, false),
      ),
    ),
  );
}

// ==========================================
// 2. Clean Frame (Белая галерея)
// ==========================================
function renderCleanFrame(ctx: PresetRenderContext): VNode {
  const { width, height, aspect } = ctx;
  const photo = resolvePhoto(ctx);
  const title = cleanText(ctx.slide.title);
  const subtitle = cleanText(ctx.slide.subtitle);
  const cta = cleanText(ctx.slide.cta);
  const username = cleanText(ctx.slide.username) || "xReels.";
  const counter = pad2(ctx.index + 1) + " / " + pad2(ctx.total);
  const pad = 46;
  const innerW = width - pad * 2;
  const photoH = aspect === "1:1" ? 560 : 810;
  const textH = height - pad * 2 - photoH - 26;
  const tSize = titleFontSize(title, 50, aspect);

  return h(
    "div",
    {
      display: "flex",
      position: "relative",
      width,
      height,
      backgroundColor: "#FAFAFA",
      overflow: "hidden",
      fontFamily: "Inter",
    },
    insetBox(
      pad,
      pad,
      pad,
      pad,
      { justifyContent: "space-between" },
      h(
        "div",
        {
          display: "flex",
          width: innerW,
          height: photoH,
          borderRadius: 28,
          overflow: "hidden",
          backgroundColor: "#ECEAE5",
        },
        photo ? imgEl(photo, { width: innerW, height: photoH, objectFit: "cover" }) : null,
      ),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          height: textH,
          width: innerW,
          paddingLeft: 14,
          paddingRight: 14,
        },
        h(
          "div",
          { display: "flex", flexDirection: "column", gap: 14, width: innerW - 28 },
          title
            ? h(
                "div",
                {
                  fontSize: tSize,
                  fontWeight: 800,
                  lineHeight: 1.1,
                  letterSpacing: "-0.03em",
                  color: "#111214",
                },
                title,
              )
            : null,
          subtitle
            ? h(
                "div",
                {
                  fontSize: aspect === "1:1" ? 24 : 27,
                  fontWeight: 400,
                  lineHeight: 1.4,
                  color: "#555860",
                },
                subtitle,
              )
            : null,
          renderCtaPill(cta, true),
        ),
        h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            width: innerW - 28,
            borderTop: "1px solid rgba(17,18,20,0.09)",
            paddingTop: 18,
          },
          h("div", { fontSize: 21, fontWeight: 600, color: "#7B7F87", letterSpacing: "0.02em" }, username),
          ctx.slide.showNumber
            ? h("div", { fontSize: 21, fontWeight: 600, color: "#7B7F87", letterSpacing: "0.10em" }, counter)
            : null,
        ),
      ),
    ),
  );
}

// ==========================================
// 3. Dark Glass (Тёмное стекло)
// ==========================================
function renderDarkGlass(ctx: PresetRenderContext): VNode {
  const { width, height, aspect } = ctx;
  const photo = resolvePhoto(ctx);
  const title = cleanText(ctx.slide.title);
  const subtitle = cleanText(ctx.slide.subtitle);
  const cta = cleanText(ctx.slide.cta);
  const label = (cleanText(ctx.label) || "УПАКОВКА БРЕНДА").toUpperCase();
  const counter = pad2(ctx.index + 1) + " / " + pad2(ctx.total);
  const innerW = width - 96;
  const tSize = titleFontSize(title, 50, aspect);

  return h(
    "div",
    {
      display: "flex",
      position: "relative",
      width,
      height,
      backgroundColor: "#0B0C0E",
      overflow: "hidden",
      fontFamily: "Inter",
    },
    photo ? imgEl(photo, { position: "absolute", top: 0, left: 0, width, height, objectFit: "cover" }) : null,
    h("div", {
      position: "absolute",
      top: 0,
      left: 0,
      width,
      height,
      backgroundImage:
        "linear-gradient(180deg, rgba(9,10,12,0.52) 0%, rgba(9,10,12,0.06) 36%, rgba(9,10,12,0.62) 100%)",
    }),
    insetBox(
      52,
      48,
      48,
      48,
      { justifyContent: "space-between" },
      h(
        "div",
        {
          display: "flex",
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          width: innerW,
          paddingLeft: 14,
          paddingRight: 14,
        },
        h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.18em", color: "rgba(255,255,255,0.82)" }, label),
        ctx.slide.showNumber
          ? h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.12em", color: "rgba(255,255,255,0.82)" }, counter)
          : null,
      ),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          width: innerW,
          borderRadius: 28,
          backgroundColor: "rgba(15, 16, 20, 0.84)",
          backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.01) 100%)",
          border: "1px solid rgba(255, 255, 255, 0.18)",
          padding: aspect === "1:1" ? "34px 40px 36px 40px" : "40px 46px 42px 46px",
          gap: 16,
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.55)",
        },
        title
          ? h(
              "div",
              {
                fontSize: tSize,
                fontWeight: 800,
                lineHeight: 1.1,
                letterSpacing: "-0.03em",
                color: "#FFFFFF",
              },
              title,
            )
          : null,
        subtitle
          ? h(
              "div",
              {
                fontSize: aspect === "1:1" ? 24 : 26,
                fontWeight: 400,
                lineHeight: 1.4,
                color: "rgba(255, 255, 255, 0.80)",
              },
              subtitle,
            )
          : null,
        renderCtaPill(cta, false),
      ),
    ),
  );
}

// ==========================================
// 4. Split Story (Две половины)
// ==========================================
function renderSplitStory(ctx: PresetRenderContext): VNode {
  const { width, height, aspect } = ctx;
  const photo = resolvePhoto(ctx);
  const title = cleanText(ctx.slide.title);
  const subtitle = cleanText(ctx.slide.subtitle);
  const cta = cleanText(ctx.slide.cta);
  const label = (cleanText(ctx.label) || "СИСТЕМА ОХВАТОВ").toUpperCase();
  const counter = pad2(ctx.index + 1) + " / " + pad2(ctx.total);
  const photoH = aspect === "1:1" ? 500 : 690;
  const innerW = width - 136;
  const tSize = titleFontSize(title, 56, aspect);

  return h(
    "div",
    {
      display: "flex",
      position: "relative",
      width,
      height,
      backgroundColor: "#F5F4F0",
      overflow: "hidden",
      fontFamily: "Inter",
    },
    h(
      "div",
      {
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height: photoH,
        display: "flex",
        overflow: "hidden",
        backgroundColor: "#E7E5DF",
      },
      photo ? imgEl(photo, { width, height: photoH, objectFit: "cover" }) : null,
    ),
    insetBox(
      photoH + 44,
      68,
      58,
      68,
      { justifyContent: "space-between" },
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: innerW },
        h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.16em", color: "#6E7075" }, label),
        ctx.slide.showNumber
          ? h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.12em", color: "#6E7075" }, counter)
          : null,
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column", gap: 18, width: innerW },
        title
          ? h(
              "div",
              {
                fontSize: tSize,
                fontWeight: 800,
                lineHeight: 1.07,
                letterSpacing: "-0.03em",
                color: "#121316",
              },
              title,
            )
          : null,
        subtitle
          ? h(
              "div",
              {
                fontSize: aspect === "1:1" ? 25 : 28,
                fontWeight: 400,
                lineHeight: 1.4,
                color: "#4E5157",
              },
              subtitle,
            )
          : null,
        renderCtaPill(cta, true),
      ),
    ),
  );
}

// ==========================================
// 5. Polaroid Minimal (Карточка с воздухом)
// ==========================================
function renderPolaroid(ctx: PresetRenderContext): VNode {
  const { width, height, aspect } = ctx;
  const photo = resolvePhoto(ctx);
  const title = cleanText(ctx.slide.title);
  const subtitle = cleanText(ctx.slide.subtitle);
  const label = (cleanText(ctx.label) || "ВИЗУАЛ БЕЗ ШУМА").toUpperCase();
  const counter = pad2(ctx.index + 1) + " / " + pad2(ctx.total);
  const innerW = width - 160;
  const photoW = aspect === "1:1" ? 680 : 780;
  const photoH = aspect === "1:1" ? 540 : 740;
  const tSize = titleFontSize(title, 52, aspect);

  return h(
    "div",
    {
      display: "flex",
      position: "relative",
      width,
      height,
      backgroundColor: "#F3F2EE",
      overflow: "hidden",
      fontFamily: "Inter",
    },
    insetBox(
      54,
      80,
      60,
      80,
      { alignItems: "center", justifyContent: "space-between" },
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: innerW },
        h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.16em", color: "#7A7770" }, label),
        ctx.slide.showNumber
          ? h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.12em", color: "#7A7770" }, counter)
          : null,
      ),
      h(
        "div",
        {
          display: "flex",
          padding: 18,
          backgroundColor: "#FFFFFF",
          borderRadius: 20,
          boxShadow: "0 24px 56px rgba(18, 16, 12, 0.09)",
        },
        h(
          "div",
          {
            display: "flex",
            width: photoW,
            height: photoH,
            borderRadius: 10,
            overflow: "hidden",
            backgroundColor: "#EAE8E2",
          },
          photo ? imgEl(photo, { width: photoW, height: photoH, objectFit: "cover" }) : null,
        ),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column", alignItems: "center", gap: 14, width: innerW },
        title
          ? h(
              "div",
              {
                fontFamily: "PT Serif",
                fontSize: tSize,
                fontWeight: 700,
                lineHeight: 1.12,
                letterSpacing: "-0.02em",
                color: "#151515",
                textAlign: "center",
              },
              title,
            )
          : null,
        subtitle
          ? h(
              "div",
              {
                fontSize: aspect === "1:1" ? 22 : 25,
                fontWeight: 400,
                color: "#6C6962",
                textAlign: "center",
              },
              subtitle,
            )
          : null,
      ),
    ),
  );
}

// ==========================================
// 6. Magazine Cover (Обложка 2026)
// ==========================================
function renderMagazine(ctx: PresetRenderContext): VNode {
  const { width, height, aspect } = ctx;
  const photo = resolvePhoto(ctx);
  const title = cleanText(ctx.slide.title);
  const subtitle = cleanText(ctx.slide.subtitle);
  const cta = cleanText(ctx.slide.cta);
  const label = (cleanText(ctx.label) || "ВЫПУСК 2026").toUpperCase();
  const counter = pad2(ctx.index + 1) + " / " + pad2(ctx.total);
  const innerW = width - 136;
  const tSize = titleFontSize(title, 74, aspect);

  return h(
    "div",
    {
      display: "flex",
      position: "relative",
      width,
      height,
      backgroundColor: "#141312",
      overflow: "hidden",
      fontFamily: "Inter",
    },
    photo ? imgEl(photo, { position: "absolute", top: 0, left: 0, width, height, objectFit: "cover" }) : null,
    h("div", {
      position: "absolute",
      top: 0,
      left: 0,
      width,
      height: Math.round(height * 0.2),
      backgroundImage: "linear-gradient(180deg, rgba(16,14,12,0.52) 0%, rgba(16,14,12,0) 100%)",
    }),
    h("div", {
      position: "absolute",
      bottom: 0,
      left: 0,
      width,
      height: Math.round(height * 0.56),
      backgroundImage:
        "linear-gradient(180deg, rgba(16,14,12,0) 0%, rgba(16,14,12,0.48) 45%, rgba(16,14,12,0.90) 100%)",
    }),
    insetBox(
      54,
      68,
      68,
      68,
      { justifyContent: "space-between" },
      h(
        "div",
        {
          display: "flex",
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          width: innerW,
          borderBottom: "1px solid rgba(255,255,255,0.32)",
          paddingBottom: 18,
        },
        h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.22em", color: "rgba(255,255,255,0.92)" }, label),
        ctx.slide.showNumber
          ? h("div", { fontSize: 21, fontWeight: 600, letterSpacing: "0.14em", color: "rgba(255,255,255,0.88)" }, counter)
          : null,
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column", width: innerW },
        title
          ? h(
              "div",
              {
                fontFamily: "PT Serif",
                fontSize: tSize,
                fontWeight: 700,
                lineHeight: 1.05,
                letterSpacing: "-0.025em",
                color: "#FFFFFF",
              },
              title,
            )
          : null,
        h("div", {
          width: 64,
          height: 2,
          backgroundColor: "rgba(255,255,255,0.72)",
          marginTop: 24,
          marginBottom: 20,
        }),
        subtitle
          ? h(
              "div",
              {
                fontSize: aspect === "1:1" ? 25 : 28,
                fontWeight: 400,
                lineHeight: 1.38,
                color: "rgba(255,255,255,0.90)",
              },
              subtitle,
            )
          : null,
        renderCtaPill(cta, false),
      ),
    ),
  );
}

export function buildPresetSlideTree(ctx: PresetRenderContext): VNode {
  switch (ctx.preset) {
    case "editorial":
      return renderEditorial(ctx);
    case "clean-frame":
      return renderCleanFrame(ctx);
    case "dark-glass":
      return renderDarkGlass(ctx);
    case "split-story":
      return renderSplitStory(ctx);
    case "polaroid":
      return renderPolaroid(ctx);
    case "magazine":
      return renderMagazine(ctx);
  }
}
