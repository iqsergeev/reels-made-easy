/**
 * Серверные Satori-рендереры для шаблонов 09-12:
 * 09. retro-os       - Ретро-окно (Windows 95 / Y2K, bevel-окна, проводник, диалог, OKI.txt)
 * 10. cutout-collage - Вырезной коллаж (поп-арт, фото с белой обводкой, рваная бумага, стикеры, До/После)
 * 11. cyber-hud      - Кибер-HUD (тёмный сканер, прицел, телеметрия с полосами, маршрут, ДОСТУП ОТКРЫТ)
 * 12. comic          - Комикс (панели с жирной чёрной обводкой, лучи, облачка речи, БАМ!, звезда OKI)
 */
import fs from "node:fs";
import path from "node:path";
import { getCarouselPreset } from "./carousel-presets";
import { sanitizeDashes } from "./hook-text";
import {
  extractCompareBlock,
  extractCtaKeyword,
  extractSlideBullets,
  pad2,
  resolveContentVariant,
  splitAccentHeadline,
} from "./carousel-template-helpers";
import type { PresetRenderContext, VNode } from "./carousel-satori-presets.server";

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

function svgEl(viewBox: string, width: number, height: number, children: VNode[], style?: StyleMap): VNode {
  return { type: "svg", props: { viewBox, width, height, style: style ?? {}, children } };
}

const photoCache = new Map<string, string | null>();
function resolvePhoto(ctx: PresetRenderContext, offset = 0): string | null {
  if (offset === 0 && ctx.resolvedBg) return ctx.resolvedBg;
  const meta = getCarouselPreset(ctx.preset);
  const pool = meta.photoPool.length > 0 ? meta.photoPool : [meta.defaultPhotoFile];
  const file = pool[(ctx.index + offset) % pool.length] ?? meta.defaultPhotoFile;
  if (photoCache.has(file)) return photoCache.get(file) ?? null;
  const candidates = [
    path.resolve(process.cwd(), "public/templates/image", file),
    path.resolve(process.cwd(), ".output/public/templates/image", file),
  ];
  for (const full of candidates) {
    if (fs.existsSync(full)) {
      const uri = "data:image/jpeg;base64," + fs.readFileSync(full).toString("base64");
      photoCache.set(file, uri);
      return uri;
    }
  }
  photoCache.set(file, null);
  return null;
}

function cleanText(raw: string | undefined, fallback = ""): string {
  const t = sanitizeDashes(raw ?? "").trim();
  return t || fallback;
}

