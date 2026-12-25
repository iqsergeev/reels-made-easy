/**
 * 8 утверждённых шаблонов каруселей xReels (1080x1350 4:5 и 1080x1080 1:1):
 * 1. editorial    - Журнальный разворот (антиква + курсив, фото + 2 колонки, тёмная цитата, финал с комментарием)
 * 2. dark-cinema  - Тёмное кино (виньетка, красный акцент, таймкод, контактный лист из 3 кадров, красный CTA)
 * 3. iphone-notes - Заметка в телефоне (экран заметок с жёлтым акцентом, чек-лист, фото-блок, жёлтый стикер CTA)
 * 4. newspaper    - Газетная вырезка (газетная шапка, 2 колонки, ч/б фото, вырезка на скотче, купонный финал)
 * 5. swiss-poster - Швейцарский плакат (сетка, гигантские номера, чередование светлого и красного, чёрный финал)
 * 6. seamless     - Бесшовная лента (сквозная дорога через стыки, тёплая панорама, фото на маршруте, финиш CTA)
 * 7. scrapbook    - Скрапбук (полароиды под углом, скотч, рукописные заголовки, линованный блокнот, записка CTA)
 * 8. bento        - Карточки-схемы (модульная бенто-сетка, До/После с VS, чек-лист + маршрут, тёмный финал)
 */
import fs from "node:fs";
import path from "node:path";
import type { CarouselPresetId, CarouselSlide } from "./carousel";
import { getCarouselPreset } from "./carousel-presets";
import { sanitizeDashes } from "./hook-text";
import {
  extractCompareBlock,
  extractCtaKeyword,
  extractSlideBullets,
  pad2,
  resolveContentVariant,
  splitAccentHeadline,
  splitContrastFormula,
  splitTwoColumns,
} from "./carousel-template-helpers";
import type { CarouselAspect, SlideKind } from "./carousel-satori.server";
import { renderComic, renderCutoutCollage, renderCyberHud, renderRetroOs } from "./carousel-satori-presets-batch2a.server";
import { renderBoardingPass, renderInvestigationBoard, renderMessenger, renderRpgHero } from "./carousel-satori-presets-batch2b.server";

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
  return { type: "img", props: { src, style } };
}

function svgEl(
  viewBox: string,
  width: number,
  height: number,
  children: VNode[],
  style?: StyleMap,
): VNode {
  return {
    type: "svg",
    props: {
      viewBox,
      width,
      height,
      style: style ?? {},
      children,
    },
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

function loadPhotoFile(file: string): string | null {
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

/** Выбирает фото для слайда: сначала пользовательский/ИИ-фон, иначе разное фото из пула пресета по индексу. */
function resolveSlidePhoto(ctx: PresetRenderContext, offset = 0): string | null {
  if (offset === 0 && ctx.resolvedBg) return ctx.resolvedBg;
  const meta = getCarouselPreset(ctx.preset);
  const pool = meta.photoPool.length > 0 ? meta.photoPool : [meta.defaultPhotoFile];
  const file = pool[(ctx.index + offset) % pool.length] ?? meta.defaultPhotoFile;
  return loadPhotoFile(file);
}

function cleanText(raw: string | undefined, fallback = ""): string {
  const t = sanitizeDashes(raw ?? "").trim();
  return t || fallback;
}

function titleSize(text: string, base: number, min: number): number {
  const len = text.length;
  if (len <= 24) return base;
  if (len <= 42) return Math.max(min, Math.round(base * 0.86));
  if (len <= 64) return Math.max(min, Math.round(base * 0.74));
  return min;
}

/** Рендерит заголовок с акцентным словом по словам, безопасно для Satori flexbox-переноса. */
function accentHeadlineNode(
  raw: string,
  baseStyle: StyleMap,
  accentStyle: StyleMap,
  uppercase = false,
): VNode {
  const { before, accent, after } = splitAccentHeadline(raw);
  const fmt = (s: string) => (uppercase ? s.toUpperCase() : s);
  const words = (str: string, isAccent: boolean): VNode[] =>
    str
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) =>
        h(
          "span",
          {
            marginRight: Math.round(Number(baseStyle["fontSize"] ?? 64) * 0.24),
            ...(isAccent ? accentStyle : {}),
          },
          fmt(w),
        ),
      );
  return h(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "baseline",
      ...baseStyle,
    },
    ...words(before, false),
    ...words(accent, true),
    ...words(after, false),
  );
}

function handleText(ctx: PresetRenderContext): string {
  const u = cleanText(ctx.slide.username);
  if (!u) return "xreels.one";
  return u.startsWith("@") ? u : "@" + u;
}

function rootFrame(ctx: PresetRenderContext, bg: string, ...children: (VNode | string | null | undefined | false)[]): VNode {
  return h(
    "div",
    {
      width: ctx.width,
      height: ctx.height,
      position: "relative",
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
      backgroundColor: bg,
      fontFamily: "Inter",
    },
    ...children,
  );
}

/* ============================================================================
 * 1. EDITORIAL - Журнальный разворот
 * ========================================================================== */
function renderEditorial(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "Почему тебя смотрят, но не запоминают");
  const sub = cleanText(ctx.slide.subtitle);
  const label = cleanText(ctx.label, "ЛИЧНЫЙ БРЕНД").toUpperCase();
  const photo = resolveSlidePhoto(ctx);
  const pageNum = pad2(ctx.index + 1);

  if (ctx.kind === "cover") {
    const fs = titleSize(title, 92, 66);
    return rootFrame(
      ctx,
      "#1B1714",
      photo ? imgEl(photo, { position: "absolute", top: 0, left: 0, width: ctx.width, height: ctx.height, objectFit: "cover" }) : null,
      insetBox(0, 0, 0, 0, {
        backgroundImage: "linear-gradient(180deg, rgba(20,12,8,0.62) 0%, rgba(20,12,8,0.08) 30%, rgba(20,12,8,0.12) 48%, rgba(20,12,8,0.68) 74%, rgba(20,12,8,0.92) 100%)",
      }),
      insetBox(
        56,
        64,
        56,
        64,
        { justifyContent: "space-between", color: "#FFFFFF" },
        // Шапка издания
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { height: 2, backgroundColor: "rgba(255,255,255,0.85)" }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 18, paddingBottom: 18 },
            h("span", { fontFamily: "PT Serif", fontWeight: 700, fontSize: 54, letterSpacing: "-0.02em" }, "xReels."),
            h(
              "div",
              { display: "flex", flexDirection: "column", alignItems: "flex-end", fontSize: 21, letterSpacing: "0.08em", color: "rgba(255,255,255,0.86)" },
              h("span", { fontWeight: 600 }, label),
              h("span", { marginTop: 4, color: "rgba(255,255,255,0.68)" }, "ВЫПУСК № " + pad2(ctx.total)),
            ),
          ),
          h("div", { height: 1, backgroundColor: "rgba(255,255,255,0.55)" }),
        ),
        // Низ обложки
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          accentHeadlineNode(
            title,
            { fontFamily: "PT Serif", fontWeight: 700, fontSize: fs, lineHeight: 1.08, color: "#FFFFFF" },
            { fontFamily: "PT Serif", fontStyle: "italic", fontWeight: 700, color: "#F2C9A0" },
          ),
          sub
            ? h("div", { marginTop: 22, fontSize: 30, lineHeight: 1.38, color: "rgba(255,255,255,0.84)", maxWidth: 820 }, sub)
            : null,
          h("div", { height: 1, backgroundColor: "rgba(255,255,255,0.35)", marginTop: 36, marginBottom: 20 }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontSize: 22, letterSpacing: "0.1em", color: "rgba(255,255,255,0.78)" },
            h("span", {}, handleText(ctx).toUpperCase()),
            h("span", {}, "СТР. " + pageNum),
            h("span", {}, "ЛИСТАЙ ->"),
          ),
        ),
      ),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const fs = titleSize(title, 78, 56);
    const kwFs = keyword.length <= 5 ? 124 : keyword.length <= 9 ? 96 : 74;
    return rootFrame(
      ctx,
      "#1B1714",
      photo ? imgEl(photo, { position: "absolute", top: 0, left: 0, width: ctx.width, height: ctx.height, objectFit: "cover" }) : null,
      insetBox(0, 0, 0, 0, {
        backgroundImage: "linear-gradient(180deg, rgba(18,12,8,0.72) 0%, rgba(18,12,8,0.58) 45%, rgba(18,12,8,0.92) 100%)",
      }),
      insetBox(
        56,
        64,
        56,
        64,
        { justifyContent: "space-between", color: "#FFFFFF" },
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { height: 2, backgroundColor: "rgba(255,255,255,0.8)" }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 16, paddingBottom: 16 },
            h("span", { fontFamily: "PT Serif", fontWeight: 700, fontSize: 48 }, "xReels."),
            h("span", { fontSize: 21, letterSpacing: "0.08em", color: "rgba(255,255,255,0.8)" }, label + " · СТР. " + pageNum),
          ),
          h("div", { height: 1, backgroundColor: "rgba(255,255,255,0.45)" }),
        ),
        // Центр: заголовок и кодовое слово разведены с чистым вертикальным отступом (без наложения!)
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "flex-start" },
          accentHeadlineNode(
            title,
            { fontFamily: "PT Serif", fontWeight: 700, fontSize: fs, lineHeight: 1.12, color: "#FFFFFF" },
            { fontFamily: "PT Serif", fontStyle: "italic", fontWeight: 700, color: "#F2C9A0" },
          ),
          h(
            "div",
            {
              marginTop: 42,
              backgroundColor: "#B83C24",
              paddingTop: 20,
              paddingBottom: 20,
              paddingLeft: 44,
              paddingRight: 44,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            },
            h("span", { fontFamily: "PT Serif", fontWeight: 700, fontSize: kwFs, lineHeight: 1, color: "#FFFFFF", letterSpacing: "0.04em" }, keyword),
          ),
          h("div", { marginTop: 32, fontSize: 32, lineHeight: 1.38, color: "rgba(255,255,255,0.88)", maxWidth: 820 }, instruction),
        ),
        // Имитация комментария снизу
        h(
          "div",
          {
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: "#FFFFFF",
            borderRadius: 28,
            paddingTop: 22,
            paddingBottom: 22,
            paddingLeft: 28,
            paddingRight: 28,
            color: "#1B1714",
          },
          h(
            "div",
            {
              width: 58,
              height: 58,
              borderRadius: 29,
              backgroundColor: "#1B1714",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 700,
              fontSize: 26,
              marginRight: 20,
            },
            "A",
          ),
          h(
            "div",
            { display: "flex", flexDirection: "column" },
            h(
              "div",
              { display: "flex", flexDirection: "row", alignItems: "center" },
              h("span", { fontWeight: 700, fontSize: 26, marginRight: 14 }, handleText(ctx).replace(/^@/, "")),
              h(
                "span",
                { backgroundColor: "#F2E3D5", color: "#B83C24", fontWeight: 800, fontSize: 24, paddingLeft: 12, paddingRight: 12, paddingTop: 4, paddingBottom: 4, borderRadius: 8 },
                keyword,
              ),
            ),
            h("span", { marginTop: 4, fontSize: 20, color: "#7B746C" }, "Ответить · 2 мин"),
          ),
        ),
      ),
    );
  }

  // Внутренние слайды: чередование (0 = светлый разворот с фото + 2 колонки, 1 = тёмная цитата номера)
  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 1) {
    const fs = titleSize(title, 82, 58);
    return rootFrame(
      ctx,
      "#1A1613",
      insetBox(
        48,
        48,
        48,
        48,
        {
          border: "1px solid rgba(242,236,225,0.18)",
          padding: 64,
          justifyContent: "space-between",
          color: "#F2ECE1",
        },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
          h("span", { fontFamily: "PT Serif", fontWeight: 700, fontSize: 160, lineHeight: 0.7, color: "#D45333" }, "“"),
          h("span", { fontSize: 20, letterSpacing: "0.14em", color: "rgba(242,236,225,0.52)" }, "СТР. " + pageNum + " · ЦИТАТА НОМЕРА"),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          accentHeadlineNode(
            title,
            { fontFamily: "PT Serif", fontWeight: 400, fontSize: fs, lineHeight: 1.15, color: "#F2ECE1" },
            { fontFamily: "PT Serif", fontStyle: "italic", fontWeight: 400, color: "#F2C9A0" },
          ),
          sub ? h("div", { marginTop: 34, fontSize: 32, lineHeight: 1.48, color: "rgba(242,236,225,0.74)" }, sub) : null,
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center" },
          h("div", { width: 72, height: 2, backgroundColor: "#D45333", marginRight: 20 }),
          h("span", { fontSize: 22, letterSpacing: "0.14em", color: "rgba(242,236,225,0.7)" }, "ИЗ ВЫПУСКА XREELS."),
        ),
      ),
    );
  }

  // Вариант 0: верхнее фото + светлая кремовая страница + 2 колонки текста
  const photoH = Math.round(ctx.height * 0.49);
  const [col1, col2] = splitTwoColumns(sub || "Если в первом кадре нет лица, движения или вопроса, зритель листает дальше. Сразу дай причину остаться.");
  return rootFrame(
    ctx,
    "#F2ECE1",
    h(
      "div",
      { position: "relative", width: ctx.width, height: photoH, display: "flex", overflow: "hidden", backgroundColor: "#2A241E" },
      photo ? imgEl(photo, { width: ctx.width, height: photoH, objectFit: "cover" }) : null,
      insetBox(
        36,
        52,
        28,
        52,
        { justifyContent: "space-between" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontSize: 21, letterSpacing: "0.12em", color: "#FFFFFF" },
          h("span", { fontWeight: 700 }, "XREELS. ЖУРНАЛ"),
          h("span", {}, label),
        ),
        h(
          "div",
          { display: "flex" },
          h(
            "span",
            { backgroundColor: "#F2ECE1", color: "#1B1714", fontSize: 19, fontWeight: 700, letterSpacing: "0.08em", paddingLeft: 18, paddingRight: 18, paddingTop: 8, paddingBottom: 8 },
            "КАДР " + pageNum + " · " + label,
          ),
        ),
      ),
    ),
    h(
      "div",
      { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", paddingTop: 42, paddingBottom: 42, paddingLeft: 64, paddingRight: 64, color: "#1B1714" },
      h(
        "div",
        { display: "flex", flexDirection: "column" },
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "flex-start" },
          h("span", { fontFamily: "PT Serif", fontStyle: "italic", fontSize: 64, lineHeight: 0.95, color: "#B83C24", marginRight: 24 }, pad2(ctx.index)),
          h("span", { fontFamily: "PT Serif", fontWeight: 700, fontSize: titleSize(title, 54, 42), lineHeight: 1.12, flex: 1 }, title),
        ),
        h("div", { height: 1, backgroundColor: "rgba(27,23,20,0.22)", marginTop: 28, marginBottom: 28 }),
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 40 },
          h("div", { flex: 1, fontFamily: "PT Serif", fontSize: 27, lineHeight: 1.48, color: "#2D2722" }, col1),
          col2 ? h("div", { flex: 1, fontFamily: "PT Serif", fontSize: 27, lineHeight: 1.48, color: "#2D2722" }, col2) : null,
        ),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", fontSize: 21, letterSpacing: "0.1em", color: "#7B746C" },
        h("span", {}, handleText(ctx).toUpperCase()),
        h("span", {}, "СТР. " + pageNum),
      ),
    ),
  );
}

