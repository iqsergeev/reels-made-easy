/**
 * Серверный рендер слайдов каруселей в PNG (1080x1350 или 1080x1080)
 * на базе Satori + @resvg/resvg-js с локальными кириллическими TTF-шрифтами.
 */
import fs from "node:fs";
import path from "node:path";
import satori, { type Font } from "satori";
import { Resvg } from "@resvg/resvg-js";
import type { AlignH, AlignV, CarouselDoc, CarouselPresetId, CarouselSlide, FontId, PaletteId } from "./carousel";
import { buildPresetSlideTree } from "./carousel-satori-presets.server";
import { buildLayoutSlideTree, isStructuredLayout } from "./carousel-layout-render.server";
import { sanitizeDashes } from "./hook-text";
import { resolveSlideKind } from "./carousel-template-helpers";

export type CarouselAspect = "3:4" | "4:5" | "1:1";
export type SlideKind = "cover" | "content" | "cta";

export type EditorialTheme = {
  id: PaletteId;
  name: string;
  bgStart: string;
  bgEnd: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  isLight: boolean;
};

/** Редакционные темы xReels: высокий контраст, без фиолетового и жёлтого. */
export const EDITORIAL_THEMES: Record<PaletteId, EditorialTheme> = {
  night: {
    id: "night",
    name: "Тёмный редакционный",
    bgStart: "#0c0f14",
    bgEnd: "#161c24",
    surface: "rgba(255, 255, 255, 0.055)",
    border: "rgba(255, 255, 255, 0.12)",
    text: "#f8fafc",
    muted: "#9ca7b8",
    accent: "#f4f4f5",
    accentText: "#0f1115",
    accentSoft: "rgba(255, 255, 255, 0.12)",
    isLight: false,
  },
  snow: {
    id: "snow",
    name: "Светлая бумага",
    bgStart: "#f7f4ee",
    bgEnd: "#ebe5d9",
    surface: "rgba(20, 20, 20, 0.04)",
    border: "rgba(20, 20, 20, 0.12)",
    text: "#141414",
    muted: "#57534e",
    accent: "#d94e28",
    accentText: "#ffffff",
    accentSoft: "rgba(217, 78, 40, 0.11)",
    isLight: true,
  },
  graphite: {
    id: "graphite",
    name: "Графит и монохром",
    bgStart: "#1b1f25",
    bgEnd: "#272d36",
    surface: "rgba(255, 255, 255, 0.055)",
    border: "rgba(255, 255, 255, 0.13)",
    text: "#ffffff",
    muted: "#aeb6c2",
    accent: "#f06458",
    accentText: "#1a1111",
    accentSoft: "rgba(240, 100, 88, 0.15)",
    isLight: false,
  },
  ocean: {
    id: "ocean",
    name: "Сланцевый океан",
    bgStart: "#092038",
    bgEnd: "#123659",
    surface: "rgba(255, 255, 255, 0.065)",
    border: "rgba(186, 220, 250, 0.16)",
    text: "#f5faff",
    muted: "#acc6df",
    accent: "#38bdf8",
    accentText: "#061b2e",
    accentSoft: "rgba(56, 189, 248, 0.16)",
    isLight: false,
  },
  forest: {
    id: "forest",
    name: "Хвойный редакционный",
    bgStart: "#0d2a21",
    bgEnd: "#174234",
    surface: "rgba(255, 255, 255, 0.055)",
    border: "rgba(176, 230, 206, 0.16)",
    text: "#f3f5f0",
    muted: "#b2ccc0",
    accent: "#5eead4",
    accentText: "#08241c",
    accentSoft: "rgba(94, 234, 212, 0.15)",
    isLight: false,
  },
};

export function getSlideDimensions(aspect: CarouselAspect = "3:4"): { width: number; height: number } {
  if (aspect === "1:1") return { width: 1080, height: 1080 };
  if (aspect === "4:5") return { width: 1080, height: 1350 };
  return { width: 1080, height: 1440 };
}

let cachedFonts: Font[] | null = null;

function resolveFontDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "public/fonts/carousel"),
    path.resolve(process.cwd(), ".output/public/fonts/carousel"),
    path.resolve(process.cwd(), "../public/fonts/carousel"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "Inter-Regular.ttf"))) return dir;
  }
  throw new Error("Carousel TTF fonts directory not found in public/fonts/carousel");
}