function titleSize(text: string, base: number, min: number): number {
  const len = text.length;
  if (len <= 24) return base;
  if (len <= 42) return Math.max(min, Math.round(base * 0.84));
  if (len <= 64) return Math.max(min, Math.round(base * 0.72));
  return min;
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

function accentWords(raw: string, baseStyle: StyleMap, accentStyle: StyleMap, uppercase = false): VNode {
  const { before, accent, after } = splitAccentHeadline(raw);
  const fmt = (s: string) => (uppercase ? s.toUpperCase() : s);
  const fs = Number(baseStyle["fontSize"] ?? 56);
  const toNodes = (str: string, isAccent: boolean) =>
    str
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => h("span", { marginRight: Math.round(fs * 0.24), ...(isAccent ? accentStyle : {}) }, fmt(w)));
  return h(
    "div",
    { display: "flex", flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", ...baseStyle },
    ...toNodes(before, false),
    ...toNodes(accent, true),
    ...toNodes(after, false),
  );
}

// ============================================================================
// 09. RETRO-OS - Ретро-окно (Windows 95 / Y2K)
// ============================================================================
function win95Box(style: StyleMap, ...children: (VNode | string | null | undefined | false)[]): VNode {
  return h(
    "div",
    {
      display: "flex",
      flexDirection: "column",
      backgroundColor: "#C0C0C0",
      borderTop: "4px solid #FFFFFF",
      borderLeft: "4px solid #FFFFFF",
      borderRight: "4px solid #404040",
      borderBottom: "4px solid #404040",
      ...style,
    },
    ...children,
  );
}

function win95TitleBar(title: string, active = true): VNode {
  return h(
    "div",
    {
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: active ? "#000080" : "#808080",
      padding: "10px 14px",
      color: "#FFFFFF",
      fontFamily: "IBM Plex Mono",
      fontWeight: 700,
      fontSize: 22,
    },
    h("span", {}, title),
    h(
      "div",
      { display: "flex", flexDirection: "row", gap: 6 },
      ...["_", "[]", "X"].map((btn) =>
        h(
          "div",
          {
            width: 30,
            height: 28,
            backgroundColor: "#C0C0C0",
            color: "#111111",
            borderTop: "2px solid #FFFFFF",
            borderLeft: "2px solid #FFFFFF",
            borderRight: "2px solid #404040",
            borderBottom: "2px solid #404040",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 16,
            fontWeight: 700,
          },
          btn,
        ),
      ),
    ),
  );
}

function win95Taskbar(activeLabel: string, slideNum: string): VNode {
  return h(
    "div",
    {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: 62,
      backgroundColor: "#C0C0C0",
      borderTop: "3px solid #FFFFFF",
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "0 14px",
      fontFamily: "IBM Plex Mono",
      fontSize: 20,
      color: "#111111",
    },
    h(
      "div",
      { display: "flex", flexDirection: "row", alignItems: "center", gap: 12 },
      h(
        "div",
        {
          backgroundColor: "#C0C0C0",
          borderTop: "3px solid #FFFFFF",
          borderLeft: "3px solid #FFFFFF",
          borderRight: "3px solid #404040",
          borderBottom: "3px solid #404040",
          padding: "6px 18px",
          fontWeight: 700,
        },
        "Пуск",
      ),
      h(
        "div",
        {
          backgroundColor: "#DFDFDF",
          borderTop: "2px solid #404040",
          borderLeft: "2px solid #404040",
          borderRight: "2px solid #FFFFFF",
          borderBottom: "2px solid #FFFFFF",
          padding: "6px 18px",
          fontWeight: 700,
        },
        activeLabel,
      ),
    ),
    h(
      "div",
      {
        borderTop: "2px solid #808080",
        borderLeft: "2px solid #808080",
        borderRight: "2px solid #FFFFFF",
        borderBottom: "2px solid #FFFFFF",
        padding: "6px 16px",
        fontSize: 18,
      },
      "01:" + slideNum,
    ),
  );
}

export function renderRetroOs(ctx: PresetRenderContext): VNode {
  const { slide, index, total, kind } = ctx;
  const page = pad2(index + 1);
  const title = cleanText(slide.title, "Твоя карусель скучная?");
  const sub = cleanText(slide.subtitle);
  const label = cleanText(ctx.label, "xreels.exe");

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(slide);
    return rootFrame(
      ctx,
      "#008080",
      h(
        "div",
        { display: "flex", flex: 1, padding: "76px 56px 110px", alignItems: "center", justifyContent: "center" },
        win95Box(
          { width: "100%", padding: 8 },
          win95TitleBar("Готово - " + keyword + ".txt"),
          h(
            "div",
            {
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              padding: "46px 42px",
              gap: 26,
            },
            h(
              "div",
              {
                width: 92,
                height: 92,
                borderRadius: 46,
                backgroundColor: "#1FA64A",
                border: "4px solid #111111",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#FFFFFF",
                fontWeight: 800,
                fontSize: 52,
              },
              "OK",
            ),
            h(
              "div",
              {
                fontFamily: "Press Start 2P",
                fontSize: titleSize(title, 34, 24),
                lineHeight: 1.35,
                color: "#111111",
                textAlign: "center",
              },
              title,
            ),
            h(
              "div",
              {
                fontFamily: "IBM Plex Mono",
                fontSize: 25,
                lineHeight: 1.4,
                color: "#222222",
                textAlign: "center",
                maxWidth: 760,
              },
              instruction,
            ),
            h(
              "div",
              {
                width: "100%",
                backgroundColor: "#FFFFFF",
                borderTop: "4px solid #404040",
                borderLeft: "4px solid #404040",
                borderRight: "4px solid #FFFFFF",
                borderBottom: "4px solid #FFFFFF",
                padding: "36px 28px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 14,
              },
              h(
                "div",
                {
                  fontFamily: "Press Start 2P",
                  fontSize: keyword.length > 6 ? 56 : 86,
                  color: "#000080",
                  letterSpacing: "0.06em",
                },
                keyword,
              ),
              h(
                "div",
                { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 26, color: "#111111" },
                keyword + ".txt",
              ),
            ),
            h(
              "div",
              {
                backgroundColor: "#C0C0C0",
                borderTop: "4px solid #FFFFFF",
                borderLeft: "4px solid #FFFFFF",
                borderRight: "4px solid #404040",
                borderBottom: "4px solid #404040",
                padding: "16px 42px",
                fontFamily: "IBM Plex Mono",
                fontWeight: 700,
                fontSize: 26,
                color: "#111111",
              },
              "Напиши в комментариях",
            ),
            h("div", { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 22, color: "#000080" }, handleText(ctx)),
          ),
        ),
      ),
      win95Taskbar("Готово - " + keyword + ".txt", page),
    );
  }

  if (kind === "cover") {
    const photo = resolvePhoto(ctx, 0);
    return rootFrame(
      ctx,
      "#008080",
      h(
        "div",
        {
          display: "flex",
          flexDirection: "row",
          flex: 1,
          padding: "54px 44px 104px 30px",
          gap: 24,
        },
        // Левая колонка иконок рабочего стола
        h(
          "div",
          { display: "flex", flexDirection: "column", gap: 28, width: 112, alignItems: "center", paddingTop: 18 },
          ...["Мой ПК", "Идеи", "xreels.exe", "хуки.txt"].map((ico, i) =>
            h(
              "div",
              { display: "flex", flexDirection: "column", alignItems: "center", gap: 8 },
              h(
                "div",
                {
                  width: 56,
                  height: 56,
                  backgroundColor: i === 2 ? "#000080" : "#F3E37C",
                  border: "3px solid #111111",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: i === 2 ? "#FFFFFF" : "#111111",
                  fontFamily: "IBM Plex Mono",
                  fontWeight: 700,
                  fontSize: 18,
                },
                i === 2 ? "XR" : "0" + (i + 1),
              ),
              h(
                "span",
                {
                  fontFamily: "IBM Plex Mono",
                  fontSize: 15,
                  color: "#FFFFFF",
                  backgroundColor: i === 2 ? "#000080" : "transparent",
                  padding: "2px 5px",
                  textAlign: "center",
                },
                ico,
              ),
            ),
          ),
        ),
        // Главное окно Windows 95
        win95Box(
          { flex: 1, padding: 8 },
          win95TitleBar(label + " - Карусель"),
          h(
            "div",
            {
              display: "flex",
              flexDirection: "row",
              gap: 22,
              padding: "10px 18px",
              fontFamily: "IBM Plex Mono",
              fontSize: 18,
              color: "#111111",
              borderBottom: "2px solid #808080",
            },
            h("span", {}, "Файл"),
            h("span", {}, "Правка"),
            h("span", {}, "Вид"),
            h("span", {}, "Справка"),
          ),
          h(
            "div",
            {
              flex: 1,
              backgroundColor: "#FFFFFF",
              borderTop: "3px solid #404040",
              borderLeft: "3px solid #404040",
              borderRight: "3px solid #FFFFFF",
              borderBottom: "3px solid #FFFFFF",
              margin: 10,
              padding: "32px 34px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            },
            h(
              "div",
              { display: "flex", flexDirection: "column", gap: 22 },
              h(
                "div",
                { display: "flex", flexDirection: "row", alignItems: "center", gap: 14 },
                h(
                  "span",
                  {
                    backgroundColor: "#FFE600",
                    border: "2px solid #111111",
                    padding: "4px 12px",
                    fontFamily: "IBM Plex Mono",
                    fontWeight: 700,
                    fontSize: 18,
                  },
                  "NEW!",
                ),
                h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, color: "#555555" }, "загрузка стиля... ok"),
              ),
              accentWords(
                title,
                {
                  fontFamily: "Press Start 2P",
                  fontSize: titleSize(title, 40, 26),
                  lineHeight: 1.38,
                  color: "#111111",
                },
                { color: "#000080", backgroundColor: "#D9E8FF", padding: "4px 8px" },
              ),
              sub
                ? h(
                    "div",
                    { fontFamily: "IBM Plex Mono", fontSize: 25, lineHeight: 1.48, color: "#222222" },
                    sub,
                  )
                : null,
              photo
                ? h(
                    "div",
                    {
                      width: "100%",
                      height: 290,
                      borderTop: "3px solid #404040",
                      borderLeft: "3px solid #404040",
                      borderRight: "3px solid #FFFFFF",
                      borderBottom: "3px solid #FFFFFF",
                      overflow: "hidden",
                      display: "flex",
                    },
                    imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }),
                  )
                : null,
            ),
            h(
              "div",
              { display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 18 },
              h(
                "div",
                { display: "flex", flexDirection: "row", gap: 18 },
                h(
                  "div",
                  {
                    backgroundColor: "#C0C0C0",
                    borderTop: "3px solid #FFFFFF",
                    borderLeft: "3px solid #FFFFFF",
                    borderRight: "3px solid #404040",
                    borderBottom: "3px solid #404040",
                    padding: "14px 32px",
                    fontFamily: "IBM Plex Mono",
                    fontWeight: 700,
                    fontSize: 24,
                    color: "#111111",
                  },
                  "Открыть ->",
                ),
                h(
                  "div",
                  {
                    backgroundColor: "#C0C0C0",
                    borderTop: "3px solid #FFFFFF",
                    borderLeft: "3px solid #FFFFFF",
                    borderRight: "3px solid #404040",
                    borderBottom: "3px solid #404040",
                    padding: "14px 26px",
                    fontFamily: "IBM Plex Mono",
                    fontSize: 24,
                    color: "#444444",
                  },
                  "Отмена",
                ),
              ),
              h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: "#555555" }, "листай >>"),
            ),
          ),
        ),
      ),
      win95Taskbar("xreels.exe", page),
    );
  }

  // Внутренние слайды: вариант 0 - Проводник со списком, вариант 1 - Два системных окна (Ошибка + Решение) + прогресс-бар
  const variant = resolveContentVariant(slide, index);
  const bullets = extractSlideBullets(slide, 4);

  if (variant === 0) {
    const badgeColors = ["#D94646", "#000080", "#1FA64A", "#E69500"];
    return rootFrame(
      ctx,
      "#008080",
      h(
        "div",
        { display: "flex", flex: 1, padding: "48px 44px 104px" },
        win95Box(
          { flex: 1, padding: 8 },
          win95TitleBar("Проводник - Слайд " + page + " из " + pad2(total)),
          h(
            "div",
            {
              flex: 1,
              backgroundColor: "#FFFFFF",
              borderTop: "3px solid #404040",
              borderLeft: "3px solid #404040",
              borderRight: "3px solid #FFFFFF",
              borderBottom: "3px solid #FFFFFF",
              margin: 10,
              padding: "32px 34px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            },
            h(
              "div",
              { display: "flex", flexDirection: "column", gap: 22 },
              h(
                "div",
                {
                  fontFamily: "Press Start 2P",
                  fontSize: titleSize(title, 34, 24),
                  lineHeight: 1.38,
                  color: "#111111",
                },
                title,
              ),
              h(
                "div",
                { display: "flex", flexDirection: "column", gap: 14, marginTop: 8 },
                ...bullets.map((b, i) => {
                  const isHighlighted = i === 1;
                  return h(
                    "div",
                    {
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 18,
                      padding: "18px 20px",
                      backgroundColor: isHighlighted ? "#000080" : "#F6F6F6",
                      border: "2px solid #D0D0D0",
                    },
                    h(
                      "div",
                      {
                        width: 56,
                        height: 56,
                        backgroundColor: badgeColors[i % badgeColors.length],
                        color: "#FFFFFF",
                        fontFamily: "IBM Plex Mono",
                        fontWeight: 700,
                        fontSize: 22,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      },
                      pad2(i + 1),
                    ),
                    h(
                      "div",
                      {
                        fontFamily: "IBM Plex Mono",
                        fontSize: 25,
                        lineHeight: 1.38,
                        color: isHighlighted ? "#FFFFFF" : "#111111",
                        fontWeight: isHighlighted ? 700 : 400,
                      },
                      b,
                    ),
                  );
                }),
              ),
            ),
            h(
              "div",
              {
                display: "flex",
                flexDirection: "row",
                justifyContent: "space-between",
                fontFamily: "IBM Plex Mono",
                fontSize: 19,
                color: "#555555",
                borderTop: "2px solid #D0D0D0",
                paddingTop: 14,
              },
              h("span", {}, "Объектов: " + bullets.length),
              h("span", {}, "листай ->"),
            ),
          ),
        ),
      ),
      win95Taskbar("Проводник", page),
    );
  }

  // Вариант 1: Два системных окна (Внимание + Решение) и прогресс-бар
  const cmp = extractCompareBlock(slide);
  const progressPct = Math.min(96, Math.round(((index + 1) / Math.max(total, 1)) * 100));
  return rootFrame(
    ctx,
    "#006666",
    h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        flex: 1,
        padding: "56px 52px 104px",
        justifyContent: "space-between",
        gap: 24,
      },
      // Верхнее окно «Внимание!»
      win95Box(
        { width: "92%", padding: 8 },
        win95TitleBar("Внимание! · " + page),
        h(
          "div",
          { display: "flex", flexDirection: "row", padding: "30px 28px", gap: 24, alignItems: "center" },
          h(
            "div",
            {
              width: 78,
              height: 78,
              backgroundColor: "#FFD400",
              border: "4px solid #111111",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "IBM Plex Mono",
              fontWeight: 700,
              fontSize: 46,
              color: "#111111",
              flexShrink: 0,
            },
            "!",
          ),
          h(
            "div",
            { display: "flex", flexDirection: "column", gap: 12, flex: 1 },
            h("span", { fontFamily: "IBM Plex Mono", fontSize: 19, color: "#444444" }, "Ошибка 0x00" + page),
            h(
              "div",
              {
                fontFamily: "Press Start 2P",
                fontSize: titleSize(title, 28, 20),
                lineHeight: 1.4,
                color: "#111111",
              },
              title,
            ),
            h(
              "div",
              { fontFamily: "IBM Plex Mono", fontSize: 22, lineHeight: 1.4, color: "#222222" },
              cmp ? cmp.leftItems[0] ?? sub : bullets[0] ?? sub,
            ),
          ),
        ),
      ),
      // Нижнее окно «Решение»
      win95Box(
        { width: "92%", alignSelf: "flex-end", padding: 8 },
        win95TitleBar("Решение - xReels."),
        h(
          "div",
          { display: "flex", flexDirection: "row", padding: "30px 28px", gap: 24, alignItems: "center" },
          h(
            "div",
            {
              width: 76,
              height: 76,
              borderRadius: 38,
              backgroundColor: "#1FA64A",
              border: "4px solid #111111",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#FFFFFF",
              fontWeight: 800,
              fontSize: 34,
              flexShrink: 0,
            },
            "OK",
          ),
          h(
            "div",
            { display: "flex", flexDirection: "column", gap: 12, flex: 1 },
            h(
              "div",
              { fontFamily: "Inter", fontWeight: 800, fontSize: 34, lineHeight: 1.2, color: "#111111" },
              cmp ? cmp.rightItems[0] ?? "Сделай проще и контрастнее" : bullets[1] ?? "Одна мысль на слайд",
            ),
            h(
              "div",
              { fontFamily: "IBM Plex Mono", fontSize: 23, lineHeight: 1.45, color: "#222222" },
              cmp ? cmp.rightItems.slice(1).join(" · ") || sub : bullets.slice(2).join(" · ") || sub,
            ),
          ),
        ),
      ),
      // Окно прогресс-бара
      win95Box(
        { padding: "18px 24px", gap: 14 },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 21 },
          h("span", {}, "Сборка карусели..."),
          h("span", {}, "Готово на " + progressPct + "%"),
        ),
        h(
          "div",
          {
            width: "100%",
            height: 36,
            backgroundColor: "#FFFFFF",
            borderTop: "3px solid #404040",
            borderLeft: "3px solid #404040",
            borderRight: "3px solid #FFFFFF",
            borderBottom: "3px solid #FFFFFF",
            padding: 4,
            display: "flex",
            flexDirection: "row",
            gap: 5,
          },
          ...Array.from({ length: 18 }, (_, k) =>
            h("div", {
              flex: 1,
              height: "100%",
              backgroundColor: (k + 1) / 18 <= progressPct / 100 ? "#000080" : "transparent",
            }),
          ),
        ),
      ),
    ),
    win95Taskbar("Решение - " + page, page),
  );
}