/* ============================================================================
 * 2. DARK CINEMA - Тёмное кино
 * ========================================================================== */
function renderDarkCinema(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "Почему твой рилс не цепляет");
  const sub = cleanText(ctx.slide.subtitle);
  const label = cleanText(ctx.label, "СЦЕНА 01 · ДУБЛЬ 03").toUpperCase();
  const photo = resolveSlidePhoto(ctx);
  const timecode = "00:00:" + pad2(ctx.index * 4 + 3) + ":12";

  if (ctx.kind === "cover") {
    const fs = titleSize(title, 108, 76);
    return rootFrame(
      ctx,
      "#070707",
      photo ? imgEl(photo, { position: "absolute", top: 0, left: 0, width: ctx.width, height: ctx.height, objectFit: "cover" }) : null,
      insetBox(0, 0, 0, 0, {
        backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.12) 32%, rgba(0,0,0,0.22) 50%, rgba(0,0,0,0.84) 76%, rgba(0,0,0,0.98) 100%)",
      }),
      insetBox(
        64,
        64,
        64,
        64,
        { justifyContent: "space-between", color: "#FFFFFF" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", fontFamily: "IBM Plex Mono", fontSize: 24 },
          h(
            "div",
            { display: "flex", flexDirection: "row", alignItems: "center" },
            h("div", { width: 14, height: 14, borderRadius: 7, backgroundColor: "#E8262D", marginRight: 12 }),
            h("span", { fontWeight: 700, color: "#E8262D", letterSpacing: "0.1em" }, "REC"),
          ),
          h("span", { color: "rgba(255,255,255,0.72)", letterSpacing: "0.08em" }, timecode),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "flex-start" },
          h(
            "div",
            {
              fontFamily: "IBM Plex Mono",
              fontSize: 22,
              letterSpacing: "0.14em",
              border: "1px solid rgba(255,255,255,0.35)",
              backgroundColor: "rgba(0,0,0,0.55)",
              paddingLeft: 18,
              paddingRight: 18,
              paddingTop: 10,
              paddingBottom: 10,
              marginBottom: 28,
            },
            label,
          ),
          accentHeadlineNode(
            title,
            { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: fs, lineHeight: 0.98, color: "#FFFFFF" },
            { color: "#E8262D" },
            true,
          ),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", width: "100%", marginTop: 42, fontFamily: "IBM Plex Mono", fontSize: 22, color: "rgba(255,255,255,0.68)" },
            h("span", {}, "xReels. ORIGINAL"),
            h("span", {}, "ЛИСТАЙ ->"),
          ),
        ),
      ),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const fs = titleSize(title, 86, 62);
    const kwFs = keyword.length <= 5 ? 168 : keyword.length <= 9 ? 124 : 92;
    return rootFrame(
      ctx,
      "#070707",
      photo ? imgEl(photo, { position: "absolute", top: 0, left: 0, width: ctx.width, height: ctx.height, objectFit: "cover", opacity: 0.32 }) : null,
      insetBox(0, 0, 0, 0, {
        backgroundImage: "linear-gradient(180deg, rgba(7,7,7,0.8) 0%, rgba(7,7,7,0.65) 45%, rgba(7,7,7,0.96) 100%)",
      }),
      insetBox(
        80,
        64,
        80,
        64,
        { justifyContent: "space-between", alignItems: "center", color: "#FFFFFF", textAlign: "center" },
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 24, letterSpacing: "0.24em", color: "rgba(255,255,255,0.62)" }, "ФИНАЛЬНЫЙ КАДР"),
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "center", width: "100%" },
          h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: fs, lineHeight: 1.0, textAlign: "center" }, title.toUpperCase()),
          h(
            "div",
            {
              width: "100%",
              marginTop: 44,
              backgroundColor: "#E8262D",
              paddingTop: 34,
              paddingBottom: 34,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            },
            h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: kwFs, lineHeight: 0.95, color: "#FFFFFF", letterSpacing: "0.06em" }, keyword),
          ),
          h("div", { marginTop: 38, fontSize: 32, lineHeight: 1.4, color: "rgba(255,255,255,0.84)", textAlign: "center", maxWidth: 820 }, instruction),
        ),
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 44, color: "#E8262D" }, "↓"),
      ),
    );
  }

  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 1) {
    // Контактный лист из 3 вертикальных кадров
    const bullets = extractSlideBullets(ctx.slide, 3);
    const captions = [
      bullets[0] || "Лицо крупно",
      bullets[1] || "Движение в кадре",
      bullets[2] || "Резкий поворот",
    ];
    const frames = [0, 1, 2].map((fIdx) => ({
      src: resolveSlidePhoto(ctx, fIdx),
      code: String(12 + fIdx) + "A",
      cap: captions[fIdx]!,
      active: fIdx === 0,
    }));
    const sprockets = Array.from({ length: 14 }, (_, k) =>
      h("div", { key: k, width: 32, height: 18, borderRadius: 4, backgroundColor: "#070707" }),
    );
    return rootFrame(
      ctx,
      "#0B0B0C",
      insetBox(
        64,
        56,
        64,
        56,
        { justifyContent: "space-between", color: "#FFFFFF" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
          h(
            "div",
            { maxWidth: 660, display: "flex" },
            accentHeadlineNode(
              title,
              { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 68, 52), lineHeight: 1.0, color: "#FFFFFF" },
              { color: "#E8262D" },
              true,
            ),
          ),
          h(
            "div",
            { display: "flex", flexDirection: "column", alignItems: "flex-end", fontFamily: "IBM Plex Mono", fontSize: 20, color: "#E8262D" },
            h("span", {}, "КОНТАКТНЫЙ ЛИСТ"),
            h("span", { marginTop: 6, color: "rgba(255,255,255,0.52)" }, "КАДР " + pad2(ctx.index + 1) + " / " + pad2(ctx.total)),
          ),
        ),
        // Плёнка с 3 кадрами
        h(
          "div",
          { display: "flex", flexDirection: "column", backgroundColor: "#18181A", paddingTop: 16, paddingBottom: 16, paddingLeft: 18, paddingRight: 18 },
          h("div", { display: "flex", flexDirection: "row", justifyContent: "space-between", marginBottom: 16 }, ...sprockets),
          h(
            "div",
            { display: "flex", flexDirection: "row", gap: 18, height: 690 },
            ...frames.map((fr) =>
              h(
                "div",
                {
                  flex: 1,
                  position: "relative",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  overflow: "hidden",
                  backgroundColor: "#111",
                  border: fr.active ? "3px solid #E8262D" : "1px solid rgba(255,255,255,0.16)",
                },
                fr.src ? imgEl(fr.src, { position: "absolute", top: 0, left: 0, width: "100%", height: "100%", objectFit: "cover" }) : null,
                insetBox(0, 0, 0, 0, {
                  backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.88) 100%)",
                }),
                h(
                  "div",
                  { position: "relative", display: "flex", flexDirection: "column", padding: 20 },
                  h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: "#E8262D", marginBottom: 6 }, fr.code),
                  h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 30, lineHeight: 1.08, color: "#FFFFFF" }, fr.cap.toUpperCase().slice(0, 40)),
                ),
              ),
            ),
          ),
          h("div", { display: "flex", flexDirection: "row", justifyContent: "space-between", marginTop: 16 }, ...sprockets),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", fontSize: 28, color: "rgba(255,255,255,0.82)" },
          h("span", {}, sub ? sub.slice(0, 72) : "Меняй план каждые 2-3 секунды"),
          h("span", { fontFamily: "IBM Plex Mono", color: "#E8262D" }, "->"),
        ),
      ),
    );
  }

  // Вариант 0: крупный контурный номер + тёмный кадр + красная плашка акцента
  return rootFrame(
    ctx,
    "#070707",
    photo ? imgEl(photo, { position: "absolute", top: 0, left: 0, width: ctx.width, height: ctx.height, objectFit: "cover", opacity: 0.48 }) : null,
    insetBox(0, 0, 0, 0, {
      backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.25) 40%, rgba(0,0,0,0.92) 82%, rgba(0,0,0,0.98) 100%)",
    }),
    insetBox(
      64,
      64,
      64,
      64,
      { justifyContent: "space-between", color: "#FFFFFF" },
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 24, letterSpacing: "0.14em", color: "#E8262D" }, "КАДР " + pad2(ctx.index + 1) + " / " + label.slice(0, 18)),
        h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 250, lineHeight: 0.82, color: "rgba(255,255,255,0.16)" }, pad2(ctx.index)),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column" },
        accentHeadlineNode(
          title,
          { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 96, 68), lineHeight: 0.98, color: "#FFFFFF" },
          { color: "#E8262D" },
          true,
        ),
        sub ? h("div", { marginTop: 28, fontSize: 32, lineHeight: 1.44, color: "rgba(255,255,255,0.84)", maxWidth: 860 }, sub) : null,
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", marginTop: 36, fontFamily: "IBM Plex Mono", fontSize: 22, color: "rgba(255,255,255,0.52)" },
          h("span", {}, handleText(ctx)),
          h("span", {}, timecode),
        ),
      ),
    ),
  );
}

/* ============================================================================
 * 3. IPHONE NOTES - Заметка в телефоне
 * ========================================================================== */
function notesHeader(dimmed = false): VNode {
  return h(
    "div",
    { display: "flex", flexDirection: "column", width: "100%" },
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 28, paddingLeft: 68, paddingRight: 68, fontSize: 28, fontWeight: 700, color: "#1C1C1E" },
      h("span", {}, "9:41"),
      h(
        "div",
        { display: "flex", flexDirection: "row", alignItems: "center", gap: 10 },
        h("div", { width: 22, height: 14, borderRadius: 3, backgroundColor: "#1C1C1E" }),
        h("div", { width: 38, height: 18, borderRadius: 5, border: "2px solid #1C1C1E", padding: 2, display: "flex" }, h("div", { flex: 1, backgroundColor: "#1C1C1E", borderRadius: 2 })),
      ),
    ),
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 24, paddingLeft: 56, paddingRight: 56, fontSize: 34, fontWeight: 600, color: dimmed ? "#B58600" : "#D99E00" },
      h("span", {}, "< Заметки"),
      h("span", {}, "Готово"),
    ),
    h("div", { textAlign: "center", alignSelf: "center", marginTop: 10, fontSize: 22, color: "#8E8E93" }, "26 декабря 2026 г., 09:41"),
  );
}