/** Загружает локальные кириллические TTF-шрифты один раз и кэширует в памяти (без сетевых запросов). */
export function loadCarouselFonts(): Font[] {
  if (cachedFonts) return cachedFonts;
  const dir = resolveFontDir();
  const load = (file: string) => fs.readFileSync(path.join(dir, file));
  cachedFonts = [
    { name: "Inter", data: load("Inter-Regular.ttf"), weight: 400, style: "normal" },
    { name: "Inter", data: load("Inter-SemiBold.ttf"), weight: 600, style: "normal" },
    { name: "Inter", data: load("Inter-Bold.ttf"), weight: 700, style: "normal" },
    { name: "Inter", data: load("Inter-ExtraBold.ttf"), weight: 800, style: "normal" },
    { name: "PT Serif", data: load("PTSerif-Regular.ttf"), weight: 400, style: "normal" },
    { name: "PT Serif", data: load("PTSerif-Bold.ttf"), weight: 700, style: "normal" },
    { name: "PT Serif", data: load("PTSerif-Italic.ttf"), weight: 400, style: "italic" },
    { name: "PT Serif", data: load("PTSerif-BoldItalic.ttf"), weight: 700, style: "italic" },
    { name: "Roboto Condensed", data: load("Narrow-Bold.ttf"), weight: 700, style: "normal" },
    { name: "IBM Plex Mono", data: load("IBMPlexMono-Regular.ttf"), weight: 400, style: "normal" },
    { name: "IBM Plex Mono", data: load("IBMPlexMono-Bold.ttf"), weight: 700, style: "normal" },
    { name: "Bad Script", data: load("BadScript-Regular.ttf"), weight: 400, style: "normal" },
    { name: "Onest", data: load("Onest-Light.ttf"), weight: 300, style: "normal" },
    { name: "Onest", data: load("Onest-Regular.ttf"), weight: 400, style: "normal" },
    { name: "Onest", data: load("Onest-SemiBold.ttf"), weight: 600, style: "normal" },
    { name: "Onest", data: load("Onest-Bold.ttf"), weight: 700, style: "normal" },
    { name: "Press Start 2P", data: load("PressStart2P-Regular.ttf"), weight: 400, style: "normal" },
    { name: "Russo One", data: load("RussoOne-Regular.ttf"), weight: 400, style: "normal" },
  ];
  return cachedFonts;
}

function headingFontFamily(font: FontId): { family: string; weight: number } {
  if (font === "serif") return { family: "PT Serif", weight: 700 };
  if (font === "narrow") return { family: "Roboto Condensed", weight: 700 };
  return { family: "Inter", weight: 800 };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function detectSlideKind(slide: CarouselSlide, index: number, total: number, explicit?: SlideKind): SlideKind {
  if (explicit) return explicit;
  if (index === 0) return "cover";
  if (index === total - 1 && slide.cta.trim().length > 0) return "cta";
  return "content";
}

type BodyBlock = { kind: "bullet"; marker: string; text: string } | { kind: "paragraph"; text: string };

function parseSubtitleBlocks(raw: string): BodyBlock[] {
  const clean = sanitizeDashes(raw).trim();
  if (!clean) return [];
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const blocks: BodyBlock[] = [];
  for (const line of lines) {
    const bulletMatch = line.match(/^(?:[-•*]|(\d+)[.)])\s+(.+)$/);
    if (bulletMatch) {
      blocks.push({ kind: "bullet", marker: bulletMatch[1] ? bulletMatch[1] + "." : "•", text: bulletMatch[2]!.trim() });
    } else {
      blocks.push({ kind: "paragraph", text: line });
    }
  }
  return blocks;
}

function alignItemsFromH(h: AlignH): "flex-start" | "center" | "flex-end" {
  if (h === "center") return "center";
  if (h === "right") return "flex-end";
  return "flex-start";
}

function justifyContentFromV(v: AlignV): "flex-start" | "center" | "flex-end" {
  if (v === "top") return "flex-start";
  if (v === "bottom") return "flex-end";
  return "center";
}

function textAlignFromH(h: AlignH): "left" | "center" | "right" {
  return h;
}

function chooseTitleSize(text: string, kind: SlideKind, aspect: CarouselAspect): number {
  const len = text.length;
  const scale = aspect === "1:1" ? 0.88 : 1;
  let base: number;
  if (kind === "cover") {
    if (len <= 26) base = 90;
    else if (len <= 48) base = 78;
    else if (len <= 78) base = 66;
    else base = 56;
  } else if (kind === "cta") {
    if (len <= 32) base = 74;
    else if (len <= 64) base = 62;
    else base = 52;
  } else {
    if (len <= 30) base = 70;
    else if (len <= 56) base = 60;
    else if (len <= 86) base = 52;
    else base = 46;
  }
  return Math.round(base * scale);
}