// ============================================================================
// 10. CUTOUT-COLLAGE - Вырезной коллаж (поп-арт, белая обводка, рваная бумага)
// ============================================================================
export function renderCutoutCollage(ctx: PresetRenderContext): VNode {
  const { slide, index, total, kind } = ctx;
  const page = pad2(index + 1);
  const title = cleanText(slide.title, "Как сделать карусель, которую сохраняют");
  const sub = cleanText(slide.subtitle);
  const label = cleanText(ctx.label, "xReels · коллаж");
  const photo = resolvePhoto(ctx, 0);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(slide);
    return rootFrame(
      ctx,
      "#FF3B9A",
      // Жёлтый круг сверху слева
      h("div", { position: "absolute", top: -60, left: -50, width: 260, height: 260, borderRadius: 130, backgroundColor: "#FFE24A" }),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          flex: 1,
          padding: "70px 58px 64px",
          justifyContent: "space-between",
        },
        // Верхняя «бумажная» плашка
        h(
          "div",
          {
            backgroundColor: "#F4EFE6",
            padding: "30px 36px",
            border: "4px solid #111111",
            transform: "rotate(-1.5deg)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          },
          h(
            "div",
            {
              fontFamily: "Russo One",
              fontSize: titleSize(title, 48, 34),
              lineHeight: 1.15,
              color: "#111111",
              textAlign: "center",
            },
            title,
          ),
        ),
        // Центральный бумажный лист с кодовым словом
        h(
          "div",
          {
            backgroundColor: "#F4EFE6",
            padding: "46px 40px",
            border: "5px solid #111111",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 20,
          },
          h("span", { fontFamily: "Inter", fontWeight: 800, fontSize: 30, color: "#111111" }, "Напиши в комментариях"),
          h(
            "div",
            {
              fontFamily: "Russo One",
              fontSize: keyword.length > 6 ? 96 : 156,
              lineHeight: 1,
              color: "#FF2E88",
              letterSpacing: "0.04em",
            },
            keyword,
          ),
          h(
            "div",
            { fontFamily: "Inter", fontWeight: 700, fontSize: 28, lineHeight: 1.35, color: "#111111", textAlign: "center" },
            instruction,
          ),
        ),
        // Нижняя строка с фото-вырезкой и подписью
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
          photo
            ? h(
                "div",
                {
                  width: 170,
                  height: 170,
                  borderRadius: 24,
                  border: "10px solid #FFFFFF",
                  overflow: "hidden",
                  transform: "rotate(-4deg)",
                  display: "flex",
                },
                imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }),
              )
            : h("div", {}),
          h(
            "div",
            { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 },
            h(
              "span",
              { fontFamily: "Bad Script", fontSize: 44, color: "#FFFFFF" },
              "жду тебя в комментах",
            ),
            h(
              "span",
              {
                backgroundColor: "#111111",
                color: "#FFFFFF",
                padding: "8px 20px",
                borderRadius: 999,
                fontFamily: "Inter",
                fontWeight: 800,
                fontSize: 22,
              },
              handleText(ctx),
            ),
          ),
        ),
      ),
    );
  }

  if (kind === "cover") {
    return rootFrame(
      ctx,
      "#F7C927",
      // Декоративные поп-арт круги
      h("div", { position: "absolute", top: -70, right: -60, width: 280, height: 280, borderRadius: 140, backgroundColor: "#1D4ED8" }),
      h("div", { position: "absolute", bottom: -80, left: -70, width: 310, height: 310, borderRadius: 155, backgroundColor: "#FF3B9A" }),
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "48px 52px 54px", justifyContent: "space-between" },
        // Верхний крафт-скотч
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
          h(
            "div",
            {
              backgroundColor: "#C69C6D",
              padding: "10px 26px",
              fontFamily: "Inter",
              fontWeight: 800,
              fontSize: 22,
              color: "#111111",
              transform: "rotate(-2deg)",
            },
            label,
          ),
          h(
            "div",
            {
              backgroundColor: "#FFFFFF",
              border: "3px solid #111111",
              padding: "8px 18px",
              fontFamily: "IBM Plex Mono",
              fontWeight: 700,
              fontSize: 20,
              color: "#111111",
            },
            "XREELS · " + page + "/" + pad2(total),
          ),
        ),
        // Центральный лист рваной бумаги с заголовком
        h(
          "div",
          {
            backgroundColor: "#F4EFE6",
            border: "4px solid #111111",
            padding: "40px 42px",
            display: "flex",
            flexDirection: "column",
            gap: 20,
            transform: "rotate(-1deg)",
          },
          accentWords(
            title,
            {
              fontFamily: "Russo One",
              fontSize: titleSize(title, 66, 44),
              lineHeight: 1.08,
              color: "#111111",
            },
            { color: "#FFFFFF", backgroundColor: "#FF2E88", padding: "2px 12px" },
            true,
          ),
          sub
            ? h(
                "div",
                { fontFamily: "Inter", fontWeight: 600, fontSize: 27, lineHeight: 1.38, color: "#2A2A2A" },
                sub,
              )
            : null,
        ),
        // Нижний блок: стикеры слева + фото с белой обводкой справа
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 24 },
          h(
            "div",
            { display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" },
            h(
              "div",
              {
                backgroundColor: "#111111",
                color: "#FFFFFF",
                padding: "12px 24px",
                borderRadius: 999,
                fontWeight: 800,
                fontSize: 24,
                transform: "rotate(-3deg)",
              },
              total + " слайда внутри",
            ),
            h(
              "div",
              {
                backgroundColor: "#FFFFFF",
                color: "#FF2E88",
                border: "3px solid #111111",
                padding: "10px 24px",
                borderRadius: 999,
                fontWeight: 800,
                fontSize: 24,
                transform: "rotate(2deg)",
              },
              "сохрани *",
            ),
            h("span", { fontFamily: "Bad Script", fontSize: 40, color: "#FFFFFF", backgroundColor: "#111111", padding: "2px 16px", borderRadius: 12 }, "смотри сюда!"),
          ),
          photo
            ? h(
                "div",
                {
                  width: 390,
                  height: 390,
                  borderRadius: 32,
                  border: "14px solid #FFFFFF",
                  overflow: "hidden",
                  transform: "rotate(3deg)",
                  display: "flex",
                },
                imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }),
              )
            : h("div", {}),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(slide, index);
  const bullets = extractSlideBullets(slide, 4);

  if (variant === 0) {
    const numColors = ["#FF2E88", "#1D4ED8", "#F59E0B", "#16A34A"];
    return rootFrame(
      ctx,
      "#F2ECE1",
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "54px 56px", justifyContent: "space-between" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 20 },
          h(
            "div",
            {
              backgroundColor: "#C69C6D",
              padding: "20px 30px",
              flex: 1,
              transform: "rotate(-1deg)",
              display: "flex",
              flexDirection: "column",
            },
            h(
              "div",
              {
                fontFamily: "Russo One",
                fontSize: titleSize(title, 48, 34),
                lineHeight: 1.12,
                color: "#111111",
              },
              title,
            ),
          ),
          h(
            "div",
            {
              backgroundColor: "#111111",
              color: "#FFE24A",
              padding: "10px 22px",
              borderRadius: 999,
              fontWeight: 800,
              fontSize: 22,
              transform: "rotate(6deg)",
            },
            "важно",
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column", gap: 22, marginTop: 18 },
          ...bullets.map((b, i) =>
            h(
              "div",
              {
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: 24,
                backgroundColor: i === 1 ? "#FFFFFF" : "#FAF6EE",
                border: "3px solid #111111",
                borderRadius: 20,
                padding: "22px 26px",
              },
              h(
                "span",
                {
                  fontFamily: "Russo One",
                  fontSize: 64,
                  lineHeight: 1,
                  color: numColors[i % numColors.length],
                  width: 64,
                  textAlign: "center",
                  flexShrink: 0,
                },
                String(i + 1),
              ),
              h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 29, lineHeight: 1.32, color: "#111111" }, b),
            ),
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
          h("span", { fontFamily: "Inter", fontWeight: 800, fontSize: 24, color: "#111111" }, "xReels."),
          h("span", { fontFamily: "Bad Script", fontSize: 38, color: "#111111" }, "слайд " + page + " из " + pad2(total)),
        ),
      ),
    );
  }

  // Вариант 1: Синий поп-арт «До и после»
  const cmp = extractCompareBlock(slide);
  const leftItems = cmp ? cmp.leftItems : bullets.slice(0, 2);
  const rightItems = cmp ? cmp.rightItems : bullets.slice(2);
  return rootFrame(
    ctx,
    "#234BFF",
    h(
      "div",
      { display: "flex", flexDirection: "column", flex: 1, padding: "54px 52px", justifyContent: "space-between" },
      h(
        "div",
        {
          alignSelf: "center",
          backgroundColor: "#C69C6D",
          padding: "14px 36px",
          fontFamily: "Russo One",
          fontSize: titleSize(title, 42, 30),
          color: "#111111",
          transform: "rotate(-1deg)",
          textAlign: "center",
        },
        title,
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", gap: 26, flex: 1, alignItems: "center" },
        h(
          "div",
          {
            flex: 1,
            backgroundColor: "#F4EFE6",
            border: "4px solid #111111",
            padding: "32px 28px",
            display: "flex",
            flexDirection: "column",
            gap: 18,
            transform: "rotate(-2deg)",
          },
          h(
            "span",
            { backgroundColor: "#5C6880", color: "#FFFFFF", padding: "6px 18px", fontWeight: 800, fontSize: 24, alignSelf: "flex-start" },
            "ДО",
          ),
          ...(leftItems.length ? leftItems : ["Одинаковые слайды", "Мелкий текст"]).map((t) =>
            h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 28, lineHeight: 1.32, color: "#D92662" }, "- " + t),
          ),
          h("span", { fontFamily: "Bad Script", fontSize: 36, color: "#D92662" }, "листают мимо"),
        ),
        h(
          "div",
          {
            flex: 1,
            backgroundColor: "#F4EFE6",
            border: "4px solid #111111",
            padding: "32px 28px",
            display: "flex",
            flexDirection: "column",
            gap: 18,
            transform: "rotate(2deg)",
          },
          h(
            "span",
            { backgroundColor: "#16A34A", color: "#FFFFFF", padding: "6px 18px", fontWeight: 800, fontSize: 24, alignSelf: "flex-start" },
            "ПОСЛЕ",
          ),
          ...(rightItems.length ? rightItems : ["Свой ритм на каждом слайде", "Крупный хук и финал CTA"]).map((t) =>
            h("div", { fontFamily: "Inter", fontWeight: 800, fontSize: 28, lineHeight: 1.32, color: "#111111" }, "+ " + t),
          ),
          h("span", { fontFamily: "Bad Script", fontSize: 36, color: "#16A34A" }, "сохраняют!"),
        ),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
        h(
          "div",
          {
            backgroundColor: "#FFE24A",
            border: "4px solid #111111",
            borderRadius: 20,
            padding: "16px 30px",
            display: "flex",
            flexDirection: "column",
          },
          h("span", { fontWeight: 700, fontSize: 20, color: "#111111" }, "эффект правки"),
          h("span", { fontFamily: "Russo One", fontSize: 54, lineHeight: 1, color: "#111111" }, "x3"),
        ),
        h(
          "span",
          {
            backgroundColor: "#FF2E88",
            color: "#FFFFFF",
            border: "3px solid #FFFFFF",
            padding: "10px 26px",
            borderRadius: 999,
            fontWeight: 800,
            fontSize: 24,
          },
          "проверено · " + page,
        ),
      ),
    ),
  );
}