function renderIphoneNotes(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "Как перестать терять зрителя на 2-й секунде");
  const sub = cleanText(ctx.slide.subtitle);
  const photo = resolveSlidePhoto(ctx);
  const bullets = extractSlideBullets(ctx.slide, 5);

  if (ctx.kind === "cover") {
    return rootFrame(
      ctx,
      "#FFFFFF",
      notesHeader(false),
      h(
        "div",
        { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", paddingTop: 32, paddingBottom: 56, paddingLeft: 64, paddingRight: 64, color: "#1C1C1E" },
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { fontWeight: 800, fontSize: titleSize(title, 66, 52), lineHeight: 1.12, letterSpacing: "-0.02em" }, title),
          h("div", { marginTop: 28, fontSize: 34, lineHeight: 1.45, color: "#3A3A3C" }, sub || "Записал короткий разбор после десятков роликов: дело не в камере и не в сложном монтаже."),
          // Папка заметок
          h(
            "div",
            { marginTop: 44, borderRadius: 28, border: "1px solid #ECEAE4", overflow: "hidden", display: "flex", flexDirection: "column", backgroundColor: "#FFFFFF" },
            h(
              "div",
              { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#FDF6DC", paddingTop: 22, paddingBottom: 22, paddingLeft: 28, paddingRight: 28 },
              h("span", { fontWeight: 700, fontSize: 28, color: "#1C1C1E" }, "Папка «Идеи для рилсов»"),
              h("span", { fontSize: 24, color: "#8E8E93" }, String(ctx.total) + " слайдов"),
            ),
            h(
              "div",
              { display: "flex", flexDirection: "row", justifyContent: "space-between", paddingTop: 22, paddingBottom: 22, paddingLeft: 28, paddingRight: 28, borderTop: "1px solid #F2F2F7", fontSize: 26 },
              h("span", { fontWeight: 600 }, "Хуки, которые сработали"),
              h("span", { color: "#8E8E93" }, "вчера"),
            ),
            h(
              "div",
              { display: "flex", flexDirection: "row", justifyContent: "space-between", paddingTop: 22, paddingBottom: 22, paddingLeft: 28, paddingRight: 28, borderTop: "1px solid #F2F2F7", fontSize: 26 },
              h("span", { fontWeight: 600 }, "Что снимать на этой неделе"),
              h("span", { color: "#8E8E93" }, "сегодня"),
            ),
          ),
          h(
            "div",
            { marginTop: 42, display: "flex", flexDirection: "row", alignItems: "center", fontSize: 34, lineHeight: 1.4, color: "#1C1C1E" },
            h("span", {}, "Ниже - мой чек-лист, листай"),
            h("div", { width: 4, height: 42, backgroundColor: "#E0A800", marginLeft: 8 }),
          ),
        ),
        h("div", { fontSize: 24, color: "#8E8E93" }, "xReels. · личные заметки"),
      ),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const kwFs = keyword.length <= 5 ? 116 : keyword.length <= 9 ? 88 : 68;
    const shareTiles = [
      { label: "Отправить", bg: "#29A9EB" },
      { label: "Чат", bg: "#25D366" },
      { label: "Заметки", bg: "#FFCC00" },
      { label: "Копия", bg: "#8E8E93" },
      { label: "Сохранить", bg: "#E5E5EA" },
    ];
    return rootFrame(
      ctx,
      "#DCDCE0",
      notesHeader(true),
      h(
        "div",
        { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", paddingTop: 32, paddingBottom: 48, paddingLeft: 60, paddingRight: 60, color: "#1C1C1E" },
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "flex-start" },
          h("div", { fontWeight: 800, fontSize: titleSize(title, 62, 48), lineHeight: 1.12 }, title),
          h("div", { marginTop: 24, fontSize: 34, lineHeight: 1.42, color: "#2C2C2E" }, instruction),
          h(
            "div",
            {
              marginTop: 42,
              backgroundColor: "#E8B800",
              borderRadius: 28,
              paddingTop: 24,
              paddingBottom: 24,
              paddingLeft: 48,
              paddingRight: 48,
              transform: "rotate(-2deg)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            },
            h("span", { fontWeight: 800, fontSize: kwFs, lineHeight: 1, color: "#1C1C1E", letterSpacing: "0.02em" }, keyword),
          ),
        ),
        // Нижняя панель «Поделиться заметкой»
        h(
          "div",
          { backgroundColor: "#FFFFFF", borderRadius: 36, padding: 34, display: "flex", flexDirection: "column" },
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 28 },
            h("span", { fontWeight: 700, fontSize: 30, color: "#1C1C1E" }, "Поделиться заметкой"),
            h("span", { fontSize: 26, color: "#8E8E93" }, "×"),
          ),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between" },
            ...shareTiles.map((tile) =>
              h(
                "div",
                { display: "flex", flexDirection: "column", alignItems: "center", width: 150 },
                h("div", { width: 88, height: 88, borderRadius: 24, backgroundColor: tile.bg }),
                h("span", { marginTop: 12, fontSize: 21, color: "#3A3A3C" }, tile.label),
              ),
            ),
          ),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 1) {
    // Нумерованный список + встроенное фото с подписью
    const rules = bullets.length >= 2 ? bullets.slice(0, 3) : [sub || "Начни с боли, которую зритель узнаёт с первой фразы", "Назови цифру или конкретный срок", "Пообещай итог, но раскрой его позже"];
    return rootFrame(
      ctx,
      "#FFFFFF",
      notesHeader(false),
      h(
        "div",
        { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", paddingTop: 28, paddingBottom: 52, paddingLeft: 64, paddingRight: 64, color: "#1C1C1E" },
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { fontWeight: 800, fontSize: titleSize(title, 60, 48), lineHeight: 1.12, marginBottom: 30 }, title),
          ...rules.map((item, idx) =>
            h(
              "div",
              { display: "flex", flexDirection: "row", alignItems: "flex-start", marginBottom: 22 },
              h("span", { fontWeight: 800, fontSize: 34, color: "#D99E00", width: 48 }, String(idx + 1) + "."),
              h("span", { flex: 1, fontSize: 32, lineHeight: 1.38, color: "#1C1C1E" }, item),
            ),
          ),
        ),
        photo
          ? h(
              "div",
              { position: "relative", width: "100%", height: 340, borderRadius: 28, overflow: "hidden", display: "flex", backgroundColor: "#F2F2F7" },
              imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }),
              h(
                "div",
                { position: "absolute", left: 24, bottom: 24, backgroundColor: "rgba(255,255,255,0.92)", borderRadius: 14, paddingLeft: 18, paddingRight: 18, paddingTop: 10, paddingBottom: 10, fontSize: 22, fontWeight: 600, color: "#1C1C1E" },
                "Сохрани, чтобы свериться перед съёмкой",
              ),
            )
          : null,
      ),
    );
  }

  // Вариант 0: чек-лист с жёлтыми галочками и выделением маркером
  const items = bullets.length >= 2
    ? bullets.slice(0, 5)
    : [
        "Лицо или движение в первом кадре",
        "Одна мысль на слайд, а не три сразу",
        "Текст на экране читается без звука",
        "Первая фраза обещает результат",
        "В конце понятно, что сделать дальше",
      ];
  return rootFrame(
    ctx,
    "#FFFFFF",
    notesHeader(false),
    h(
      "div",
      { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", paddingTop: 28, paddingBottom: 56, paddingLeft: 64, paddingRight: 64, color: "#1C1C1E" },
      h(
        "div",
        { display: "flex", flexDirection: "column" },
        h("div", { fontWeight: 800, fontSize: titleSize(title, 62, 48), lineHeight: 1.12, marginBottom: 36 }, title),
        ...items.map((item, idx) => {
          const checked = idx < Math.ceil(items.length / 2);
          return h(
            "div",
            { display: "flex", flexDirection: "row", alignItems: "flex-start", marginBottom: 28 },
            h(
              "div",
              {
                width: 44,
                height: 44,
                borderRadius: 22,
                marginRight: 22,
                marginTop: 4,
                backgroundColor: checked ? "#E0A800" : "#FFFFFF",
                border: checked ? "2px solid #E0A800" : "3px solid #E0A800",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#FFFFFF",
                fontWeight: 800,
                fontSize: 24,
              },
              checked ? "✓" : "",
            ),
            h(
              "span",
              {
                flex: 1,
                fontSize: 33,
                lineHeight: 1.35,
                color: checked ? "#8E8E93" : "#1C1C1E",
                textDecoration: checked ? "line-through" : "none",
              },
              item,
            ),
          );
        }),
      ),
      h(
        "div",
        { backgroundColor: "#FFF0A8", borderRadius: 12, paddingTop: 18, paddingBottom: 18, paddingLeft: 24, paddingRight: 24, fontSize: 30, fontWeight: 600, lineHeight: 1.35, color: "#1C1C1E" },
        "Если хотя бы один пункт пустой - зритель уйдёт",
      ),
    ),
  );
}

/* ============================================================================
 * 4. NEWSPAPER - Газетная вырезка
 * ========================================================================== */