function chooseBodySize(text: string, blockCount: number, aspect: CarouselAspect): number {
  const len = text.length;
  const scale = aspect === "1:1" ? 0.9 : 1;
  let base = 34;
  if (len > 260 || blockCount >= 5) base = 27;
  else if (len > 170 || blockCount >= 4) base = 30;
  else if (len > 100) base = 32;
  return Math.round(base * scale);
}

/** Безопасная проверка URL фонового изображения (разрешены data:image/* и публичные https://). */
export function isSafeBackgroundUrl(url: string): boolean {
  if (url.startsWith("data:image/")) return url.length <= 8 * 1024 * 1024;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function resolveBackgroundDataUrl(url?: string | null): Promise<string | null> {
  if (!url || !isSafeBackgroundUrl(url)) return null;
  if (url.startsWith("data:image/")) return url;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
    if (!ct.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 8 * 1024 * 1024) return null;
    return `data:${ct};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

// Простая фабрика Satori-элементов без JSX-транспиляции в .ts файле.
type VNode = {
  type: string;
  props: Record<string, unknown>;
};

function h(type: string, style: Record<string, unknown>, ...children: (VNode | string | null | undefined | false)[]): VNode {
  const flat = children.filter((c): c is VNode | string => c !== null && c !== undefined && c !== false);
  return {
    type,
    props: {
      style,
      children: flat.length === 0 ? undefined : flat.length === 1 ? flat[0] : flat,
    },
  };
}

export type RenderSlideInput = {
  slide: CarouselSlide;
  index: number;
  total: number;
  label?: string | undefined;
  palette?: PaletteId | undefined;
  font?: FontId | undefined;
  preset?: CarouselPresetId | undefined;
  aspect?: CarouselAspect | undefined;
  slideKind?: SlideKind | undefined;
  backgroundUrl?: string | null | undefined;
};

export type RenderedSlidePng = {
  png: Buffer;
  width: number;
  height: number;
  aspect: CarouselAspect;
  slideKind: SlideKind;
};

function buildSlideTree(input: RenderSlideInput, resolvedBg: string | null): VNode {
  const aspect: CarouselAspect = input.aspect ?? "3:4";
  const { width, height } = getSlideDimensions(aspect);
  const baseTheme = EDITORIAL_THEMES[input.palette ?? "night"] ?? EDITORIAL_THEMES.night;
  const hasPhoto = Boolean(resolvedBg);

  // Поверх фото всегда высокий контраст: светлый текст и полупрозрачная тёмная подложка.
  const theme: EditorialTheme = hasPhoto
    ? {
        ...baseTheme,
        text: "#ffffff",
        muted: "rgba(255, 255, 255, 0.86)",
        surface: "rgba(10, 12, 16, 0.54)",
        border: "rgba(255, 255, 255, 0.22)",
        isLight: false,
      }
    : baseTheme;

  const slide = input.slide;
  const kind = detectSlideKind(slide, input.index, input.total, input.slideKind);
  const title = sanitizeDashes(slide.title).trim();
  const label = sanitizeDashes(input.label ?? "").trim();
  const cta = sanitizeDashes(slide.cta).trim();
  const rawUser = sanitizeDashes(slide.username).trim();
  const username = rawUser ? (rawUser.startsWith("@") ? rawUser : "@" + rawUser) : "";
  const blocks = parseSubtitleBlocks(slide.subtitle);
  const headingFont = headingFontFamily(input.font ?? "inter");

  const padX = 80;
  const padY = aspect === "1:1" ? 60 : 72;
  const innerW = width - padX * 2;
  const alignH: AlignH = slide.alignH ?? (kind === "cta" ? "center" : "left");
  const alignV: AlignV = slide.alignV ?? (kind === "cover" ? "bottom" : "center");
  const titleSize = chooseTitleSize(title, kind, aspect);
  const bodySize = chooseBodySize(slide.subtitle, blocks.length, aspect);
  const progressRatio = Math.max(0.08, Math.min(1, (input.index + 1) / Math.max(1, input.total)));
  const counterText = `${pad2(input.index + 1)} / ${pad2(input.total)}`;

  // Декоративные фоновые элементы (без фото)
  const bgLayers: VNode[] = [];
  if (hasPhoto && resolvedBg) {
    bgLayers.push({
      type: "img",
      props: {
        src: resolvedBg,
        width,
        height,
        style: {
          position: "absolute",
          top: 0,
          left: 0,
          width: `${width}px`,
          height: `${height}px`,
          objectFit: "cover",
        },
      },
    });
    bgLayers.push(
      h("div", {
        position: "absolute",
        top: 0,
        left: 0,
        width: `${width}px`,
        height: `${height}px`,
        backgroundImage:
          "linear-gradient(180deg, rgba(8,10,14,0.62) 0%, rgba(8,10,14,0.40) 36%, rgba(8,10,14,0.72) 72%, rgba(8,10,14,0.88) 100%)",
      }),
    );
  } else {
    // Мягкий акцентный ореол в углу
    bgLayers.push(
      h("div", {
        position: "absolute",
        top: kind === "cover" ? "-120px" : undefined,
        bottom: kind === "cover" ? undefined : "-140px",
        right: "-120px",
        width: kind === "cover" ? "520px" : "420px",
        height: kind === "cover" ? "520px" : "420px",
        borderRadius: "999px",
        backgroundColor: theme.accent,
        opacity: theme.isLight ? 0.11 : 0.1,
      }),
    );
    // Деликатный крупный номер-водяной знак на обложке и контентных слайдах
    if (slide.showNumber && kind !== "cta") {
      bgLayers.push(
        h(
          "div",
          {
            position: "absolute",
            top: kind === "cover" ? "130px" : undefined,
            bottom: kind === "cover" ? undefined : "110px",
            right: "64px",
            fontFamily: "Inter",
            fontWeight: 800,
            fontSize: kind === "cover" ? "260px" : "200px",
            lineHeight: 0.9,
            letterSpacing: "-0.05em",
            color: theme.text,
            opacity: theme.isLight ? 0.045 : 0.04,
          },
          pad2(input.index + 1),
        ),
      );
    }
  }

  // Верхняя шапка слайда: бейдж серии + счётчик + полоса прогресса
  const topBar = h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      width: `${innerW}px`,
      gap: "20px",
    },
    h(
      "div",
      {
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
      },
      label
        ? h(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: "12px",
              padding: kind === "cover" ? "10px 22px" : "0px",
              borderRadius: "999px",
              backgroundColor: kind === "cover" ? theme.accentSoft : "transparent",
              border: kind === "cover" ? `1px solid ${theme.border}` : "none",
            },
            h("div", {
              width: "10px",
              height: "10px",
              borderRadius: "999px",
              backgroundColor: theme.accent,
            }),
            h(
              "div",
              {
                fontFamily: "Inter",
                fontWeight: 700,
                fontSize: "21px",
                letterSpacing: "2.4px",
                color: kind === "cover" ? theme.text : theme.muted,
              },
              label.toUpperCase(),
            ),
          )
        : h("div", { display: "flex", width: "1px", height: "1px" }),
      slide.showNumber
        ? h(
            "div",
            {
              fontFamily: "Inter",
              fontWeight: 700,
              fontSize: "24px",
              letterSpacing: "1.5px",
              color: kind === "cover" ? theme.text : theme.muted,
            },
            counterText,
          )
        : null,
    ),
    kind !== "cover"
      ? h(
          "div",
          {
            display: "flex",
            width: "100%",
            height: "4px",
            borderRadius: "999px",
            backgroundColor: theme.border,
            overflow: "hidden",
          },
          h("div", {
            width: `${Math.round(progressRatio * 100)}%`,
            height: "4px",
            borderRadius: "999px",
            backgroundColor: theme.accent,
          }),
        )
      : null,
  );

  // Тело слайда (буллиты или абзацы)
  const renderBody = (): VNode | null => {
    if (blocks.length === 0) return null;
    const hasBullets = blocks.some((b) => b.kind === "bullet");

    if (kind === "cover") {
      return h(
        "div",
        {
          display: "flex",
          flexDirection: "row",
          alignItems: "stretch",
          gap: "24px",
          maxWidth: "880px",
          padding: hasPhoto ? "24px 28px" : "8px 0px",
          borderRadius: hasPhoto ? "24px" : "0px",
          backgroundColor: hasPhoto ? theme.surface : "transparent",
          border: hasPhoto ? `1px solid ${theme.border}` : "none",
        },
        alignH === "left"
          ? h("div", {
              width: "5px",
              borderRadius: "999px",
              backgroundColor: theme.accent,
              flexShrink: 0,
            })
          : null,
        h(
          "div",
          {
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            alignItems: alignItemsFromH(alignH),
          },
          ...blocks.map((b) =>
            h(
              "div",
              {
                fontFamily: "Inter",
                fontWeight: 400,
                fontSize: `${bodySize}px`,
                lineHeight: 1.44,
                color: theme.muted,
                textAlign: textAlignFromH(alignH),
              },
              b.kind === "bullet" ? `${b.marker} ${b.text}` : b.text,
            ),
          ),
        ),
      );
    }

    if (kind === "cta") {
      return h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          alignItems: alignItemsFromH(alignH),
          maxWidth: "840px",
        },
        ...blocks.map((b) =>
          h(
            "div",
            {
              fontFamily: "Inter",
              fontWeight: 400,
              fontSize: `${bodySize}px`,
              lineHeight: 1.45,
              color: theme.muted,
              textAlign: textAlignFromH(alignH),
            },
            b.text,
          ),
        ),
      );
    }

    // Контентный слайд: структурированная карточка
    return h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        width: `${innerW}px`,
        gap: hasBullets ? "20px" : "16px",
        boxSizing: "border-box",
        padding: "36px 40px",
        borderRadius: "28px",
        backgroundColor: theme.surface,
        border: `1px solid ${theme.border}`,
      },
      ...blocks.map((b) =>
        b.kind === "bullet"
          ? h(
              "div",
              {
                display: "flex",
                flexDirection: "row",
                alignItems: "flex-start",
                gap: "18px",
                width: "100%",
              },
              h(
                "div",
                {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  minWidth: "36px",
                  height: "36px",
                  marginTop: "6px",
                  borderRadius: "10px",
                  backgroundColor: theme.accentSoft,
                  color: theme.accent,
                  fontFamily: "Inter",
                  fontWeight: 700,
                  fontSize: "20px",
                },
                b.marker,
              ),
              h(
                "div",
                {
                  display: "flex",
                  flex: 1,
                  minWidth: 0,
                  fontFamily: "Inter",
                  fontWeight: 400,
                  fontSize: `${bodySize}px`,
                  lineHeight: 1.42,
                  color: theme.text,
                },
                b.text,
              ),
            )
          : h(
              "div",
              {
                fontFamily: "Inter",
                fontWeight: 400,
                fontSize: `${bodySize}px`,
                lineHeight: 1.46,
                color: theme.text,
                textAlign: textAlignFromH(alignH),
              },
              b.text,
            ),
      ),
    );
  };

  // Центральный контентный блок
  const mainContent = h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      flex: 1,
      width: `${innerW}px`,
      justifyContent: justifyContentFromV(alignV),
      alignItems: alignItemsFromH(alignH),
      gap: kind === "cover" ? "36px" : "32px",
      paddingTop: "32px",
      paddingBottom: "32px",
    },
    // Акцентная полоса на обложке
    kind === "cover"
      ? h("div", {
          width: "84px",
          height: "7px",
          borderRadius: "999px",
          backgroundColor: theme.accent,
        })
      : null,
    // Заголовок
    title
      ? h(
          "div",
          {
            fontFamily: headingFont.family,
            fontWeight: headingFont.weight,
            fontSize: `${titleSize}px`,
            lineHeight: 1.09,
            letterSpacing: headingFont.family === "Inter" ? "-0.025em" : "-0.01em",
            color: theme.text,
            textAlign: textAlignFromH(alignH),
            maxWidth: "920px",
          },
          title,
        )
      : null,
    renderBody(),
    // Кнопка CTA
    cta
      ? h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: "14px",
            marginTop: "8px",
            padding: "24px 44px",
            borderRadius: "999px",
            backgroundColor: theme.accent,
            color: theme.accentText,
            fontFamily: "Inter",
            fontWeight: 700,
            fontSize: "30px",
          },
          h("div", { display: "flex" }, cta),
          h("div", { display: "flex", fontWeight: 700 }, "→"),
        )
      : null,
  );

  // Нижний колонтитул
  const footer = h(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      width: `${innerW}px`,
      paddingTop: "24px",
      borderTop: `1px solid ${theme.border}`,
    },
    username
      ? h(
          "div",
          {
            fontFamily: "Inter",
            fontWeight: 600,
            fontSize: "24px",
            color: theme.muted,
          },
          username,
        )
      : h("div", { display: "flex", width: "1px", height: "1px" }),
    kind === "cover" && input.total > 1
      ? h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: "10px",
            fontFamily: "Inter",
            fontWeight: 600,
            fontSize: "22px",
            color: theme.accent,
          },
          "Листай →",
        )
      : h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: "8px",
          },
          ...Array.from({ length: Math.min(input.total, 10) }, (_, idx) =>
            h("div", {
              width: idx === input.index ? "26px" : "8px",
              height: "8px",
              borderRadius: "999px",
              backgroundColor: idx === input.index ? theme.accent : theme.border,
            }),
          ),
        ),
  );

  return h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      position: "relative",
      width: `${width}px`,
      height: `${height}px`,
      backgroundImage: `linear-gradient(155deg, ${theme.bgStart} 0%, ${theme.bgEnd} 100%)`,
      color: theme.text,
      fontFamily: "Inter",
      overflow: "hidden",
    },
    ...bgLayers,
    h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        position: "relative",
        boxSizing: "border-box",
        width: `${width}px`,
        height: `${height}px`,
        padding: `${padY}px ${padX}px`,
      },
      topBar,
      mainContent,
      footer,
    ),
  );
}

/** Рендерит один слайд в PNG-буфер (1080x1350 или 1080x1080). */
export async function renderCarouselSlidePng(input: RenderSlideInput): Promise<RenderedSlidePng> {
  const aspect: CarouselAspect = input.aspect ?? "3:4";
  const { width, height } = getSlideDimensions(aspect);
  const resolvedBg = await resolveBackgroundDataUrl(input.backgroundUrl);
  const slideKind = input.preset
    ? resolveSlideKind(input.slide, input.index, input.total, input.slideKind)
    : detectSlideKind(input.slide, input.index, input.total, input.slideKind);
  const tree = input.preset
    ? buildPresetSlideTree({
        preset: input.preset,
        slide: input.slide,
        index: input.index,
        total: input.total,
        label: input.label ?? "",
        aspect,
        kind: slideKind,
        width,
        height,
        resolvedBg,
      })
    : isStructuredLayout(input.slide.layout)
    ? buildLayoutSlideTree({
        slide: input.slide,
        index: input.index,
        total: input.total,
        label: input.label,
        palette: input.palette,
        font: input.font,
        aspect,
        width,
        height,
        resolvedBg,
      })
    : buildSlideTree(input, resolvedBg);
  const fonts = loadCarouselFonts();
  const svg = await satori(tree as unknown as Parameters<typeof satori>[0], {
    width,
    height,
    fonts,
  });
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
  });
  const png = Buffer.from(resvg.render().asPng());
  return { png, width, height, aspect, slideKind };
}

/** Рендерит один слайд из документа CarouselDoc. */
export async function renderDocSlidePng(
  doc: CarouselDoc,
  index: number,
  options: { aspect?: CarouselAspect | undefined; backgroundUrl?: string | null | undefined; slideKind?: SlideKind | undefined } = {},
): Promise<RenderedSlidePng> {
  const slide = doc.slides[index];
  if (!slide) throw new Error(`Slide index ${index} out of bounds`);
  return renderCarouselSlidePng({
    slide,
    index,
    total: doc.slides.length,
    label: doc.label,
    palette: doc.palette,
    font: doc.font,
    preset: doc.preset,
    aspect: options.aspect ?? "3:4",
    slideKind: options.slideKind,
    backgroundUrl: options.backgroundUrl ?? null,
  });
}

/** Рендерит все слайды карусели батчами по 3, чтобы не нагружать CPU. */
export async function renderDocAllSlidesPng(
  doc: CarouselDoc,
  options: { aspect?: CarouselAspect | undefined; backgrounds?: (string | null)[] | undefined } = {},
): Promise<RenderedSlidePng[]> {
  const results: RenderedSlidePng[] = new Array(doc.slides.length);
  const batchSize = 3;
  for (let start = 0; start < doc.slides.length; start += batchSize) {
    const slice = doc.slides.slice(start, start + batchSize);
    const rendered = await Promise.all(
      slice.map((_, offset) => {
        const i = start + offset;
        return renderDocSlidePng(doc, i, {
          aspect: options.aspect ?? "3:4",
          backgroundUrl: options.backgrounds?.[i] ?? null,
        });
      }),
    );
    rendered.forEach((item, offset) => {
      results[start + offset] = item;
    });
  }
  return results;
}