// ============================================================================
// 11. CYBER-HUD - Кибер-HUD (телеметрия, прицелы, неон, ДОСТУП ОТКРЫТ)
// ============================================================================
function hudCorners(color = "#00F0FF"): VNode {
  const s = (pos: StyleMap) => h("div", { position: "absolute", width: 42, height: 42, ...pos });
  return h(
    "div",
    { position: "absolute", top: 28, right: 28, bottom: 28, left: 28, display: "flex" },
    s({ top: 0, left: 0, borderTop: "4px solid " + color, borderLeft: "4px solid " + color }),
    s({ top: 0, right: 0, borderTop: "4px solid " + color, borderRight: "4px solid " + color }),
    s({ bottom: 0, left: 0, borderBottom: "4px solid " + color, borderLeft: "4px solid " + color }),
    s({ bottom: 0, right: 0, borderBottom: "4px solid " + color, borderRight: "4px solid " + color }),
  );
}

export function renderCyberHud(ctx: PresetRenderContext): VNode {
  const { slide, index, total, kind } = ctx;
  const page = pad2(index + 1);
  const title = cleanText(slide.title, "Твой контент под сканером");
  const sub = cleanText(slide.subtitle);
  const label = cleanText(ctx.label, "REC · SCAN 01").toUpperCase();
  const photo = resolvePhoto(ctx, 0);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(slide);
    return rootFrame(
      ctx,
      "#060B14",
      hudCorners("#00F0FF"),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          flex: 1,
          padding: "70px 68px",
          justifyContent: "space-between",
          alignItems: "center",
        },
        h(
          "div",
          {
            width: "100%",
            display: "flex",
            flexDirection: "row",
            justifyContent: "space-between",
            fontFamily: "IBM Plex Mono",
            fontSize: 20,
            color: "#00F0FF",
          },
          h("span", { border: "2px solid #A8FF35", padding: "6px 14px", color: "#A8FF35" }, "AUTH OK"),
          h("span", {}, "ACCESS." + page),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "center", gap: 16 },
          h(
            "div",
            {
              fontFamily: "Russo One",
              fontSize: titleSize("ДОСТУП ОТКРЫТ", 64, 48),
              color: "#A8FF35",
              letterSpacing: "0.06em",
              textAlign: "center",
            },
            "ДОСТУП ОТКРЫТ",
          ),
          h(
            "span",
            { fontFamily: "IBM Plex Mono", fontSize: 22, letterSpacing: "0.14em", color: "#8FB8C8" },
            "КОДОВОЕ СЛОВО ПОДТВЕРЖДЕНО",
          ),
        ),
        // Неоновая рамка с кодовым словом
        h(
          "div",
          {
            width: "84%",
            border: "4px solid #00F0FF",
            backgroundColor: "rgba(0, 240, 255, 0.08)",
            padding: "56px 36px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 18,
          },
          h(
            "span",
            { backgroundColor: "#00F0FF", color: "#060B14", padding: "4px 16px", fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 18 },
            "CODE",
          ),
          h(
            "div",
            {
              fontFamily: "Russo One",
              fontSize: keyword.length > 6 ? 86 : 138,
              color: "#00F0FF",
              letterSpacing: "0.1em",
            },
            keyword,
          ),
        ),
        h(
          "div",
          { width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 22 },
          h(
            "div",
            { fontFamily: "Inter", fontWeight: 700, fontSize: 30, color: "#FFFFFF", textAlign: "center" },
            instruction,
          ),
          h(
            "div",
            { width: "100%", display: "flex", flexDirection: "row", gap: 6, height: 22 },
            ...Array.from({ length: 20 }, (_, i) =>
              h("div", { flex: 1, backgroundColor: i < 10 ? "#00F0FF" : "#A8FF35" }),
            ),
          ),
          h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, color: "#7AA4B8" }, handleText(ctx) + " · XREELS HUD"),
        ),
      ),
    );
  }

  if (kind === "cover") {
    return rootFrame(
      ctx,
      "#060B14",
      hudCorners("#00F0FF"),
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "64px 66px", justifyContent: "space-between" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20, color: "#79B8CC" },
          h("span", { border: "2px solid #00F0FF", padding: "5px 14px", color: "#00F0FF" }, label),
          h("span", {}, "xReels. // HUD"),
          h("span", {}, "00:00:" + page),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "center", gap: 16, textAlign: "center" },
          accentWords(
            title,
            {
              fontFamily: "Russo One",
              fontSize: titleSize(title, 66, 46),
              lineHeight: 1.12,
              color: "#FFFFFF",
              justifyContent: "center",
            },
            { color: "#00F0FF" },
          ),
          sub
            ? h("div", { fontFamily: "IBM Plex Mono", fontSize: 23, lineHeight: 1.4, color: "#9CC2D0", textAlign: "center" }, sub)
            : null,
        ),
        // Центральный сканер с фото и телеметрией по бокам
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 22 },
          h(
            "div",
            { display: "flex", flexDirection: "column", gap: 10, width: 150, fontFamily: "IBM Plex Mono", fontSize: 16, color: "#5EC5D8" },
            h("span", {}, "X: 0412.80"),
            h("span", {}, "Y: 1180.02"),
            h("span", {}, "FPS: 60"),
            h("span", { color: "#A8FF35" }, "LOCK: 97%"),
            h(
              "div",
              { display: "flex", flexDirection: "row", alignItems: "flex-end", gap: 6, height: 70, marginTop: 18 },
              ...[32, 48, 66, 42, 62].map((bh, i) =>
                h("div", { width: 16, height: bh, backgroundColor: i % 2 === 0 ? "#00F0FF" : "#FF2EC4" }),
              ),
            ),
          ),
          h(
            "div",
            {
              flex: 1,
              height: 540,
              border: "4px solid #A8FF35",
              position: "relative",
              overflow: "hidden",
              display: "flex",
              backgroundColor: "#0D1A26",
            },
            photo ? imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }) : null,
            h("div", { position: "absolute", left: 0, right: 0, top: "54%", height: 5, backgroundColor: "#FF2EC4" }),
            h(
              "div",
              {
                position: "absolute",
                top: 16,
                right: 16,
                backgroundColor: "rgba(6,11,20,0.8)",
                border: "2px solid #A8FF35",
                padding: "4px 10px",
                fontFamily: "IBM Plex Mono",
                fontSize: 16,
                color: "#A8FF35",
              },
              "TARGET_LOCK",
            ),
          ),
          h(
            "div",
            { display: "flex", flexDirection: "column", gap: 14, width: 150, alignItems: "flex-end", fontFamily: "IBM Plex Mono", fontSize: 16, color: "#5EC5D8" },
            h("span", {}, "CH 01"),
            h("span", {}, "CH 02"),
            h("span", {}, "LINK OK"),
            h(
              "div",
              {
                width: 96,
                height: 96,
                borderRadius: 48,
                border: "5px solid #FF2EC4",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#FFFFFF",
                fontWeight: 700,
                fontSize: 24,
                marginTop: 24,
              },
              "92%",
            ),
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20 },
          h("span", { color: "#5EC5D8" }, "SYS.READY"),
          h("span", { color: "#A8FF35", fontWeight: 700 }, "ЛИСТАЙ >>"),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(slide, index);
  const bullets = extractSlideBullets(slide, 4);

  if (variant === 0) {
    const pcts = [92, 78, 64, 49];
    const barColors = ["#00F0FF", "#A8FF35", "#FF2EC4", "#00F0FF"];
    return rootFrame(
      ctx,
      "#060B14",
      hudCorners("#00F0FF"),
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "64px 66px", justifyContent: "space-between" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20, color: "#00F0FF" },
          h("span", { border: "2px solid #00F0FF", padding: "5px 14px" }, "DATA_" + page),
          h("span", {}, "TELEMETRY · ONLINE"),
        ),
        accentWords(
          title,
          { fontFamily: "Russo One", fontSize: titleSize(title, 54, 38), lineHeight: 1.15, color: "#FFFFFF" },
          { color: "#A8FF35" },
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column", gap: 22 },
          ...bullets.map((b, i) => {
            const pct = pcts[i % pcts.length]!;
            const col = barColors[i % barColors.length]!;
            const filled = Math.round((pct / 100) * 18);
            return h(
              "div",
              {
                border: "2px solid rgba(0,240,255,0.35)",
                backgroundColor: "rgba(0, 240, 255, 0.05)",
                padding: "22px 26px",
                display: "flex",
                flexDirection: "column",
                gap: 14,
              },
              h(
                "div",
                { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 16 },
                h(
                  "div",
                  { display: "flex", flexDirection: "row", gap: 14, alignItems: "center", flex: 1 },
                  h("span", { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 26, color: col }, pad2(i + 1)),
                  h("span", { fontFamily: "Inter", fontWeight: 700, fontSize: 28, color: "#FFFFFF" }, b),
                ),
                h("span", { fontFamily: "Russo One", fontSize: 34, color: col }, pct + "%"),
              ),
              h(
                "div",
                { display: "flex", flexDirection: "row", gap: 5, height: 18 },
                ...Array.from({ length: 18 }, (_, k) =>
                  h("div", { flex: 1, backgroundColor: k < filled ? col : "rgba(255,255,255,0.12)" }),
                ),
              ),
            );
          }),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20 },
          h("span", { color: "#7AA4B8" }, "xReels. · " + page + "/" + pad2(total)),
          h("span", { color: "#A8FF35", fontWeight: 700 }, "ЛИСТАЙ >>"),
        ),
      ),
    );
  }

  // Вариант 1: Схема-маршрут по узлам (01 -> 02 -> 03)
  const nodes = bullets.slice(0, 3);
  const nodeColors = ["#00F0FF", "#FF2EC4", "#A8FF35"];
  return rootFrame(
    ctx,
    "#080916",
    hudCorners("#FF2EC4"),
    h(
      "div",
      { display: "flex", flexDirection: "column", flex: 1, padding: "64px 66px", justifyContent: "space-between" },
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20, color: "#00F0FF" },
        h("span", { border: "2px solid #00F0FF", padding: "5px 14px" }, "ROUTE_" + page),
        h("span", {}, "NODES 0" + nodes.length + " · LINK STABLE"),
      ),
      accentWords(
        title,
        { fontFamily: "Russo One", fontSize: titleSize(title, 54, 38), lineHeight: 1.15, color: "#FFFFFF" },
        { color: "#FF2EC4" },
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column", gap: 34 },
        ...nodes.map((n, i) => {
          const col = nodeColors[i % nodeColors.length]!;
          const ml = i === 0 ? 0 : i === 1 ? 110 : 210;
          return h(
            "div",
            {
              marginLeft: ml,
              border: "3px solid " + col,
              backgroundColor: "rgba(10, 18, 34, 0.9)",
              padding: "28px 30px",
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 22,
            },
            h("span", { fontFamily: "Russo One", fontSize: 54, color: col, flexShrink: 0 }, pad2(i + 1)),
            h(
              "div",
              { display: "flex", flexDirection: "column", gap: 6 },
              i === 1
                ? h("span", { fontFamily: "IBM Plex Mono", fontSize: 16, color: "#FF2EC4", fontWeight: 700 }, "KEY NODE")
                : null,
              h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 29, lineHeight: 1.3, color: "#FFFFFF" }, n),
            ),
          );
        }),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20 },
        h("span", { color: "#7AA4B8" }, "xReels."),
        h("span", { color: "#A8FF35", fontWeight: 700 }, "ЛИСТАЙ >>"),
      ),
    ),
  );
}