function renderNewspaper(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "Рилсы стали скучными. Вот почему");
  const sub = cleanText(ctx.slide.subtitle);
  const label = cleanText(ctx.label, "XREELS TIMES").toUpperCase();
  const photo = resolveSlidePhoto(ctx);
  const pageNum = pad2(ctx.index + 1);

  if (ctx.kind === "cover") {
    const words = title.toUpperCase().split(/\s+/);
    const midStart = Math.max(1, Math.floor(words.length / 3));
    const midEnd = Math.min(words.length, midStart + Math.max(1, Math.ceil(words.length / 3)));
    const line1 = words.slice(0, midStart).join(" ");
    const line2 = words.slice(midStart, midEnd).join(" ");
    const line3 = words.slice(midEnd).join(" ");
    const fs = titleSize(title, 96, 68);
    return rootFrame(
      ctx,
      "#E9E2D2",
      insetBox(
        42,
        52,
        42,
        52,
        { justifyContent: "space-between", color: "#1A1A1A" },
        // Газетная шапка
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { height: 2, backgroundColor: "#1A1A1A" }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", paddingTop: 10, paddingBottom: 10, fontFamily: "Inter", fontSize: 18, fontWeight: 700, letterSpacing: "0.06em" },
            h("span", {}, "СУББОТА, 26 ДЕКАБРЯ 2026"),
            h("span", {}, "ЦЕНА: ОДИН КОММЕНТАРИЙ"),
            h("span", {}, "№ 48"),
          ),
          h("div", { height: 2, backgroundColor: "#1A1A1A" }),
          h("div", { fontFamily: "PT Serif", fontWeight: 700, fontSize: 88, textAlign: "center", alignSelf: "center", letterSpacing: "0.02em", marginTop: 10, marginBottom: 6 }, "XREELS TIMES"),
          h("div", { height: 3, backgroundColor: "#1A1A1A" }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", paddingTop: 8, paddingBottom: 8, fontFamily: "Inter", fontSize: 18, fontWeight: 700, letterSpacing: "0.08em" },
            h("span", {}, label),
            h("span", {}, "XREELS.ONE"),
            h("span", {}, "РАЗБОРЫ И ТРЕНДЫ"),
          ),
          h("div", { height: 1, backgroundColor: "#1A1A1A" }),
        ),
        // Заголовок с инвертированной центральной строкой
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "center", marginTop: 12 },
          line1 ? h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: fs, lineHeight: 0.96, textAlign: "center" }, line1) : null,
          line2
            ? h(
                "div",
                { backgroundColor: "#1A1A1A", color: "#E9E2D2", fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: fs, lineHeight: 0.98, paddingLeft: 24, paddingRight: 24, paddingTop: 4, paddingBottom: 6, marginTop: 4, marginBottom: 4 },
                line2,
              )
            : null,
          line3 ? h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: fs, lineHeight: 0.96, textAlign: "center" }, line3) : null,
          sub
            ? h("div", { marginTop: 18, fontFamily: "PT Serif", fontStyle: "italic", fontSize: 30, lineHeight: 1.32, textAlign: "center", maxWidth: 860 }, sub)
            : null,
        ),
        // Низ: ч/б фото слева + колонка «В НОМЕРЕ» справа
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 32, height: 420, marginTop: 16 },
          h(
            "div",
            { flex: 3, display: "flex", flexDirection: "column" },
            h(
              "div",
              { flex: 1, overflow: "hidden", display: "flex", backgroundColor: "#262626", border: "1px solid #1A1A1A" },
              photo ? imgEl(photo, { width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(100%) contrast(115%)" }) : null,
            ),
            h("span", { marginTop: 8, fontFamily: "PT Serif", fontStyle: "italic", fontSize: 18, color: "#4A463E" }, "Фото: архив редакции xReels."),
          ),
          h(
            "div",
            { flex: 2, display: "flex", flexDirection: "column", borderLeft: "2px solid #1A1A1A", paddingLeft: 24 },
            h("div", { fontFamily: "Inter", fontWeight: 800, fontSize: 24, letterSpacing: "0.06em", paddingBottom: 10, borderBottom: "2px solid #1A1A1A" }, "В НОМЕРЕ"),
            h(
              "div",
              { marginTop: 14, fontFamily: "PT Serif", fontSize: 23, lineHeight: 1.42, color: "#222" },
              "Почему одинаковые слайды усыпляют зрителя. Как первая фраза решает судьбу ролика и как забрать готовый разбор в финале. Листай дальше.",
            ),
          ),
        ),
      ),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const kwFs = keyword.length <= 5 ? 190 : keyword.length <= 9 ? 136 : 96;
    return rootFrame(
      ctx,
      "#E9E2D2",
      insetBox(
        56,
        56,
        56,
        56,
        { border: "5px solid #1A1A1A", padding: 14, backgroundColor: "#F3EEE1" },
        h(
          "div",
          { flex: 1, border: "2px solid #1A1A1A", padding: 48, display: "flex", flexDirection: "column", justifyContent: "space-between", alignItems: "center", color: "#1A1A1A" },
          h("span", { fontFamily: "Inter", fontWeight: 700, fontSize: 24, letterSpacing: "0.24em", color: "#575248" }, "· · · ВЫРЕЖИ И СОХРАНИ · · ·"),
          h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 96, 66), lineHeight: 0.98, textAlign: "center" }, title.toUpperCase()),
          h(
            "div",
            { width: "100%", border: "4px dashed #1A1A1A", paddingTop: 38, paddingBottom: 38, paddingLeft: 28, paddingRight: 28, display: "flex", flexDirection: "column", alignItems: "center", backgroundColor: "#FAF7EE" },
            h("span", { fontFamily: "PT Serif", fontStyle: "italic", fontSize: 32, color: "#333", marginBottom: 14 }, "Напиши в комментариях кодовое слово"),
            h("span", { fontFamily: "Inter", fontWeight: 800, fontSize: kwFs, lineHeight: 0.95, letterSpacing: "0.04em" }, keyword),
          ),
          h("div", { fontFamily: "PT Serif", fontSize: 34, lineHeight: 1.38, textAlign: "center", maxWidth: 760 }, instruction),
          h("span", { fontFamily: "Inter", fontWeight: 700, fontSize: 21, letterSpacing: "0.14em", color: "#575248" }, "XREELS. · XREELS.ONE · ВЫПУСК № 48"),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 1) {
    // Вырезка на скотче: Миф и Факт (или До / После) + штамп «ПРОВЕРЕНО»
    const cmp = extractCompareBlock(ctx.slide, "МИФ", "ФАКТ");
    const p1 = resolveSlidePhoto(ctx, 0);
    const p2 = resolveSlidePhoto(ctx, 1);
    return rootFrame(
      ctx,
      "#E3DAC6",
      insetBox(
        82,
        72,
        82,
        72,
        { backgroundColor: "#F6F2E8", padding: 54, justifyContent: "space-between", transform: "rotate(-1deg)", border: "1px solid rgba(26,26,26,0.16)", color: "#1A1A1A" },
        // Скотч сверху
        h("div", { position: "absolute", top: -26, left: 70, width: 170, height: 48, backgroundColor: "rgba(218,198,158,0.82)", transform: "rotate(-26deg)" }),
        h("div", { position: "absolute", top: -26, right: 70, width: 170, height: 48, backgroundColor: "rgba(218,198,158,0.82)", transform: "rotate(24deg)" }),
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("span", { fontFamily: "Inter", fontWeight: 700, fontSize: 20, letterSpacing: "0.14em", color: "#686258" }, "РУБРИКА · ВЫРЕЗКА ИЗ № 48"),
          h("div", { marginTop: 14, fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 82, 58), lineHeight: 0.98 }, title.toUpperCase()),
          h("div", { height: 3, backgroundColor: "#1A1A1A", marginTop: 24 }),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 36, marginTop: 28, flex: 1 },
          h(
            "div",
            { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" },
            h(
              "div",
              { display: "flex", flexDirection: "column", alignItems: "flex-start" },
              h("span", { backgroundColor: "#1A1A1A", color: "#F6F2E8", fontFamily: "Inter", fontWeight: 800, fontSize: 24, paddingLeft: 16, paddingRight: 16, paddingTop: 6, paddingBottom: 6 }, cmp.leftLabel.toUpperCase()),
              h("div", { marginTop: 18, fontFamily: "PT Serif", fontSize: 28, lineHeight: 1.42 }, cmp.leftItems.join(" ")),
            ),
            p1 ? h("div", { width: "100%", height: 280, overflow: "hidden", display: "flex", marginTop: 20, border: "1px solid #1A1A1A" }, imgEl(p1, { width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(100%)" })) : null,
          ),
          h(
            "div",
            { flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" },
            h(
              "div",
              { display: "flex", flexDirection: "column", alignItems: "flex-start" },
              h("span", { border: "3px solid #1A1A1A", color: "#1A1A1A", fontFamily: "Inter", fontWeight: 800, fontSize: 24, paddingLeft: 16, paddingRight: 16, paddingTop: 4, paddingBottom: 4 }, cmp.rightLabel.toUpperCase()),
              h("div", { marginTop: 18, fontFamily: "PT Serif", fontSize: 28, lineHeight: 1.42 }, cmp.rightItems.join(" ")),
            ),
            p2 ? h("div", { width: "100%", height: 280, overflow: "hidden", display: "flex", marginTop: 20, border: "1px solid #1A1A1A" }, imgEl(p2, { width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(100%)" })) : null,
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "flex-end", marginTop: 24 },
          h(
            "span",
            { border: "4px solid #B83C24", color: "#B83C24", fontFamily: "Inter", fontWeight: 800, fontSize: 30, letterSpacing: "0.14em", paddingLeft: 20, paddingRight: 20, paddingTop: 8, paddingBottom: 8, transform: "rotate(-6deg)" },
            "ПРОВЕРЕНО",
          ),
        ),
      ),
    );
  }

  // Вариант 0: газетная страница с 2 колонками + врезка редакции внизу
  const [col1, col2] = splitTwoColumns(sub || "Когда обложка, середина и финал собраны по одному макету, глазу не за что зацепиться. Ритм держит чередование: фото, крупная цитата, список, цифра.");
  return rootFrame(
    ctx,
    "#E9E2D2",
    insetBox(
      48,
      56,
      56,
      56,
      { justifyContent: "space-between", color: "#1A1A1A" },
      h(
        "div",
        { display: "flex", flexDirection: "column" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "Inter", fontWeight: 700, fontSize: 20, letterSpacing: "0.08em", paddingBottom: 12, borderBottom: "3px solid #1A1A1A" },
          h("span", {}, "XREELS TIMES"),
          h("span", {}, "РАЗБОР"),
          h("span", {}, "СТР. " + pageNum),
        ),
        h("div", { marginTop: 28, fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 88, 62), lineHeight: 0.98 }, title.toUpperCase()),
        h("div", { marginTop: 18, fontFamily: "PT Serif", fontStyle: "italic", fontSize: 26, color: "#4A463E" }, "Отдел разборов · специальный выпуск"),
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 40, marginTop: 32 },
          h("div", { flex: 1, fontFamily: "PT Serif", fontSize: 29, lineHeight: 1.48 }, col1),
          col2 ? h("div", { flex: 1, fontFamily: "PT Serif", fontSize: 29, lineHeight: 1.48 }, col2) : null,
        ),
      ),
      h(
        "div",
        { backgroundColor: "#F5F0E3", border: "3px solid #1A1A1A", padding: 36, transform: "rotate(-1deg)", display: "flex", flexDirection: "column" },
        h("span", { fontFamily: "Inter", fontWeight: 700, fontSize: 19, letterSpacing: "0.14em", color: "#575248", marginBottom: 12 }, "ВРЕЗКА РЕДАКЦИИ"),
        h("div", { fontFamily: "PT Serif", fontStyle: "italic", fontSize: 40, lineHeight: 1.25 }, "«Один слайд - одна мысль. И каждый слайд - новый кадр.»"),
      ),
    ),
  );
}

/* ============================================================================
 * 5. SWISS POSTER - Швейцарский плакат
 * ========================================================================== */
function swissGridBg(dark: boolean): VNode {
  const line = dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)";
  const vLines = [180, 360, 540, 720, 900].map((x) =>
    h("div", { key: "v" + x, position: "absolute", top: 0, bottom: 0, left: x, width: 1, backgroundColor: line }),
  );
  const hLines = [180, 360, 540, 720, 900, 1080, 1260].map((y) =>
    h("div", { key: "h" + y, position: "absolute", left: 0, right: 0, top: y, height: 1, backgroundColor: line }),
  );
  return h("div", { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, display: "flex" }, ...vLines, ...hLines);
}

function renderSwissPoster(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "5 ошибок в рилсах, которые ты повторяешь");
  const sub = cleanText(ctx.slide.subtitle);
  const label = cleanText(ctx.label, "ПЛАКАТ № 05").toUpperCase();
  const numStr = pad2(ctx.index);
  const ratioStr = pad2(ctx.index + 1) + " / " + pad2(ctx.total);

  if (ctx.kind === "cover") {
    const fs = titleSize(title, 104, 72);
    return rootFrame(
      ctx,
      "#F1F0EC",
      swissGridBg(false),
      insetBox(
        48,
        58,
        48,
        58,
        { justifyContent: "space-between", color: "#111111" },
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { height: 3, backgroundColor: "#111111", marginBottom: 14 }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 22, letterSpacing: "0.06em" },
            h("span", {}, "XREELS."),
            h("span", {}, label),
            h("span", {}, "2026"),
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column", marginTop: 24 },
          accentHeadlineNode(
            title,
            { fontFamily: "Inter", fontWeight: 800, fontSize: fs, lineHeight: 0.96, letterSpacing: "-0.03em", color: "#111111" },
            { color: "#E63329" },
            true,
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 28 },
            h("div", { fontSize: 30, lineHeight: 1.38, maxWidth: 640, color: "#222" }, sub || "Разбор по пунктам. Проверь себя на каждом слайде и сохрани последний."),
            h(
              "div",
              { width: 120, height: 120, borderRadius: 60, backgroundColor: "#111111", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 54, fontWeight: 700 },
              "->",
            ),
          ),
          h("div", { height: 3, backgroundColor: "#111111", marginBottom: 14 }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 22, letterSpacing: "0.06em" },
            h("span", {}, "XREELS.ONE"),
            h("span", {}, "ЛИСТАЙ"),
          ),
        ),
      ),
      h("div", { position: "absolute", left: 0, right: 0, bottom: 0, height: 18, backgroundColor: "#E63329" }),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const kwFs = keyword.length <= 5 ? 240 : keyword.length <= 9 ? 160 : 112;
    return rootFrame(
      ctx,
      "#111111",
      swissGridBg(true),
      insetBox(
        48,
        58,
        48,
        58,
        { justifyContent: "space-between", color: "#FFFFFF" },
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { height: 3, backgroundColor: "#FFFFFF", marginBottom: 14 }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 22, letterSpacing: "0.06em" },
            h("span", {}, "XREELS."),
            h("span", {}, "ФИНАЛ"),
            h("span", {}, ratioStr),
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { fontWeight: 800, fontSize: titleSize(title, 76, 54), lineHeight: 1.0, letterSpacing: "-0.02em" }, title.toUpperCase()),
          h("div", { marginTop: 48, fontSize: 28, color: "rgba(255,255,255,0.72)" }, "Напиши в комментариях:"),
          h("div", { marginTop: 12, fontWeight: 800, fontSize: kwFs, lineHeight: 0.9, letterSpacing: "-0.03em", color: "#E63329" }, keyword),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 26 },
            h("div", { fontSize: 30, lineHeight: 1.38, maxWidth: 640, color: "rgba(255,255,255,0.85)" }, instruction),
            h(
              "div",
              { width: 120, height: 120, borderRadius: 60, backgroundColor: "#E63329", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 56, fontWeight: 800 },
              "↓",
            ),
          ),
          h("div", { height: 2, backgroundColor: "rgba(255,255,255,0.35)", marginBottom: 14 }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 22, letterSpacing: "0.06em" },
            h("span", {}, "XREELS.ONE"),
            h("span", {}, "КОММЕНТАРИИ НИЖЕ"),
          ),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 0) {
    // Ярко-красный акцентный швейцарский слайд с гигантским номером
    return rootFrame(
      ctx,
      "#E63329",
      swissGridBg(true),
      insetBox(
        48,
        58,
        48,
        58,
        { justifyContent: "space-between", color: "#FFFFFF" },
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { height: 3, backgroundColor: "#FFFFFF", marginBottom: 14 }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 22, letterSpacing: "0.06em" },
            h("span", {}, "XREELS."),
            h("span", {}, "ОШИБКА"),
            h("span", {}, ratioStr),
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("div", { fontWeight: 800, fontSize: 270, lineHeight: 0.85, letterSpacing: "-0.04em" }, ctx.slide.bigNum || numStr),
          h("div", { marginTop: 40, fontWeight: 800, fontSize: titleSize(title, 82, 58), lineHeight: 0.98, letterSpacing: "-0.02em" }, title.toUpperCase() + " ->"),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          sub ? h("div", { fontSize: 32, lineHeight: 1.4, color: "rgba(255,255,255,0.92)", maxWidth: 780, marginBottom: 34 }, sub) : null,
          h("div", { height: 3, backgroundColor: "#FFFFFF", marginBottom: 14 }),
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 22, letterSpacing: "0.06em" },
            h("span", {}, "XREELS.ONE"),
            h("span", {}, "ДАЛЬШЕ"),
          ),
        ),
      ),
    );
  }

  // Вариант 1: светлый швейцарский слайд с красной цифрой справа + сравнение «Так не надо / Так лучше»
  const cmp = extractCompareBlock(ctx.slide, "× ТАК НЕ НАДО", "✓ ТАК ЛУЧШЕ");
  return rootFrame(
    ctx,
    "#F1F0EC",
    swissGridBg(false),
    insetBox(
      48,
      58,
      48,
      58,
      { justifyContent: "space-between", color: "#111111" },
      h(
        "div",
        { display: "flex", flexDirection: "column" },
        h("div", { height: 3, backgroundColor: "#111111", marginBottom: 14 }),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 22, letterSpacing: "0.06em" },
          h("span", {}, "XREELS."),
          h("span", {}, "РАЗБОР"),
          h("span", {}, ratioStr),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: 28 },
          h("span", { backgroundColor: "#111111", color: "#FFFFFF", fontWeight: 800, fontSize: 22, letterSpacing: "0.08em", paddingLeft: 18, paddingRight: 18, paddingTop: 10, paddingBottom: 10 }, "СРАВНИ"),
          h("span", { fontWeight: 800, fontSize: 220, lineHeight: 0.82, letterSpacing: "-0.04em", color: "#E63329" }, ctx.slide.bigNum || numStr),
        ),
      ),
      accentHeadlineNode(
        title,
        { fontFamily: "Inter", fontWeight: 800, fontSize: titleSize(title, 82, 58), lineHeight: 0.98, letterSpacing: "-0.03em", color: "#111111" },
        { color: "#E63329" },
        true,
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column" },
        h("div", { height: 3, backgroundColor: "#111111", marginBottom: 24 }),
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 40, marginBottom: 28 },
          h(
            "div",
            { flex: 1, display: "flex", flexDirection: "column" },
            h("span", { fontWeight: 800, fontSize: 22, color: "#E63329", marginBottom: 10 }, cmp.leftLabel.toUpperCase()),
            h("div", { fontSize: 26, lineHeight: 1.4, color: "#222" }, cmp.leftItems.join(" ")),
          ),
          h(
            "div",
            { flex: 1, display: "flex", flexDirection: "column" },
            h("span", { fontWeight: 800, fontSize: 22, color: "#111111", marginBottom: 10 }, cmp.rightLabel.toUpperCase()),
            h("div", { fontSize: 26, lineHeight: 1.4, color: "#222" }, cmp.rightItems.join(" ")),
          ),
        ),
        h("div", { height: 2, backgroundColor: "#111111", marginBottom: 12 }),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 22 },
          h("span", {}, "XREELS.ONE"),
          h("span", {}, "ДАЛЬШЕ ->"),
        ),
      ),
    ),
  );
}

/* ============================================================================
 * 6. SEAMLESS - Бесшовная лента (сквозная дорога через стыки)
 * ========================================================================== */
function seamlessRoadSvg(index: number, total: number, width: number, height: number): VNode {
  // Высота входа и выхода дороги согласована между соседними слайдами (yOut(i) === yIn(i+1))!
  const yPts = [0.84, 0.78, 0.85, 0.74, 0.81, 0.76, 0.83, 0.77];
  const yIn = Math.round(height * yPts[index % yPts.length]!);
  const yOut = Math.round(height * yPts[(index + 1) % yPts.length]!);
  const yMid = Math.round((yIn + yOut) / 2 + (index % 2 === 0 ? -46 : 46));
  const hillY1 = Math.round(height * (0.64 - (index % 2) * 0.04));
  const hillY2 = Math.round(height * (0.64 - ((index + 1) % 2) * 0.04));
  const pinX = Math.round(width * (index === total - 1 ? 0.52 : index % 2 === 0 ? 0.58 : 0.42));
  const pinY = Math.round((yIn + yMid * 2 + yOut) / 4);

  const roadD = `M -20 ${yIn} Q ${Math.round(width * 0.5)} ${yMid} ${width + 20} ${yOut}`;
  const hillD = `M 0 ${hillY1} Q ${Math.round(width * 0.5)} ${Math.round((hillY1 + hillY2) / 2 - 50)} ${width} ${hillY2} L ${width} ${height} L 0 ${height} Z`;

  return svgEl(
    `0 0 ${width} ${height}`,
    width,
    height,
    [
      { type: "path", props: { d: hillD, fill: "#E5C19B", opacity: "0.72" } },
      { type: "path", props: { d: roadD, fill: "none", stroke: "#231E1B", strokeWidth: "86", strokeLinecap: "round" } },
      { type: "path", props: { d: roadD, fill: "none", stroke: "#FFF8EE", strokeWidth: "6", strokeDasharray: "28 24" } },
      { type: "circle", props: { cx: String(pinX), cy: String(pinY), r: "24", fill: "#E8553A", stroke: "#FFFFFF", strokeWidth: "8" } },
    ],
    { position: "absolute", top: 0, left: 0 },
  );
}

function renderSeamless(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "Один путь. Четыре шага.");
  const sub = cleanText(ctx.slide.subtitle);
  const label = cleanText(ctx.label, "ОТ ИДЕИ ДО ПУБЛИКАЦИИ").toUpperCase();
  const photo = resolveSlidePhoto(ctx);
  const skyBgs = [
    "linear-gradient(135deg, #F8F1E4 0%, #FBE7CF 100%)",
    "linear-gradient(135deg, #FBE7CF 0%, #F9DEC4 100%)",
    "linear-gradient(135deg, #F9DEC4 0%, #F6D3BE 100%)",
    "linear-gradient(135deg, #F6D3BE 0%, #F3C6B4 100%)",
  ];
  const skyBg = skyBgs[ctx.index % skyBgs.length]!;

  if (ctx.kind === "cover") {
    return rootFrame(
      ctx,
      "#F8F1E4",
      insetBox(0, 0, 0, 0, { backgroundImage: skyBg }),
      seamlessRoadSvg(ctx.index, ctx.total, ctx.width, ctx.height),
      insetBox(
        56,
        64,
        64,
        64,
        { justifyContent: "space-between", color: "#1D1A17" },
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 800, fontSize: 26 },
            h("span", {}, "xReels."),
            h("span", { fontSize: 21, letterSpacing: "0.08em", color: "#6E5A49" }, "ПУТЬ РОЛИКА · ЛИСТАЙ ->"),
          ),
          h("span", { marginTop: 68, fontWeight: 800, fontSize: 22, letterSpacing: "0.1em", color: "#D65A31" }, label),
          h("div", { marginTop: 18, fontWeight: 800, fontSize: titleSize(title, 102, 72), lineHeight: 0.98, letterSpacing: "-0.03em", maxWidth: 820 }, title),
          sub ? h("div", { marginTop: 30, fontSize: 32, lineHeight: 1.4, color: "#4B3F35", maxWidth: 680 }, sub) : null,
        ),
        photo
          ? h(
              "div",
              { alignSelf: "flex-end", width: 390, height: 320, backgroundColor: "#FFFFFF", padding: 14, transform: "rotate(4deg)", marginBottom: 42, display: "flex" },
              imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }),
            )
          : null,
      ),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const kwFs = keyword.length <= 5 ? 168 : keyword.length <= 9 ? 118 : 88;
    return rootFrame(
      ctx,
      "#F6D3BE",
      insetBox(0, 0, 0, 0, { backgroundImage: skyBg }),
      // Тёплое солнце за заголовком
      h("div", { position: "absolute", top: 130, right: 160, width: 340, height: 340, borderRadius: 170, backgroundImage: "radial-gradient(circle, #FFB347 0%, rgba(255,179,71,0.08) 72%)" }),
      seamlessRoadSvg(ctx.index, ctx.total, ctx.width, ctx.height),
      insetBox(
        76,
        64,
        56,
        64,
        { justifyContent: "space-between", color: "#1D1A17" },
        h(
          "div",
          { display: "flex", flexDirection: "column" },
          h("span", { fontWeight: 800, fontSize: 22, letterSpacing: "0.12em", color: "#D65A31" }, "ФИНИШ"),
          h("div", { marginTop: 14, fontWeight: 800, fontSize: titleSize(title, 82, 58), lineHeight: 1.02, letterSpacing: "-0.02em" }, title),
          h(
            "div",
            { marginTop: 48, backgroundColor: "#141210", color: "#FFFFFF", borderRadius: 36, paddingTop: 46, paddingBottom: 46, paddingLeft: 52, paddingRight: 52, display: "flex", flexDirection: "column" },
            h("span", { fontSize: 30, color: "rgba(255,255,255,0.8)" }, "Напиши в комментариях"),
            h("span", { marginTop: 10, fontWeight: 800, fontSize: kwFs, lineHeight: 0.96, color: "#FFB057", letterSpacing: "0.02em" }, keyword),
            h("div", { marginTop: 22, fontSize: 30, lineHeight: 1.38, color: "rgba(255,255,255,0.86)" }, instruction),
          ),
        ),
        h("span", { fontWeight: 700, fontSize: 24, color: "#FFFFFF" }, "xreels.one"),
      ),
    );
  }

  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 1) {
    // Фото слева + текст справа
    return rootFrame(
      ctx,
      "#F9DEC4",
      insetBox(0, 0, 0, 0, { backgroundImage: skyBg }),
      seamlessRoadSvg(ctx.index, ctx.total, ctx.width, ctx.height),
      insetBox(
        110,
        56,
        80,
        56,
        { flexDirection: "row", alignItems: "flex-start", gap: 44, color: "#1D1A17" },
        photo
          ? h(
              "div",
              { width: 460, height: 540, backgroundColor: "#FFFFFF", padding: 16, transform: "rotate(-2deg)", display: "flex" },
              imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }),
            )
          : null,
        h(
          "div",
          { flex: 1, display: "flex", flexDirection: "column", paddingTop: 24 },
          h("span", { fontWeight: 800, fontSize: 22, letterSpacing: "0.1em", color: "#D65A31" }, "ШАГ " + pad2(ctx.index)),
          h("div", { marginTop: 16, fontWeight: 800, fontSize: titleSize(title, 66, 50), lineHeight: 1.04, letterSpacing: "-0.02em" }, title),
          sub ? h("div", { marginTop: 24, fontSize: 30, lineHeight: 1.44, color: "#4B3F35" }, sub) : null,
        ),
      ),
    );
  }

  // Вариант 0: текст сверху + фото на дороге снизу
  return rootFrame(
    ctx,
    "#FBE7CF",
    insetBox(0, 0, 0, 0, { backgroundImage: skyBg }),
    seamlessRoadSvg(ctx.index, ctx.total, ctx.width, ctx.height),
    insetBox(
      100,
      64,
      140,
      64,
      { justifyContent: "space-between", color: "#1D1A17" },
      h(
        "div",
        { display: "flex", flexDirection: "column" },
        h("span", { fontWeight: 800, fontSize: 22, letterSpacing: "0.1em", color: "#D65A31" }, "ШАГ " + pad2(ctx.index)),
        h("div", { marginTop: 14, fontWeight: 800, fontSize: titleSize(title, 76, 56), lineHeight: 1.04, letterSpacing: "-0.02em", maxWidth: 820 }, title),
        sub ? h("div", { marginTop: 22, fontSize: 32, lineHeight: 1.42, color: "#4B3F35", maxWidth: 760 }, sub) : null,
      ),
      photo
        ? h(
            "div",
            { alignSelf: "center", width: 520, height: 390, backgroundColor: "#FFFFFF", padding: 16, transform: "rotate(-3deg)", display: "flex" },
            imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }),
          )
        : null,
    ),
  );
}

/* ============================================================================
 * 6b. SEAMLESS-RIBBON - Сквозная нить (тёплый фон #D3C6C0, бордовый #5A2624, Onest, сквозная верёвка)
 * ========================================================================== */
const RIBBON_SEAM_RATIOS = [0.548, 0.548, 0.534, 0.548, 0.534, 0.548] as const;

function ribbonSeamY(edgeIndex: number, height: number): number {
  const ratio = RIBBON_SEAM_RATIOS[edgeIndex % RIBBON_SEAM_RATIOS.length] ?? 0.548;
  return Math.round(height * ratio);
}

/** Рисует реалистичный витой бордово-красный шнур по заданному SVG-пути (тень + тёмная кромка + тело + диагональные витки). */
function crimsonRopePaths(d: string): VNode[] {
  return [
    { type: "path", props: { d, fill: "none", stroke: "rgba(68,28,27,0.24)", strokeWidth: "28", strokeLinecap: "round", transform: "translate(0 12)" } },
    { type: "path", props: { d, fill: "none", stroke: "#5A0203", strokeWidth: "26", strokeLinecap: "round" } },
    { type: "path", props: { d, fill: "none", stroke: "#A4141B", strokeWidth: "20", strokeLinecap: "round" } },
    { type: "path", props: { d, fill: "none", stroke: "#C9262D", strokeWidth: "12", strokeDasharray: "10 16", strokeLinecap: "round" } },
    { type: "path", props: { d, fill: "none", stroke: "#E2565C", strokeWidth: "4", strokeDasharray: "6 20", strokeLinecap: "round" } },
  ];
}