// ============================================================================
// 12. COMIC - Комикс (панели, облачка речи, БАМ!, звезда OKI)
// ============================================================================
export function renderComic(ctx: PresetRenderContext): VNode {
  const { slide, index, total, kind } = ctx;
  const page = pad2(index + 1);
  const title = cleanText(slide.title, "Почему твою карусель листают мимо?");
  const sub = cleanText(slide.subtitle);
  const label = cleanText(ctx.label, "ВЫПУСК №1 · XREELS").toUpperCase();
  const photo = resolvePhoto(ctx, 0);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(slide);
    return rootFrame(
      ctx,
      "#E62229",
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          flex: 1,
          margin: 34,
          border: "8px solid #111111",
          padding: "46px 44px",
          justifyContent: "space-between",
          alignItems: "center",
          backgroundColor: "#E62229",
        },
        // Верхний бабл речи
        h(
          "div",
          {
            backgroundColor: "#FFFFFF",
            border: "7px solid #111111",
            borderRadius: 120,
            padding: "32px 54px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
          },
          h("span", { fontFamily: "Russo One", fontSize: 38, color: "#111111" }, "НАПИШИ"),
          h("span", { fontFamily: "Russo One", fontSize: 42, color: "#E62229" }, "В КОММЕНТАРИЯХ"),
        ),
        // Взрывная звезда с кодовым словом
        h(
          "div",
          {
            position: "relative",
            width: 680,
            height: 460,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          },
          svgEl(
            "0 0 680 460",
            680,
            460,
            [
              {
                type: "polygon",
                props: {
                  points: "340,14 405,112 536,54 510,168 656,198 534,274 612,384 468,356 420,448 332,370 218,442 214,334 62,368 148,256 34,174 180,152 156,42 284,116",
                  fill: "#FFE01B",
                  stroke: "#111111",
                  strokeWidth: 10,
                },
              },
            ],
            { position: "absolute", top: 0, left: 0 },
          ),
          h(
            "div",
            {
              position: "relative",
              fontFamily: "Russo One",
              fontSize: keyword.length > 6 ? 84 : 138,
              color: "#E62229",
              letterSpacing: "0.04em",
            },
            keyword,
          ),
        ),
        // Нижняя комикс-плашка
        h(
          "div",
          {
            backgroundColor: "#111111",
            color: "#FFE01B",
            padding: "20px 36px",
            border: "5px solid #FFE01B",
            fontFamily: "Russo One",
            fontSize: 30,
            textAlign: "center",
          },
          instruction.toUpperCase(),
        ),
      ),
    );
  }

  if (kind === "cover") {
    return rootFrame(
      ctx,
      "#FFC800",
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          flex: 1,
          margin: 34,
          border: "8px solid #111111",
          padding: "36px 40px",
          justifyContent: "space-between",
          backgroundColor: "#FFC800",
        },
        // Шапка комикса
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
          h(
            "div",
            {
              backgroundColor: "#FFE853",
              border: "5px solid #111111",
              padding: "10px 24px",
              fontFamily: "Russo One",
              fontSize: 24,
              color: "#111111",
              transform: "rotate(-2deg)",
            },
            label,
          ),
          h(
            "div",
            {
              backgroundColor: "#FFFFFF",
              border: "5px solid #111111",
              padding: "10px 24px",
              fontFamily: "Russo One",
              fontSize: 24,
              color: "#111111",
              transform: "rotate(2deg)",
            },
            "КОМИКС",
          ),
        ),
        // Большое облачко речи с заголовком
        h(
          "div",
          {
            backgroundColor: "#FFFFFF",
            border: "7px solid #111111",
            borderRadius: 110,
            padding: "44px 48px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          },
          accentWords(
            title,
            {
              fontFamily: "Russo One",
              fontSize: titleSize(title, 58, 40),
              lineHeight: 1.12,
              color: "#111111",
              justifyContent: "center",
              textAlign: "center",
            },
            { color: "#E62229" },
            true,
          ),
        ),
        // Нижняя панель с фото героя и ономатопеей «ОП!»
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "flex-end", gap: 24, height: 470 },
          h(
            "div",
            { display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%", width: 220 },
            h(
              "div",
              {
                backgroundColor: "#FFFFFF",
                border: "6px solid #111111",
                padding: "14px 20px",
                fontFamily: "Russo One",
                fontSize: 54,
                color: "#E62229",
                transform: "rotate(-9deg)",
                textAlign: "center",
              },
              "ОП!",
            ),
            h(
              "div",
              {
                backgroundColor: "#111111",
                color: "#FFFFFF",
                padding: "14px 22px",
                fontFamily: "Russo One",
                fontSize: 26,
                textAlign: "center",
              },
              "ЛИСТАЙ ->",
            ),
          ),
          h(
            "div",
            {
              flex: 1,
              height: "100%",
              border: "7px solid #111111",
              backgroundColor: "#FFFFFF",
              overflow: "hidden",
              display: "flex",
            },
            photo
              ? imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" })
              : h("div", { flex: 1, backgroundColor: "#2563EB" }),
          ),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(slide, index);
  const bullets = extractSlideBullets(slide, 3);

  if (variant === 0) {
    // 3-панельный комикс на белом листе
    return rootFrame(
      ctx,
      "#FFFFFF",
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "36px 38px", gap: 24 },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
          h(
            "div",
            {
              backgroundColor: "#FFE01B",
              border: "5px solid #111111",
              padding: "10px 24px",
              fontFamily: "Russo One",
              fontSize: 26,
              color: "#111111",
            },
            "СТР. " + (index + 1) + " · " + title.slice(0, 28).toUpperCase(),
          ),
          h("span", { fontFamily: "Russo One", fontSize: 24, color: "#111111" }, "xReels."),
        ),
        // Верхняя широкая панель (голубая)
        h(
          "div",
          {
            height: 410,
            border: "7px solid #111111",
            backgroundColor: "#6EC8F5",
            display: "flex",
            flexDirection: "row",
            padding: 24,
            gap: 20,
            alignItems: "center",
          },
          h(
            "div",
            {
              flex: 1,
              backgroundColor: "#FFFFFF",
              border: "5px solid #111111",
              borderRadius: 70,
              padding: "28px 30px",
              fontFamily: "Inter",
              fontWeight: 800,
              fontSize: 30,
              lineHeight: 1.28,
              color: "#111111",
            },
            bullets[0] ?? title,
          ),
          photo
            ? h(
                "div",
                { width: 320, height: "100%", border: "5px solid #111111", overflow: "hidden", display: "flex" },
                imgEl(photo, { width: "100%", height: "100%", objectFit: "cover" }),
              )
            : null,
        ),
        // Нижние 2 панели (розовая + жёлтая)
        h(
          "div",
          { display: "flex", flexDirection: "row", flex: 1, gap: 24 },
          h(
            "div",
            {
              flex: 1,
              border: "7px solid #111111",
              backgroundColor: "#FF4F79",
              padding: 26,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            },
            h(
              "span",
              { backgroundColor: "#111111", color: "#FFFFFF", padding: "6px 14px", fontFamily: "Russo One", fontSize: 20, alignSelf: "flex-start" },
              "02 · РЕАКЦИЯ",
            ),
            h(
              "div",
              {
                backgroundColor: "#FFFFFF",
                border: "5px solid #111111",
                borderRadius: 40,
                padding: "24px 26px",
                fontFamily: "Inter",
                fontWeight: 800,
                fontSize: 28,
                lineHeight: 1.3,
                color: "#111111",
              },
              bullets[1] ?? sub,
            ),
          ),
          h(
            "div",
            {
              flex: 1,
              border: "7px solid #111111",
              backgroundColor: "#FFE01B",
              padding: 26,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            },
            h(
              "span",
              { fontFamily: "Russo One", fontSize: 64, color: "#E62229", transform: "rotate(-6deg)" },
              "БАМ!",
            ),
            h(
              "div",
              {
                backgroundColor: "#FFFFFF",
                border: "5px solid #111111",
                padding: "24px 26px",
                fontFamily: "Inter",
                fontWeight: 800,
                fontSize: 28,
                lineHeight: 1.3,
                color: "#111111",
              },
              bullets[2] ?? "Меняй композицию на каждом слайде",
            ),
          ),
        ),
      ),
    );
  }

  // Вариант 1: Синяя экшн-панель «БАМ!» + 2 нижние карточки
  return rootFrame(
    ctx,
    "#FFFFFF",
    h(
      "div",
      { display: "flex", flexDirection: "column", flex: 1, padding: "36px 38px", gap: 24 },
      h(
        "div",
        {
          height: 670,
          border: "7px solid #111111",
          backgroundColor: "#2563EB",
          padding: "30px 36px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        },
        h(
          "span",
          {
            backgroundColor: "#FFE01B",
            border: "5px solid #111111",
            padding: "8px 22px",
            fontFamily: "Russo One",
            fontSize: 24,
            color: "#111111",
            alignSelf: "flex-start",
          },
          "ТЕМ ВРЕМЕНЕМ... · " + page,
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 24 },
          h(
            "div",
            {
              backgroundColor: "#FFE01B",
              border: "6px solid #111111",
              padding: "28px 34px",
              fontFamily: "Russo One",
              fontSize: 64,
              color: "#E62229",
              transform: "rotate(-8deg)",
            },
            "БАМ!",
          ),
          h(
            "div",
            {
              flex: 1,
              backgroundColor: "#FFFFFF",
              border: "6px solid #111111",
              borderRadius: 70,
              padding: "34px 36px",
              fontFamily: "Russo One",
              fontSize: titleSize(title, 40, 28),
              lineHeight: 1.18,
              color: "#111111",
              textAlign: "center",
            },
            title.toUpperCase(),
          ),
        ),
        sub
          ? h(
              "div",
              {
                backgroundColor: "#FFFFFF",
                border: "5px solid #111111",
                padding: "18px 26px",
                fontFamily: "Inter",
                fontWeight: 800,
                fontSize: 26,
                color: "#111111",
                alignSelf: "flex-end",
                maxWidth: "78%",
              },
              sub,
            )
          : h("div", {}),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", flex: 1, gap: 24 },
        ...[
          { bg: "#FFF0A6", badge: "#E62229", text: bullets[0] ?? "Крупный хук на обложке" },
          { bg: "#C8F779", badge: "#2563EB", text: bullets[1] ?? "Живой ритм слайдов" },
        ].map((card, i) =>
          h(
            "div",
            {
              flex: 1,
              border: "7px solid #111111",
              backgroundColor: card.bg,
              padding: "28px 28px",
              display: "flex",
              flexDirection: "column",
              gap: 18,
            },
            h(
              "div",
              {
                width: 72,
                height: 72,
                borderRadius: 36,
                backgroundColor: card.badge,
                border: "5px solid #111111",
                color: "#FFFFFF",
                fontFamily: "Russo One",
                fontSize: 36,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              },
              String(i + 1),
            ),
            h("div", { fontFamily: "Inter", fontWeight: 800, fontSize: 30, lineHeight: 1.3, color: "#111111" }, card.text),
          ),
        ),
      ),
    ),
  );
}