/** Сквозная бордовая лента с точным горизонтальным стыком на левой и правой границах слайда. */
function seamlessRibbonRopeSvg(
  mode: "cover" | "through" | "knot" | "bow",
  index: number,
  width: number,
  height: number,
): VNode {
  const yIn = ribbonSeamY(index, height);
  const yOut = ribbonSeamY(index + 1, height);
  const children: VNode[] = [];

  if (mode === "cover") {
    const startX = 514;
    const startY = yOut + 10;
    // Двойная перевязка вдоль правого края фото-карточки и аккуратный узел
    const wrapD = `M 62 ${startY + 12} Q 290 ${startY + 34} ${startX} ${startY}`;
    children.push(...crimsonRopePaths(wrapD));
    const d = `M ${startX} ${startY} C ${Math.round(width * 0.64)} ${startY}, ${Math.round(width * 0.78)} ${yOut}, ${width + 24} ${yOut}`;
    children.push(...crimsonRopePaths(d));
    children.push(
      { type: "circle", props: { cx: String(startX), cy: String(startY + 8), r: "24", fill: "rgba(68,28,27,0.26)" } },
      { type: "circle", props: { cx: String(startX), cy: String(startY), r: "22", fill: "#5A0203" } },
      { type: "circle", props: { cx: String(startX), cy: String(startY), r: "17", fill: "#A4141B" } },
      { type: "circle", props: { cx: String(startX - 4), cy: String(startY - 4), r: "6", fill: "#D93840", opacity: "0.7" } },
    );
  } else if (mode === "bow") {
    const cx = Math.round(width * 0.5);
    const cy = Math.round(Math.min(yIn - 36, height * 0.515));
    // Входящая верёвка от левого края (точный стык yIn с горизонтальной касательной) к центру банта
    const dIn = `M -24 ${yIn} C ${Math.round(width * 0.22)} ${yIn}, ${Math.round(width * 0.34)} ${cy}, ${cx} ${cy}`;
    children.push(...crimsonRopePaths(dIn));
    // Две струящиеся ленты-хвоста вниз от узла банта
    const tailL = `M ${cx - 10} ${cy + 6} C ${cx - 46} ${cy + 62}, ${cx - 98} ${cy + 98}, ${cx - 122} ${cy + 144}`;
    const tailR = `M ${cx + 10} ${cy + 6} C ${cx + 52} ${cy + 58}, ${cx + 96} ${cy + 96}, ${cx + 128} ${cy + 142}`;
    children.push(...crimsonRopePaths(tailL));
    children.push(...crimsonRopePaths(tailR));
    // Две симметричные петли банта
    const bowL = `M ${cx} ${cy} C ${cx - 64} ${cy - 108}, ${cx - 196} ${cy - 86}, ${cx - 168} ${cy + 4} C ${cx - 148} ${cy + 66}, ${cx - 48} ${cy + 34}, ${cx} ${cy}`;
    const bowR = `M ${cx} ${cy} C ${cx + 64} ${cy - 108}, ${cx + 196} ${cy - 86}, ${cx + 168} ${cy + 4} C ${cx + 148} ${cy + 66}, ${cx + 48} ${cy + 34}, ${cx} ${cy}`;
    children.push(...crimsonRopePaths(bowL));
    children.push(...crimsonRopePaths(bowR));
    // Центральный узел банта
    children.push(
      { type: "circle", props: { cx: String(cx), cy: String(cy + 8), r: "28", fill: "rgba(68,28,27,0.28)" } },
      { type: "circle", props: { cx: String(cx), cy: String(cy), r: "26", fill: "#5A0203" } },
      { type: "circle", props: { cx: String(cx), cy: String(cy), r: "21", fill: "#A4141B" } },
      { type: "circle", props: { cx: String(cx - 5), cy: String(cy - 5), r: "8", fill: "#D93840", opacity: "0.7" } },
    );
  } else {
    const d = `M -24 ${yIn} C ${Math.round(width * 0.32)} ${yIn}, ${Math.round(width * 0.68)} ${yOut}, ${width + 24} ${yOut}`;
    children.push(...crimsonRopePaths(d));
    if (mode === "knot") {
      const kx = Math.round(width * 0.78);
      const ky = Math.round(yIn * 0.22 + yOut * 0.78);
      const knotD = `M ${kx - 52} ${ky - 4} C ${kx - 28} ${ky - 54}, ${kx + 28} ${ky - 54}, ${kx + 52} ${ky + 4} C ${kx + 28} ${ky + 54}, ${kx - 28} ${ky + 54}, ${kx - 52} ${ky - 4}`;
      children.push(...crimsonRopePaths(knotD));
      children.push(
        { type: "circle", props: { cx: String(kx), cy: String(ky), r: "18", fill: "#5A0203" } },
        { type: "circle", props: { cx: String(kx), cy: String(ky), r: "13", fill: "#A4141B" } },
      );
    }
  }

  return svgEl(`0 0 ${width} ${height}`, width, height, children, { position: "absolute", top: 0, left: 0 });
}

/** Перевязка шнуром поверх центральной фото-карточки (визуальный эффект обвязанного предмета). */
function ribbonCardWrapSvg(cardLeft: number, cardTop: number, cardW: number, cardH: number, width: number, height: number): VNode {
  const yMid = Math.round(cardTop + cardH * 0.73);
  const x1 = cardLeft - 14;
  const x2 = cardLeft + cardW + 14;
  const d1 = `M ${x1} ${yMid - 10} Q ${Math.round((x1 + x2) / 2)} ${yMid + 14} ${x2} ${yMid - 14}`;
  const d2 = `M ${x1} ${yMid + 16} Q ${Math.round((x1 + x2) / 2)} ${yMid + 38} ${x2} ${yMid + 10}`;
  return svgEl(
    `0 0 ${width} ${height}`,
    width,
    height,
    [...crimsonRopePaths(d1), ...crimsonRopePaths(d2)],
    { position: "absolute", top: 0, left: 0 },
  );
}

/** Заголовок/подпись с поддержкой формулы «X, А НЕ Y» в шрифте Onest. */
function contrastHeadlineNode(
  raw: string,
  opts: {
    fontSize: number;
    lineHeight: number;
    align: "left" | "center" | "right";
    weight?: number;
    contrastColor?: string;
    leadColor?: string;
  },
): VNode {
  const text = raw.toUpperCase();
  const parts = splitContrastFormula(text);
  const justifyContent = opts.align === "right" ? "flex-end" : opts.align === "center" ? "center" : "flex-start";
  const baseColor = opts.leadColor ?? "#5A2624";
  const accentColor = opts.contrastColor ?? "#A4141B";

  if (!parts) {
    return h(
      "div",
      {
        fontFamily: "Onest",
        fontWeight: opts.weight ?? 400,
        fontSize: opts.fontSize,
        lineHeight: opts.lineHeight,
        letterSpacing: "-0.015em",
        color: baseColor,
        textAlign: opts.align,
      },
      text,
    );
  }

  const spaceRight = Math.round(opts.fontSize * 0.22);
  const toSpans = (chunk: string, style: StyleMap): VNode[] =>
    chunk
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => h("span", { marginRight: spaceRight, ...style }, w));

  return h(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent,
      alignItems: "baseline",
      fontFamily: "Onest",
      fontSize: opts.fontSize,
      lineHeight: opts.lineHeight,
      letterSpacing: "-0.015em",
    },
    ...toSpans(parts.lead + (parts.connector.startsWith(",") ? "," : ""), { fontWeight: opts.weight ?? 400, color: baseColor }),
    ...toSpans(parts.connector.replace(/^,\s*/, ""), { fontWeight: 400, color: "#7B4A48" }),
    ...toSpans(parts.contrast, { fontWeight: 600, color: accentColor }),
  );
}

function renderSeamlessRibbon(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "СИСТЕМА, А НЕ ХАОС");
  const sub = cleanText(ctx.slide.subtitle);
  const label = cleanText(ctx.label, "СИСТЕМА КОНТЕНТА").toUpperCase();
  const photo = resolveSlidePhoto(ctx);
  const brandMark = cleanText(ctx.slide.username, "xReels.");
  const studioBg = "radial-gradient(circle at 50% 48%, #D9CFCA 0%, #D3C6C0 66%, #CFC1BA 100%)";
  const topBar = h(
    "div",
    {
      position: "absolute",
      top: 62,
      left: 72,
      right: 72,
      display: "flex",
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      fontFamily: "Onest",
    },
    h("span", { fontSize: 25, fontWeight: 400, color: "#441C1B" }, brandMark),
    h(
      "span",
      { fontSize: 20, fontWeight: 400, letterSpacing: "0.12em", color: "#7B4A48" },
      ctx.kind === "cover" ? label : ctx.kind === "cta" ? "ФИНАЛ" : pad2(ctx.index + 1) + " / " + pad2(ctx.total),
    ),
  );

  if (ctx.kind === "cover") {
    const cardW = 456;
    const cardH = Math.min(580, Math.round(ctx.height * 0.43));
    const cardTop = Math.round(ctx.height * 0.44);
    return rootFrame(
      ctx,
      "#D3C6C0",
      insetBox(0, 0, 0, 0, { backgroundImage: studioBg }),
      topBar,
      // Заголовок обложки справа сверху, крупный лёгкий Onest
      h(
        "div",
        {
          position: "absolute",
          top: 158,
          left: 220,
          right: 72,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
        },
        contrastHeadlineNode(title, {
          fontSize: titleSize(title, 86, 56),
          lineHeight: 0.98,
          align: "right",
          weight: 300,
          leadColor: "#5A2624",
          contrastColor: "#A4141B",
        }),
      ),
      // Студийная фото-карточка слева, от которой тянется бордовая нить вправо
      photo
        ? h(
            "div",
            {
              position: "absolute",
              left: 64,
              top: cardTop,
              width: cardW,
              height: cardH,
              borderRadius: 28,
              backgroundColor: "#E8DFDA",
              padding: 12,
              boxShadow: "0 28px 54px rgba(68,28,27,0.18)",
              display: "flex",
            },
            imgEl(photo, { width: "100%", height: "100%", objectFit: "cover", borderRadius: 20 }),
          )
        : null,
      // Сквозная бордовая верёвка поверх правого края карточки -> уходит за правый край
      seamlessRibbonRopeSvg("cover", ctx.index, ctx.width, ctx.height),
      // Подзаголовок справа снизу под линией верёвки
      h(
        "div",
        {
          position: "absolute",
          left: 556,
          right: 72,
          top: Math.round(ctx.height * 0.635),
          bottom: 72,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          alignItems: "flex-end",
          fontFamily: "Onest",
        },
        sub
          ? h("div", { fontSize: 28, fontWeight: 400, lineHeight: 1.38, color: "#552728", textAlign: "right" }, sub)
          : h("div", {}),
        h("span", { fontSize: 20, fontWeight: 600, letterSpacing: "0.14em", color: "#7B4A48" }, "ЛИСТАЙ ->"),
      ),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const kwFs = keyword.length <= 5 ? 136 : keyword.length <= 9 ? 98 : 74;
    return rootFrame(
      ctx,
      "#D3C6C0",
      insetBox(0, 0, 0, 0, { backgroundImage: studioBg }),
      topBar,
      h(
        "div",
        {
          position: "absolute",
          top: 166,
          left: 72,
          right: 72,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        },
        contrastHeadlineNode(title, {
          fontSize: titleSize(title, 66, 44),
          lineHeight: 1.04,
          align: "center",
          weight: 400,
          leadColor: "#5A2624",
          contrastColor: "#A4141B",
        }),
        sub && sub.trim() !== instruction.trim()
          ? h("div", { marginTop: 22, fontFamily: "Onest", fontSize: 27, lineHeight: 1.38, color: "#552728", textAlign: "center", maxWidth: 780 }, sub)
          : null,
      ),
      // Верёвка заходит с левого стыка и завязывается в бант в центре
      seamlessRibbonRopeSvg("bow", ctx.index, ctx.width, ctx.height),
      // Бордовая карточка с кодовым словом OKI
      h(
        "div",
        {
          position: "absolute",
          left: 72,
          right: 72,
          bottom: 72,
          borderRadius: 32,
          backgroundColor: "#5A2624",
          paddingTop: 38,
          paddingBottom: 38,
          paddingLeft: 52,
          paddingRight: 52,
          boxShadow: "0 24px 48px rgba(68,28,27,0.22)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          fontFamily: "Onest",
        },
        h("span", { fontSize: 21, fontWeight: 400, letterSpacing: "0.14em", color: "#E3D4CF" }, "НАПИШИ В КОММЕНТАРИЯХ"),
        h("span", { marginTop: 10, fontSize: kwFs, fontWeight: 700, lineHeight: 0.98, letterSpacing: "0.03em", color: "#FFFFFF" }, keyword),
        h("div", { marginTop: 16, fontSize: 26, fontWeight: 400, lineHeight: 1.36, color: "#EAE0DC", textAlign: "center", maxWidth: 760 }, instruction),
      ),
    );
  }

  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 1) {
    // Вариант 1: заголовок и тезисы сверху, сквозная верёвка с узлом посередине, широкое фото снизу
    const bullets = extractSlideBullets(ctx.slide, 3);
    const hasBullets = bullets.length >= 2;
    const lowerTop = Math.round(ctx.height * 0.61);
    const lowerH = Math.max(300, ctx.height - lowerTop - 72);
    return rootFrame(
      ctx,
      "#D3C6C0",
      insetBox(0, 0, 0, 0, { backgroundImage: studioBg }),
      topBar,
      h(
        "div",
        {
          position: "absolute",
          top: 152,
          left: 72,
          right: 72,
          display: "flex",
          flexDirection: "column",
          fontFamily: "Onest",
        },
        contrastHeadlineNode(title, {
          fontSize: titleSize(title, 56, 40),
          lineHeight: 1.08,
          align: "left",
          weight: 400,
          leadColor: "#5A2624",
          contrastColor: "#A4141B",
        }),
        hasBullets
          ? h(
              "div",
              { marginTop: 28, display: "flex", flexDirection: "column", gap: 16 },
              ...bullets.map((b) =>
                h(
                  "div",
                  { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 16 },
                  h("div", { width: 12, height: 12, borderRadius: 6, backgroundColor: "#A4141B", marginTop: 14, flexShrink: 0 }),
                  h("div", { fontSize: 28, fontWeight: 400, lineHeight: 1.35, color: "#552728", flex: 1 }, b),
                ),
              ),
            )
          : sub
            ? h("div", { marginTop: 26, fontSize: 30, fontWeight: 400, lineHeight: 1.4, color: "#552728", maxWidth: 880 }, sub)
            : null,
      ),
      seamlessRibbonRopeSvg("knot", ctx.index, ctx.width, ctx.height),
      photo
        ? h(
            "div",
            {
              position: "absolute",
              left: 72,
              right: 72,
              top: lowerTop,
              height: lowerH,
              borderRadius: 28,
              backgroundColor: "#E8DFDA",
              padding: 12,
              boxShadow: "0 24px 44px rgba(68,28,27,0.16)",
              display: "flex",
            },
            imgEl(photo, { width: "100%", height: "100%", objectFit: "cover", borderRadius: 20 }),
          )
        : null,
    );
  }

  // Вариант 0: центральный студийный кадр, обвязанный сквозной бордовой верёвкой + подпись «X, А НЕ Y» снизу
  const cardW = 620;
  const cardH = Math.min(680, Math.round(ctx.height * 0.5));
  const cardLeft = Math.round((ctx.width - cardW) / 2);
  const cardTop = Math.round(ctx.height * 0.165);
  return rootFrame(
    ctx,
    "#D3C6C0",
    insetBox(0, 0, 0, 0, { backgroundImage: studioBg }),
    topBar,
    seamlessRibbonRopeSvg("through", ctx.index, ctx.width, ctx.height),
    photo
      ? h(
          "div",
          {
            position: "absolute",
            left: cardLeft,
            top: cardTop,
            width: cardW,
            height: cardH,
            borderRadius: 32,
            backgroundColor: "#E8DFDA",
            padding: 12,
            boxShadow: "0 30px 58px rgba(68,28,27,0.18)",
            display: "flex",
          },
          imgEl(photo, { width: "100%", height: "100%", objectFit: "cover", borderRadius: 22 }),
        )
      : null,
    photo ? ribbonCardWrapSvg(cardLeft, cardTop, cardW, cardH, ctx.width, ctx.height) : null,
    h(
      "div",
      {
        position: "absolute",
        top: cardTop + cardH + 54,
        left: 72,
        right: 72,
        bottom: 64,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start",
        fontFamily: "Onest",
      },
      contrastHeadlineNode(title, {
        fontSize: titleSize(title, 44, 32),
        lineHeight: 1.18,
        align: "center",
        weight: 600,
        leadColor: "#5A2624",
        contrastColor: "#A4141B",
      }),
      sub
        ? h("div", { marginTop: 18, fontSize: 25, fontWeight: 400, lineHeight: 1.38, color: "#6E4443", textAlign: "center", maxWidth: 820 }, sub)
        : null,
    ),
  );
}

/* ============================================================================
 * 7. SCRAPBOOK - Скрапбук (полароиды, скотч, рукописные заголовки)
 * ========================================================================== */
function renderScrapbook(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "Мой маленький дневник рилсов");
  const sub = cleanText(ctx.slide.subtitle);
  const p1 = resolveSlidePhoto(ctx, 0);
  const p2 = resolveSlidePhoto(ctx, 1);
  const p3 = resolveSlidePhoto(ctx, 2);

  if (ctx.kind === "cover") {
    return rootFrame(
      ctx,
      "#EFE3CF",
      // 3 полароида под углом
      p1
        ? h(
            "div",
            { position: "absolute", top: 100, left: 68, width: 410, height: 480, backgroundColor: "#FFFFFF", padding: 18, paddingBottom: 74, transform: "rotate(-6deg)", display: "flex", flexDirection: "column" },
            h("div", { position: "absolute", top: -22, left: 120, width: 150, height: 40, backgroundColor: "rgba(232,208,158,0.85)", transform: "rotate(-8deg)" }),
            imgEl(p1, { width: "100%", height: "100%", objectFit: "cover" }),
          )
        : null,
      p2
        ? h(
            "div",
            { position: "absolute", top: 84, right: 64, width: 410, height: 480, backgroundColor: "#FFFFFF", padding: 18, paddingBottom: 74, transform: "rotate(7deg)", display: "flex", flexDirection: "column" },
            h("div", { position: "absolute", top: -22, left: 110, width: 150, height: 40, backgroundColor: "rgba(238,186,186,0.85)", transform: "rotate(10deg)" }),
            imgEl(p2, { width: "100%", height: "100%", objectFit: "cover" }),
          )
        : null,
      p3
        ? h(
            "div",
            { position: "absolute", top: 270, left: 325, width: 430, height: 490, backgroundColor: "#FFFFFF", padding: 18, paddingBottom: 80, display: "flex", flexDirection: "column", alignItems: "center" },
            imgEl(p3, { width: "100%", height: "100%", objectFit: "cover" }),
            h("span", { marginTop: 18, fontFamily: "Bad Script", fontSize: 32, color: "#3A2C22" }, "живые кадры"),
          )
        : null,
      // Нижняя записка на скотче
      h(
        "div",
        { position: "absolute", left: 68, right: 68, bottom: 88, backgroundColor: "#FAF4E8", paddingTop: 48, paddingBottom: 44, paddingLeft: 52, paddingRight: 52, transform: "rotate(-1deg)", display: "flex", flexDirection: "column", alignItems: "center" },
        h("div", { position: "absolute", top: -22, width: 180, height: 44, backgroundColor: "rgba(176,204,226,0.85)" }),
        accentHeadlineNode(
          title,
          { fontFamily: "Bad Script", fontSize: titleSize(title, 74, 56), lineHeight: 1.08, color: "#2D211A", justifyContent: "center" },
          { color: "#D44D38" },
        ),
        sub ? h("div", { marginTop: 18, fontFamily: "Bad Script", fontSize: 32, color: "#5E4D40", textAlign: "center" }, sub) : null,
      ),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const kwFs = keyword.length <= 5 ? 148 : keyword.length <= 9 ? 104 : 78;
    return rootFrame(
      ctx,
      "#EFE3CF",
      insetBox(
        170,
        88,
        150,
        88,
        { backgroundColor: "#FAF6ED", padding: 64, transform: "rotate(-1.5deg)", justifyContent: "space-between", alignItems: "center", color: "#2D211A" },
        h("div", { position: "absolute", top: -24, width: 190, height: 46, backgroundColor: "rgba(232,208,158,0.88)" }),
        // Марка xReels. справа сверху
        h(
          "div",
          { position: "absolute", top: -68, right: -24, width: 170, height: 170, backgroundColor: "#F6EAD4", border: "3px dashed #8B7355", transform: "rotate(7deg)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" },
          h("span", { fontFamily: "Bad Script", fontSize: 36, color: "#3A2C22" }, "xReels."),
          h("span", { fontFamily: "Bad Script", fontSize: 22, color: "#6E5845" }, "xreels.one"),
        ),
        h("div", { fontFamily: "Bad Script", fontSize: titleSize(title, 74, 52), lineHeight: 1.12, textAlign: "center", marginTop: 54, maxWidth: 680 }, title),
        h(
          "div",
          { backgroundColor: "#D44D38", paddingTop: 22, paddingBottom: 22, paddingLeft: 64, paddingRight: 64, transform: "rotate(-2deg)", display: "flex", alignItems: "center", justifyContent: "center" },
          h("span", { fontFamily: "Bad Script", fontSize: kwFs, lineHeight: 1, color: "#FFFFFF" }, keyword),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "center" },
          h("div", { fontSize: 30, lineHeight: 1.4, textAlign: "center", color: "#3A2C22", maxWidth: 680 }, instruction),
          h("span", { marginTop: 24, fontFamily: "Bad Script", fontSize: 38, color: "#D44D38" }, "обнимаю, xReels."),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 1) {
    // Коллаж 2x2: 2 полароида + 2 заметки
    const bullets = extractSlideBullets(ctx.slide, 2);
    const note1 = bullets[0] || sub || "Записывай идеи сразу, пока мысль живая - через час она уже не такая яркая.";
    const note2 = bullets[1] || "Лицо в кадре вызывает доверие быстрее любого текста.";
    return rootFrame(
      ctx,
      "#EFE3CF",
      insetBox(
        76,
        56,
        76,
        56,
        { justifyContent: "space-between", gap: 36 },
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 36, flex: 1 },
          p1
            ? h(
                "div",
                { flex: 1, backgroundColor: "#FFFFFF", padding: 16, paddingBottom: 66, transform: "rotate(-3deg)", display: "flex", flexDirection: "column", alignItems: "center" },
                h("div", { position: "absolute", top: -20, width: 150, height: 38, backgroundColor: "rgba(238,186,186,0.88)", transform: "rotate(-8deg)" }),
                imgEl(p1, { width: "100%", height: "100%", objectFit: "cover" }),
                h("span", { marginTop: 14, fontFamily: "Bad Script", fontSize: 28, color: "#3A2C22" }, "план на неделю"),
              )
            : null,
          h(
            "div",
            { flex: 1, backgroundColor: "#FAF6ED", padding: 36, transform: "rotate(2deg)", display: "flex", flexDirection: "column" },
            h("span", { fontFamily: "Bad Script", fontSize: 40, color: "#D44D38" }, pad2(ctx.index)),
            h("div", { fontFamily: "Bad Script", fontSize: 46, lineHeight: 1.08, color: "#2D211A", marginTop: 8 }, title),
            h("div", { marginTop: 16, fontSize: 25, lineHeight: 1.44, color: "#4A3C32" }, note1),
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 36, flex: 1 },
          h(
            "div",
            { flex: 1, backgroundColor: "#FFF5BE", padding: 36, transform: "rotate(-2deg)", display: "flex", flexDirection: "column" },
            h("span", { fontFamily: "Bad Script", fontSize: 40, color: "#D44D38" }, pad2(ctx.index + 1)),
            h("div", { fontFamily: "Bad Script", fontSize: 44, lineHeight: 1.08, color: "#2D211A", marginTop: 8 }, "Показывай себя"),
            h("div", { marginTop: 16, fontSize: 26, lineHeight: 1.44, color: "#4A3C32" }, note2),
          ),
          p2
            ? h(
                "div",
                { flex: 1, backgroundColor: "#FFFFFF", padding: 16, paddingBottom: 66, transform: "rotate(3deg)", display: "flex", flexDirection: "column", alignItems: "center" },
                h("div", { position: "absolute", top: -20, width: 150, height: 38, backgroundColor: "rgba(176,204,226,0.88)", transform: "rotate(8deg)" }),
                imgEl(p2, { width: "100%", height: "100%", objectFit: "cover" }),
                h("span", { marginTop: 14, fontFamily: "Bad Script", fontSize: 28, color: "#3A2C22" }, "и просто жить"),
              )
            : null,
        ),
      ),
    );
  }

  // Вариант 0: полароид сверху + линованная страница блокнота снизу
  return rootFrame(
    ctx,
    "#EFE3CF",
    h(
      "div",
      { position: "absolute", top: 72, left: 68, width: 136, height: 136, borderRadius: 68, backgroundColor: "#D44D38", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Bad Script", fontSize: 58, transform: "rotate(-8deg)" },
      pad2(ctx.index),
    ),
    p1
      ? h(
          "div",
          { position: "absolute", top: 76, left: 260, width: 580, height: 470, backgroundColor: "#FFFFFF", padding: 18, paddingBottom: 44, transform: "rotate(-3deg)", display: "flex" },
          h("div", { position: "absolute", top: -22, left: 200, width: 170, height: 42, backgroundColor: "rgba(232,208,158,0.88)" }),
          imgEl(p1, { width: "100%", height: "100%", objectFit: "cover" }),
        )
      : null,
    h(
      "div",
      { position: "absolute", left: 68, right: 68, bottom: 72, height: 670, backgroundColor: "#FDFBF6", padding: 54, transform: "rotate(1deg)", display: "flex", flexDirection: "column", justifyContent: "space-between", border: "1px solid rgba(58,44,34,0.12)" },
      h("div", { fontFamily: "Bad Script", fontSize: titleSize(title, 66, 48), lineHeight: 1.12, color: "#2D211A", paddingBottom: 20, borderBottom: "2px solid #E5DFD3" }, title),
      h("div", { flex: 1, marginTop: 28, fontSize: 32, lineHeight: 1.56, color: "#3A2C22" }, sub || "Раньше хотелось идеального света и сценария. Теперь снимаю живые моменты: утренний кофе, дорогу, рабочий стол - именно их досматривают до конца."),
      h("div", { fontFamily: "Bad Script", fontSize: 28, color: "#8B7355", alignSelf: "flex-end" }, handleText(ctx)),
    ),
  );
}

/* ============================================================================
 * 8. BENTO - Карточки-схемы (модульная бенто-сетка)
 * ========================================================================== */
function bentoHeader(badge: string): VNode {
  return h(
    "div",
    { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" },
    h("span", { fontWeight: 800, fontSize: 30, color: "#14201B" }, "xReels."),
    h("span", { backgroundColor: "#14201B", color: "#FFFFFF", borderRadius: 999, paddingLeft: 26, paddingRight: 26, paddingTop: 10, paddingBottom: 10, fontWeight: 700, fontSize: 23 }, badge),
  );
}

function renderBento(ctx: PresetRenderContext): VNode {
  const title = cleanText(ctx.slide.title, "Собери карусель как схему, а не набор слайдов");
  const sub = cleanText(ctx.slide.subtitle);
  const bullets = extractSlideBullets(ctx.slide, 4);

  if (ctx.kind === "cover") {
    const cards = [
      { num: "01", text: bullets[0] || "Обложка с хуком", bg: "#D8F26A", fg: "#14201B", iconBg: "#14201B", iconFg: "#D8F26A", sym: "⚡" },
      { num: "02", text: bullets[1] || "Одна мысль на слайд", bg: "#14201B", fg: "#FFFFFF", iconBg: "#26362F", iconFg: "#D8F26A", sym: "◎" },
      { num: "03", text: bullets[2] || "Ритм и акценты", bg: "#FFFFFF", fg: "#14201B", iconBg: "#EAF0EA", iconFg: "#1F6B4A", sym: "▮" },
      { num: "04", text: bullets[3] || "Финал с кодовым словом", bg: "#1F6B4A", fg: "#FFFFFF", iconBg: "#165037", iconFg: "#D8F26A", sym: "✦" },
    ];
    return rootFrame(
      ctx,
      "#F3F1EA",
      insetBox(
        52,
        56,
        56,
        56,
        { justifyContent: "space-between", color: "#14201B" },
        bentoHeader(cleanText(ctx.label, "Схема карусели")),
        accentHeadlineNode(
          title,
          { fontFamily: "Inter", fontWeight: 800, fontSize: titleSize(title, 82, 58), lineHeight: 1.04, letterSpacing: "-0.03em", color: "#14201B", marginTop: 24 },
          { color: "#1F6B4A" },
        ),
        // 2x2 бенто-сетка
        h(
          "div",
          { display: "flex", flexDirection: "column", gap: 24 },
          h(
            "div",
            { display: "flex", flexDirection: "row", gap: 24 },
            ...cards.slice(0, 2).map((c) =>
              h(
                "div",
                { flex: 1, height: 270, borderRadius: 40, backgroundColor: c.bg, color: c.fg, padding: 34, display: "flex", flexDirection: "column", justifyContent: "space-between" },
                h(
                  "div",
                  { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 18 },
                  h("span", { fontWeight: 800, fontSize: 42, lineHeight: 1 }, c.num),
                  h("span", { fontWeight: 700, fontSize: 28, lineHeight: 1.24, flex: 1 }, c.text),
                ),
                h(
                  "div",
                  { alignSelf: "flex-end", width: 76, height: 76, borderRadius: 24, backgroundColor: c.iconBg, color: c.iconFg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 34, fontWeight: 800 },
                  c.sym,
                ),
              ),
            ),
          ),
          h(
            "div",
            { display: "flex", flexDirection: "row", gap: 24 },
            ...cards.slice(2, 4).map((c) =>
              h(
                "div",
                { flex: 1, height: 270, borderRadius: 40, backgroundColor: c.bg, color: c.fg, padding: 34, display: "flex", flexDirection: "column", justifyContent: "space-between" },
                h(
                  "div",
                  { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 18 },
                  h("span", { fontWeight: 800, fontSize: 42, lineHeight: 1 }, c.num),
                  h("span", { fontWeight: 700, fontSize: 28, lineHeight: 1.24, flex: 1 }, c.text),
                ),
                h(
                  "div",
                  { alignSelf: "flex-end", width: 76, height: 76, borderRadius: 24, backgroundColor: c.iconBg, color: c.iconFg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 34, fontWeight: 800 },
                  c.sym,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  if (ctx.kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(ctx.slide);
    const kwFs = keyword.length <= 5 ? 196 : keyword.length <= 9 ? 136 : 96;
    return rootFrame(
      ctx,
      "#F3F1EA",
      insetBox(
        52,
        56,
        52,
        56,
        { justifyContent: "space-between", color: "#14201B" },
        bentoHeader("Финал"),
        h(
          "div",
          { display: "flex", flexDirection: "column", gap: 28, flex: 1, marginTop: 28, marginBottom: 24 },
          h(
            "div",
            { backgroundColor: "#D8F26A", borderRadius: 44, padding: 44, display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
            h("div", { fontWeight: 800, fontSize: titleSize(title, 68, 50), lineHeight: 1.05, maxWidth: 660 }, title),
            h("div", { width: 112, height: 112, borderRadius: 56, backgroundColor: "#14201B", color: "#D8F26A", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 800 }, "★"),
          ),
          h(
            "div",
            { flex: 1, backgroundColor: "#14201B", borderRadius: 48, padding: 54, color: "#FFFFFF", display: "flex", flexDirection: "column", justifyContent: "space-between" },
            h("span", { fontWeight: 700, fontSize: 32, color: "#D8F26A" }, "Напиши в комментариях"),
            h("div", { fontWeight: 800, fontSize: kwFs, lineHeight: 0.94, letterSpacing: "-0.02em", color: "#FFFFFF" }, keyword),
            h("div", { fontSize: 32, lineHeight: 1.4, color: "rgba(255,255,255,0.85)", maxWidth: 740 }, instruction),
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontWeight: 700, fontSize: 24, color: "#4D5A54" },
          h("span", {}, "xreels.one"),
          h("span", {}, "Комментарии ниже ↓"),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(ctx.slide, ctx.index);
  if (variant === 0) {
    // Сравнение «До / После» с VS-кругом по центру
    const cmp = extractCompareBlock(ctx.slide, "До", "После");
    return rootFrame(
      ctx,
      "#F3F1EA",
      insetBox(
        52,
        56,
        56,
        56,
        { justifyContent: "space-between", color: "#14201B" },
        bentoHeader("Сравнение"),
        h("div", { fontWeight: 800, fontSize: titleSize(title, 74, 54), lineHeight: 1.05, letterSpacing: "-0.03em", marginTop: 22 }, title),
        h(
          "div",
          { position: "relative", display: "flex", flexDirection: "row", gap: 28, flex: 1, marginTop: 34 },
          h(
            "div",
            { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 44, padding: 38, display: "flex", flexDirection: "column" },
            h("span", { alignSelf: "flex-start", backgroundColor: "#ECEAE4", color: "#57534E", borderRadius: 999, paddingLeft: 22, paddingRight: 22, paddingTop: 8, paddingBottom: 8, fontWeight: 800, fontSize: 24, marginBottom: 32 }, cmp.leftLabel),
            ...cmp.leftItems.map((it) =>
              h(
                "div",
                { display: "flex", flexDirection: "row", alignItems: "flex-start", marginBottom: 24 },
                h("div", { width: 36, height: 36, borderRadius: 18, backgroundColor: "#FDE8E8", color: "#D9383A", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 20, marginRight: 16, marginTop: 4 }, "×"),
                h("span", { flex: 1, fontSize: 29, lineHeight: 1.38, color: "#14201B" }, it),
              ),
            ),
          ),
          h(
            "div",
            { flex: 1, backgroundColor: "#1F6B4A", borderRadius: 44, padding: 38, color: "#FFFFFF", display: "flex", flexDirection: "column" },
            h("span", { alignSelf: "flex-start", backgroundColor: "#D8F26A", color: "#14201B", borderRadius: 999, paddingLeft: 22, paddingRight: 22, paddingTop: 8, paddingBottom: 8, fontWeight: 800, fontSize: 24, marginBottom: 32 }, cmp.rightLabel),
            ...cmp.rightItems.map((it) =>
              h(
                "div",
                { display: "flex", flexDirection: "row", alignItems: "flex-start", marginBottom: 24 },
                h("div", { width: 36, height: 36, borderRadius: 18, backgroundColor: "#D8F26A", color: "#14201B", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 20, marginRight: 16, marginTop: 4 }, "✓"),
                h("span", { flex: 1, fontSize: 29, lineHeight: 1.38, color: "#FFFFFF" }, it),
              ),
            ),
          ),
          h(
            "div",
            { position: "absolute", left: "50%", top: "48%", marginLeft: -42, marginTop: -42, width: 84, height: 84, borderRadius: 42, backgroundColor: "#D8F26A", color: "#14201B", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 28, border: "6px solid #F3F1EA" },
            "VS",
          ),
        ),
      ),
    );
  }

  // Вариант 1: Чек-лист + лаймовый блок «Порядок сборки»
  const checks = bullets.length >= 2
    ? bullets.slice(0, 4)
    : [
        "Заголовок обложки читается за 1 секунду",
        "На каждом слайде одна понятная мысль",
        "Соседние слайды отличаются по композиции",
        "Финал чётко говорит, что сделать дальше",
      ];
  return rootFrame(
    ctx,
    "#F3F1EA",
    insetBox(
      52,
      56,
      56,
      56,
      { justifyContent: "space-between", color: "#14201B" },
      bentoHeader("Чек-лист"),
      h("div", { fontWeight: 800, fontSize: titleSize(title, 70, 52), lineHeight: 1.05, letterSpacing: "-0.03em", marginTop: 18 }, title),
      h(
        "div",
        { backgroundColor: "#FFFFFF", borderRadius: 40, padding: 38, display: "flex", flexDirection: "column", gap: 22 },
        ...checks.map((it) =>
          h(
            "div",
            { display: "flex", flexDirection: "row", alignItems: "center" },
            h("div", { width: 42, height: 42, borderRadius: 12, backgroundColor: "#1F6B4A", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 24, marginRight: 20 }, "✓"),
            h("span", { flex: 1, fontSize: 30, lineHeight: 1.32, fontWeight: 600 }, it),
          ),
        ),
      ),
      h(
        "div",
        { backgroundColor: "#D8F26A", borderRadius: 40, padding: 34, display: "flex", flexDirection: "column", gap: 20 },
        h("span", { fontWeight: 800, fontSize: 22, letterSpacing: "0.08em", color: "#14201B" }, "ПОРЯДОК СБОРКИ"),
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 18 },
          h("div", { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 22, padding: 20, fontWeight: 700, fontSize: 26 }, "1. Хук"),
          h("div", { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 22, padding: 20, fontWeight: 700, fontSize: 26 }, "2. Польза"),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 18 },
          h("div", { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 22, padding: 20, fontWeight: 700, fontSize: 26 }, "3. Пример"),
          h("div", { flex: 1, backgroundColor: "#14201B", color: "#FFFFFF", borderRadius: 22, padding: 20, fontWeight: 700, fontSize: 26 }, "4. Призыв"),
        ),
      ),
    ),
  );
}

/** Главная точка входа: собирает Satori-дерево для любого из 8 шаблонов xReels. */
export function buildPresetSlideTree(ctx: PresetRenderContext): VNode {
  switch (ctx.preset) {
    case "editorial":
      return renderEditorial(ctx);
    case "dark-cinema":
      return renderDarkCinema(ctx);
    case "iphone-notes":
      return renderIphoneNotes(ctx);
    case "newspaper":
      return renderNewspaper(ctx);
    case "swiss-poster":
      return renderSwissPoster(ctx);
    case "seamless":
      return renderSeamless(ctx);
    case "seamless-ribbon":
      return renderSeamlessRibbon(ctx);
    case "scrapbook":
      return renderScrapbook(ctx);
    case "bento":
      return renderBento(ctx);
    case "retro-os":
      return renderRetroOs(ctx);
    case "cutout-collage":
      return renderCutoutCollage(ctx);
    case "cyber-hud":
      return renderCyberHud(ctx);
    case "comic":
      return renderComic(ctx);
    case "investigation-board":
      return renderInvestigationBoard(ctx);
    case "boarding-pass":
      return renderBoardingPass(ctx);
    case "messenger":
      return renderMessenger(ctx);
    case "rpg-hero":
      return renderRpgHero(ctx);
  }
}
