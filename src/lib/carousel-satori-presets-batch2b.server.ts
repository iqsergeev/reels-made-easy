/**
 * Серверные Satori-рендереры для шаблонов 13-16:
 * 13. investigation-board - Доска расследований (пробка, фото на кнопках, красная нить, стикеры, штамп РАСКРЫТО)
 * 14. boarding-pass       - Билет и штампы (посадочный талон, перфорация, визовые штампы, Было/Стало, корешок)
 * 15. messenger           - Переписка (пузыри диалога, реакции, голосовое с волной, градиентный пузырь CTA)
 * 16. rpg-hero            - Карточка героя (RPG-карточка, уровень, шкалы навыков, этапы квеста, сундук/награда)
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

function pinDot(color: string): VNode {
  return h("div", {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: color,
    border: "3px solid rgba(0,0,0,0.35)",
    alignSelf: "center",
    marginBottom: -12,
    zIndex: 2,
  });
}

// ============================================================================
// 13. INVESTIGATION-BOARD - Доска расследований
// ============================================================================
export function renderInvestigationBoard(ctx: PresetRenderContext): VNode {
  const { slide, index, total, kind } = ctx;
  const page = pad2(index + 1);
  const title = cleanText(slide.title, "Почему твои карусели не сохраняют?");
  const sub = cleanText(slide.subtitle);
  const label = cleanText(ctx.label, "МАТЕРИАЛЫ ДЕЛА · XREELS").toUpperCase();
  const photo = resolvePhoto(ctx, 0);
  const photo2 = resolvePhoto(ctx, 1);

  const boardFrame = (...children: (VNode | string | null | undefined | false)[]) =>
    rootFrame(
      ctx,
      "#4A321F",
      h(
        "div",
        {
          flex: 1,
          margin: 26,
          backgroundColor: "#7C5836",
          border: "8px solid #3A2515",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          padding: "40px 44px",
          justifyContent: "space-between",
          overflow: "hidden",
        },
        ...children,
      ),
    );

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(slide);
    return boardFrame(
      // Красные нити к центру
      svgEl(
        "0 0 1000 1260",
        1000,
        1260,
        [
          { type: "line", props: { x1: 180, y1: 160, x2: 500, y2: 600, stroke: "#C81E1E", strokeWidth: 5 } },
          { type: "line", props: { x1: 820, y1: 180, x2: 500, y2: 600, stroke: "#C81E1E", strokeWidth: 5 } },
          { type: "line", props: { x1: 190, y1: 1020, x2: 500, y2: 640, stroke: "#C81E1E", strokeWidth: 5 } },
          { type: "line", props: { x1: 830, y1: 1020, x2: 500, y2: 640, stroke: "#C81E1E", strokeWidth: 5 } },
        ],
        { position: "absolute", top: 0, left: 0 },
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
        photo
          ? h(
              "div",
              { backgroundColor: "#FFFFFF", padding: "12px 12px 30px", width: 210, transform: "rotate(-6deg)", display: "flex", flexDirection: "column", gap: 8 },
              imgEl(photo, { width: 186, height: 186, objectFit: "cover" }),
              h("span", { fontFamily: "Bad Script", fontSize: 22, color: "#333333", textAlign: "center" }, "улика 01"),
            )
          : h("div", {}),
        h(
          "div",
          { backgroundColor: "#FFE66D", padding: "18px 26px", transform: "rotate(-2deg)", fontFamily: "Bad Script", fontSize: 32, color: "#1F1A14" },
          "все нити ведут сюда",
        ),
        photo2
          ? h(
              "div",
              { backgroundColor: "#FFFFFF", padding: "12px 12px 30px", width: 210, transform: "rotate(5deg)", display: "flex", flexDirection: "column", gap: 8 },
              imgEl(photo2, { width: 186, height: 186, objectFit: "cover" }),
              h("span", { fontFamily: "Bad Script", fontSize: 22, color: "#333333", textAlign: "center" }, "улика 02"),
            )
          : h("div", {}),
      ),
      // Главный лист досье с кодовым словом и штампом РАСКРЫТО
      h(
        "div",
        {
          alignSelf: "center",
          width: "84%",
          backgroundColor: "#F2E9D8",
          padding: "46px 42px",
          transform: "rotate(-1deg)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 22,
        },
        pinDot("#C81E1E"),
        h("span", { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 22, letterSpacing: "0.1em", color: "#5C4736", marginTop: 12 }, "НАПИШИ В КОММЕНТАРИЯХ"),
        h(
          "div",
          {
            fontFamily: "Roboto Condensed",
            fontWeight: 700,
            fontSize: keyword.length > 6 ? 104 : 164,
            lineHeight: 1,
            color: "#C81E1E",
            letterSpacing: "0.06em",
          },
          keyword,
        ),
        h("div", { fontFamily: "Bad Script", fontSize: 38, color: "#2B1E14", textAlign: "center" }, instruction),
        h(
          "div",
          {
            border: "5px solid #C81E1E",
            padding: "8px 30px",
            color: "#C81E1E",
            fontFamily: "IBM Plex Mono",
            fontWeight: 700,
            fontSize: 32,
            letterSpacing: "0.12em",
            transform: "rotate(-3deg)",
          },
          "РАСКРЫТО",
        ),
      ),
      h(
        "div",
        { alignSelf: "center", backgroundColor: "#F2E9D8", padding: "10px 26px", fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 20, color: "#2B1E14" },
        "xReels. · " + handleText(ctx),
      ),
    );
  }

  if (kind === "cover") {
    return boardFrame(
      svgEl(
        "0 0 1000 1260",
        1000,
        1260,
        [
          { type: "line", props: { x1: 160, y1: 700, x2: 310, y2: 700, stroke: "#C81E1E", strokeWidth: 5 } },
          { type: "line", props: { x1: 840, y1: 700, x2: 690, y2: 700, stroke: "#C81E1E", strokeWidth: 5 } },
          { type: "line", props: { x1: 500, y1: 420, x2: 500, y2: 520, stroke: "#C81E1E", strokeWidth: 5 } },
          { type: "line", props: { x1: 500, y1: 1040, x2: 500, y2: 1130, stroke: "#C81E1E", strokeWidth: 5 } },
        ],
        { position: "absolute", top: 0, left: 0 },
      ),
      // Лист досье с заголовком
      h(
        "div",
        {
          backgroundColor: "#F2E9D8",
          padding: "36px 40px",
          transform: "rotate(-1.2deg)",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
          h("span", { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 20, letterSpacing: "0.08em", color: "#7B6652" }, label),
          h(
            "span",
            { border: "4px solid #C81E1E", color: "#C81E1E", padding: "4px 14px", fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 20, transform: "rotate(-4deg)" },
            "ДЕЛО №" + page,
          ),
        ),
        accentWords(
          title,
          {
            fontFamily: "Roboto Condensed",
            fontWeight: 700,
            fontSize: titleSize(title, 76, 52),
            lineHeight: 1.04,
            color: "#1B1510",
          },
          { color: "#C81E1E" },
          true,
        ),
        sub ? h("div", { fontFamily: "Bad Script", fontSize: 34, color: "#3A2C20" }, sub) : null,
      ),
      // Центральный полароид + стикеры по бокам
      h(
        "div",
        { display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20 },
        h(
          "div",
          { width: 210, backgroundColor: "#FFE66D", padding: "22px 20px", transform: "rotate(-4deg)", fontFamily: "Bad Script", fontSize: 30, lineHeight: 1.25, color: "#1F1A14" },
          "Где теряется внимание?",
        ),
        h(
          "div",
          {
            backgroundColor: "#FFFFFF",
            padding: "16px 16px 40px",
            width: 420,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 14,
          },
          pinDot("#C81E1E"),
          photo
            ? imgEl(photo, { width: 388, height: 390, objectFit: "cover" })
            : h("div", { width: 388, height: 390, backgroundColor: "#33281F" }),
          h("span", { fontFamily: "Bad Script", fontSize: 30, color: "#333333" }, "главная улика"),
        ),
        h(
          "div",
          { width: 210, backgroundColor: "#FF9EC4", padding: "22px 20px", transform: "rotate(4deg)", fontFamily: "Bad Script", fontSize: 30, lineHeight: 1.25, color: "#1F1A14" },
          "Разбираем за " + total + " слайда",
        ),
      ),
      h(
        "div",
        { alignSelf: "center", backgroundColor: "#F2E9D8", padding: "12px 30px", fontFamily: "Bad Script", fontSize: 32, color: "#1F1A14", transform: "rotate(-1deg)" },
        "листай, ищи связи ->",
      ),
    );
  }

  const variant = resolveContentVariant(slide, index);
  const bullets = extractSlideBullets(slide, 3);
  const stickyColors = ["#FFE66D", "#A5D8FF", "#FF9EC4"];

  if (variant === 0) {
    return boardFrame(
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 20 },
        h(
          "div",
          { backgroundColor: "#F2E9D8", padding: "26px 32px", flex: 1, display: "flex", flexDirection: "column", gap: 10 },
          h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: "#7B6652" }, "УЛИКИ ПО ПОРЯДКУ · " + page),
          h(
            "div",
            { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 58, 42), lineHeight: 1.05, color: "#1B1510" },
            title.toUpperCase(),
          ),
        ),
        h(
          "div",
          { border: "5px solid #5C1A1A", color: "#5C1A1A", padding: "10px 20px", fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 22, transform: "rotate(-5deg)" },
          "ПРОВЕРЕНО",
        ),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column", gap: 24, flex: 1, justifyContent: "center" },
        ...bullets.map((b, i) =>
          h(
            "div",
            { display: "flex", flexDirection: "row", alignItems: "center", gap: 24 },
            h(
              "div",
              {
                backgroundColor: "#FFFFFF",
                padding: "10px 10px 24px",
                width: 210,
                transform: i % 2 === 0 ? "rotate(-3deg)" : "rotate(3deg)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                flexShrink: 0,
              },
              resolvePhoto(ctx, i)
                ? imgEl(resolvePhoto(ctx, i)!, { width: 190, height: 170, objectFit: "cover" })
                : h("div", { width: 190, height: 170, backgroundColor: "#33281F" }),
              h("span", { fontFamily: "Bad Script", fontSize: 22, color: "#333333", marginTop: 6 }, "улика " + pad2(i + 1)),
            ),
            h(
              "div",
              {
                flex: 1,
                backgroundColor: stickyColors[i % stickyColors.length],
                padding: "24px 28px",
                transform: i % 2 === 0 ? "rotate(1.5deg)" : "rotate(-1.5deg)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              },
              h("span", { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 18, color: "#5C4736" }, "УЛИКА " + pad2(i + 1)),
              h("div", { fontFamily: "Bad Script", fontSize: 36, lineHeight: 1.25, color: "#1B1510" }, b),
            ),
          ),
        ),
      ),
    );
  }

  // Вариант 1: Мифы и разгадка (стикеры с выводом)
  return boardFrame(
    h(
      "div",
      { backgroundColor: "#F2E9D8", padding: "26px 34px", alignSelf: "flex-start", maxWidth: "85%", display: "flex", flexDirection: "column", gap: 8 },
      h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: "#7B6652" }, "ДОПРОС ФАКТОВ · " + page),
      h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 58, 42), lineHeight: 1.05, color: "#1B1510" }, title.toUpperCase()),
    ),
    h(
      "div",
      { display: "flex", flexDirection: "column", gap: 22, flex: 1, justifyContent: "center" },
      ...bullets.map((b, i) => {
        const isLast = i === bullets.length - 1;
        return h(
          "div",
          {
            backgroundColor: isLast ? "#F2E9D8" : stickyColors[i % stickyColors.length],
            border: isLast ? "5px solid #C81E1E" : "none",
            padding: "26px 32px",
            transform: i % 2 === 0 ? "rotate(-1.5deg)" : "rotate(1.5deg)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          },
          h(
            "span",
            { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 18, color: isLast ? "#C81E1E" : "#5C4736" },
            isLast ? "РАЗГАДКА" : "ПОДОЗРЕВАЕМЫЙ " + String.fromCharCode(1040 + i),
          ),
          h(
            "div",
            {
              fontFamily: "Bad Script",
              fontSize: 38,
              lineHeight: 1.25,
              color: "#1B1510",
            },
            b,
          ),
        );
      }),
    ),
  );
}

// ============================================================================
// 14. BOARDING-PASS - Билет и штампы
// ============================================================================
export function renderBoardingPass(ctx: PresetRenderContext): VNode {
  const { slide, index, total, kind } = ctx;
  const page = pad2(index + 1);
  const title = cleanText(slide.title, "Твоя карусель застряла на полпути?");
  const sub = cleanText(slide.subtitle);
  const photo = resolvePhoto(ctx, 0);
  const photo2 = resolvePhoto(ctx, 1);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(slide);
    return rootFrame(
      ctx,
      "#122B4A",
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "66px 64px", justifyContent: "space-between", alignItems: "center" },
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "center", gap: 10 },
          h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, letterSpacing: "0.14em", color: "#93B4D4" }, "ОТОРВИ КОРЕШОК"),
          h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 54, 40), color: "#FFFFFF", textAlign: "center" }, title.toUpperCase()),
        ),
        // Посадочный корешок
        h(
          "div",
          {
            width: "86%",
            backgroundColor: "#F4EDE1",
            borderRadius: 28,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          },
          h(
            "div",
            {
              backgroundColor: "#C81E2B",
              padding: "24px 36px",
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              color: "#FFFFFF",
            },
            h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 36, letterSpacing: "0.06em" }, "BOARDING PASS"),
            h("span", { fontFamily: "IBM Plex Mono", fontSize: 20 }, "КОРЕШОК · xReels."),
          ),
          h(
            "div",
            { padding: "44px 42px", display: "flex", flexDirection: "column", alignItems: "center", gap: 24 },
            h("span", { fontFamily: "IBM Plex Mono", fontSize: 22, letterSpacing: "0.12em", color: "#6E655A" }, "НАПИШИ В КОММЕНТАРИЯХ"),
            h(
              "div",
              {
                width: "100%",
                border: "3px dashed #B8AD9E",
                borderRadius: 18,
                padding: "32px 24px",
                display: "flex",
                justifyContent: "center",
              },
              h(
                "span",
                {
                  fontFamily: "Roboto Condensed",
                  fontWeight: 700,
                  fontSize: keyword.length > 6 ? 96 : 154,
                  lineHeight: 1,
                  color: "#C81E2B",
                  letterSpacing: "0.06em",
                },
                keyword,
              ),
            ),
            h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 26, color: "#122B4A", textAlign: "center" }, instruction),
            h(
              "div",
              {
                width: "100%",
                display: "flex",
                flexDirection: "row",
                justifyContent: "space-between",
                borderTop: "2px dashed #C2B8AA",
                paddingTop: 22,
                fontFamily: "IBM Plex Mono",
              },
              h("div", { display: "flex", flexDirection: "column" }, h("span", { fontSize: 16, color: "#7B7267" }, "РЕЙС"), h("span", { fontSize: 28, fontWeight: 700, color: "#122B4A" }, "XR 014")),
              h("div", { display: "flex", flexDirection: "column" }, h("span", { fontSize: 16, color: "#7B7267" }, "ВЫХОД"), h("span", { fontSize: 28, fontWeight: 700, color: "#C81E2B" }, keyword)),
              h("div", { display: "flex", flexDirection: "column" }, h("span", { fontSize: 16, color: "#7B7267" }, "МЕСТО"), h("span", { fontSize: 28, fontWeight: 700, color: "#122B4A" }, "1A")),
            ),
          ),
        ),
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 22, color: "#93B4D4" }, handleText(ctx)),
      ),
    );
  }

  if (kind === "cover") {
    return rootFrame(
      ctx,
      "#122B4A",
      h(
        "div",
        { flex: 1, padding: "48px 46px", display: "flex" },
        h(
          "div",
          {
            flex: 1,
            backgroundColor: "#F4EDE1",
            borderRadius: 28,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          },
          // Красная шапка талона
          h(
            "div",
            {
              backgroundColor: "#C81E2B",
              padding: "28px 40px",
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              color: "#FFFFFF",
            },
            h(
              "div",
              { display: "flex", flexDirection: "column", gap: 4 },
              h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 40, letterSpacing: "0.05em" }, "BOARDING PASS"),
              h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: "rgba(255,255,255,0.85)" }, "ПОСАДОЧНЫЙ ТАЛОН · xReels."),
            ),
            h("span", { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 26 }, "14A"),
          ),
          // Блок БЫЛО -> СТАЛО
          h(
            "div",
            {
              padding: "30px 40px 24px",
              borderBottom: "3px dashed #C2B8AA",
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            },
            h(
              "div",
              { display: "flex", flexDirection: "column" },
              h("span", { fontFamily: "IBM Plex Mono", fontSize: 17, color: "#7B7267" }, "ОТКУДА"),
              h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 66, color: "#122B4A" }, "БЫЛО"),
            ),
            h("span", { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 36, color: "#C81E2B" }, "---->"),
            h(
              "div",
              { display: "flex", flexDirection: "column", alignItems: "flex-end" },
              h("span", { fontFamily: "IBM Plex Mono", fontSize: 17, color: "#7B7267" }, "КУДА"),
              h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 66, color: "#C81E2B" }, "СТАЛО"),
            ),
          ),
          // Главный контент: заголовок слева + фото справа
          h(
            "div",
            { flex: 1, padding: "36px 40px", display: "flex", flexDirection: "row", gap: 28, alignItems: "center" },
            h(
              "div",
              { flex: 1, display: "flex", flexDirection: "column", gap: 18 },
              h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: "#7B7267" }, "НАПРАВЛЕНИЕ · ХУК"),
              accentWords(
                title,
                {
                  fontFamily: "Roboto Condensed",
                  fontWeight: 700,
                  fontSize: titleSize(title, 58, 40),
                  lineHeight: 1.06,
                  color: "#122B4A",
                },
                { color: "#C81E2B" },
                true,
              ),
              sub ? h("div", { fontFamily: "Inter", fontSize: 25, lineHeight: 1.4, color: "#3A3A3A" }, sub) : null,
            ),
            photo
              ? h(
                  "div",
                  {
                    width: 260,
                    height: 320,
                    backgroundColor: "#FFFFFF",
                    padding: 12,
                    border: "2px solid #D5CBBD",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    flexShrink: 0,
                  },
                  imgEl(photo, { width: 236, height: 260, objectFit: "cover" }),
                  h("span", { fontFamily: "IBM Plex Mono", fontSize: 15, color: "#7B7267", textAlign: "center" }, "PHOTO · " + page),
                )
              : null,
          ),
          // Нижняя строка метаданных + штрихкод
          h(
            "div",
            {
              padding: "24px 40px 30px",
              borderTop: "3px dashed #C2B8AA",
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              fontFamily: "IBM Plex Mono",
            },
            h("div", { display: "flex", flexDirection: "column" }, h("span", { fontSize: 16, color: "#7B7267" }, "ПАССАЖИР"), h("span", { fontSize: 24, fontWeight: 700, color: "#122B4A" }, handleText(ctx))),
            h("div", { display: "flex", flexDirection: "column" }, h("span", { fontSize: 16, color: "#7B7267" }, "СЛАЙДЫ"), h("span", { fontSize: 24, fontWeight: 700, color: "#122B4A" }, page + " / " + pad2(total))),
            h(
              "div",
              { border: "4px solid #C81E2B", color: "#C81E2B", padding: "6px 16px", fontWeight: 700, fontSize: 20, transform: "rotate(-6deg)" },
              "ПОСАДКА",
            ),
          ),
        ),
      ),
    );
  }

  const variant = resolveContentVariant(slide, index);
  const bullets = extractSlideBullets(slide, 4);

  if (variant === 0) {
    // Страница паспорта с визовыми штампами
    const stampColors = ["#1D4ED8", "#C81E2B", "#15803D", "#7E22CE"];
    return rootFrame(
      ctx,
      "#F0E8DA",
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "54px 56px", justifyContent: "space-between" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
          h(
            "div",
            { display: "flex", flexDirection: "column", gap: 10, maxWidth: "74%" },
            h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, color: "#7B7267" }, "PASSPORT · СТРАНИЦА " + page),
            h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 62, 44), lineHeight: 1.06, color: "#122B4A" }, title.toUpperCase()),
          ),
          h(
            "div",
            { border: "4px solid #7B5B3A", borderRadius: 14, padding: "12px 18px", fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 24, color: "#7B5B3A", transform: "rotate(5deg)" },
            "VISA №" + page,
          ),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "column", gap: 24 },
          ...bullets.map((b, i) => {
            const col = stampColors[i % stampColors.length]!;
            return h(
              "div",
              {
                border: "5px solid " + col,
                borderRadius: i % 2 === 0 ? 999 : 22,
                padding: "24px 36px",
                alignSelf: i % 2 === 0 ? "flex-start" : "flex-end",
                width: "84%",
                transform: i % 2 === 0 ? "rotate(-2deg)" : "rotate(2deg)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              },
              h("span", { fontFamily: "IBM Plex Mono", fontWeight: 700, fontSize: 18, color: col }, pad2(i + 1) + " · ЭТАП МАРШРУТА"),
              h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 34, lineHeight: 1.18, color: col }, b.toUpperCase()),
            );
          }),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20, color: "#7B7267" },
          h("span", {}, "xreels.one"),
          h("span", {}, "ЛИСТАЙ ДАЛЬШЕ ->"),
        ),
      ),
    );
  }

  // Вариант 1: Разворот «БЫЛО -> СТАЛО» на тёмно-синем фоне
  const cmp = extractCompareBlock(slide);
  return rootFrame(
    ctx,
    "#122B4A",
    h(
      "div",
      { display: "flex", flexDirection: "column", flex: 1, padding: "56px 52px", justifyContent: "space-between" },
      h(
        "div",
        { display: "flex", flexDirection: "column", gap: 10 },
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, color: "#93B4D4" }, "FLIGHT XR 0" + page + " · МАРШРУТ"),
        h("div", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: titleSize(title, 60, 42), color: "#FFFFFF" }, title.toUpperCase()),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", backgroundColor: "#F4EDE1", borderRadius: 24, overflow: "hidden" },
        h(
          "div",
          { flex: 1, padding: "34px 30px", borderRight: "3px dashed #C2B8AA", display: "flex", flexDirection: "column", gap: 18 },
          h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 44, color: "#4A5A70" }, "БЫЛО"),
          photo ? imgEl(photo, { width: "100%", height: 240, objectFit: "cover" }) : null,
          h("div", { fontFamily: "Inter", fontWeight: 600, fontSize: 26, lineHeight: 1.38, color: "#2A2A2A" }, cmp ? cmp.leftItems.join(". ") : bullets[0] ?? sub),
        ),
        h(
          "div",
          { flex: 1, padding: "34px 30px", display: "flex", flexDirection: "column", gap: 18 },
          h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 44, color: "#C81E2B" }, "СТАЛО"),
          photo2 ? imgEl(photo2, { width: "100%", height: 240, objectFit: "cover" }) : null,
          h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 26, lineHeight: 1.38, color: "#122B4A" }, cmp ? cmp.rightItems.join(". ") : bullets[1] ?? "Свой ритм и финал с кодовым словом"),
        ),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
        h(
          "div",
          { backgroundColor: "#F7B928", padding: "20px 34px", borderRadius: 16, transform: "rotate(-2deg)", display: "flex", flexDirection: "column" },
          h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: "#122B4A" }, "БАГАЖНАЯ БИРКА"),
          h("span", { fontFamily: "Roboto Condensed", fontWeight: 700, fontSize: 52, color: "#122B4A" }, "x3 СОХРАНЕНИЙ"),
        ),
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 22, color: "#93B4D4" }, "xReels. · " + page),
      ),
    ),
  );
}

// ============================================================================
// 15. MESSENGER - Переписка (пузыри диалога, реакции, голосовое, градиент CTA)
// ============================================================================
function chatFrame(
  ctx: PresetRenderContext,
  headerTitle: string,
  headerSub: string,
  avatar: string | null,
  body: (VNode | string | null | undefined | false)[],
  inputText = "Сообщение",
): VNode {
  return rootFrame(
    ctx,
    "#ECE7F8",
    h(
      "div",
      {
        flex: 1,
        margin: 28,
        borderRadius: 42,
        border: "6px solid #1E1B2E",
        backgroundColor: "#F8F7FC",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      },
      // Фиолетовая шапка чата
      h(
        "div",
        {
          backgroundColor: "#7B42F6",
          padding: "24px 30px",
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          color: "#FFFFFF",
        },
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center", gap: 18 },
          h("span", { fontSize: 34, fontWeight: 700 }, "<"),
          avatar
            ? h(
                "div",
                { width: 64, height: 64, borderRadius: 32, border: "3px solid #FFFFFF", overflow: "hidden", display: "flex" },
                imgEl(avatar, { width: 64, height: 64, objectFit: "cover" }),
              )
            : h(
                "div",
                { width: 64, height: 64, borderRadius: 32, backgroundColor: "#5B25D6", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 26 },
                "XR",
              ),
          h(
            "div",
            { display: "flex", flexDirection: "column" },
            h("span", { fontWeight: 800, fontSize: 28 }, headerTitle),
            h("span", { fontSize: 20, color: "rgba(255,255,255,0.85)" }, headerSub),
          ),
        ),
        h(
          "span",
          { backgroundColor: "rgba(255,255,255,0.2)", padding: "8px 18px", borderRadius: 999, fontWeight: 700, fontSize: 19 },
          "ЧАТ · " + pad2(ctx.index + 1),
        ),
      ),
      // Поле сообщений
      h(
        "div",
        { flex: 1, padding: "30px 30px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 18 },
        ...body,
      ),
      // Нижняя строка ввода
      h(
        "div",
        {
          backgroundColor: "#FFFFFF",
          borderTop: "2px solid #E5E1F0",
          padding: "18px 26px",
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          gap: 16,
        },
        h("div", { width: 46, height: 46, borderRadius: 23, backgroundColor: "#F1EEF9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, color: "#7B42F6", fontWeight: 700 }, "+"),
        h(
          "div",
          {
            flex: 1,
            backgroundColor: "#F1EEF9",
            borderRadius: 999,
            padding: "14px 24px",
            fontSize: 24,
            color: inputText === "Сообщение" ? "#8E87A3" : "#1E1B2E",
            fontWeight: inputText === "Сообщение" ? 400 : 700,
          },
          inputText,
        ),
        h("div", { width: 52, height: 52, borderRadius: 26, backgroundColor: "#7B42F6", display: "flex", alignItems: "center", justifyContent: "center", color: "#FFFFFF", fontWeight: 800, fontSize: 24 }, ">"),
      ),
    ),
  );
}

export function renderMessenger(ctx: PresetRenderContext): VNode {
  const { slide, index, total, kind } = ctx;
  const title = cleanText(slide.title, "Почему твою карусель листают, но не пишут?");
  const sub = cleanText(slide.subtitle);
  const label = cleanText(ctx.label, "ВОПРОС ДНЯ").toUpperCase();
  const photo = resolvePhoto(ctx, 0);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(slide);
    return chatFrame(
      ctx,
      "xReels.",
      "в сети",
      photo,
      [
        h("div", { alignSelf: "center", backgroundColor: "#E5E0F5", padding: "8px 22px", borderRadius: 999, fontSize: 20, color: "#5E5675", fontWeight: 600 }, "Финал переписки"),
        h(
          "div",
          { alignSelf: "flex-end", backgroundColor: "#7B42F6", color: "#FFFFFF", padding: "22px 30px", borderRadius: 28, fontSize: 30, fontWeight: 700 },
          "Напиши в комментариях",
        ),
        h(
          "div",
          {
            alignSelf: "flex-end",
            width: "88%",
            backgroundImage: "linear-gradient(135deg, #FF3B9A 0%, #8B3DFF 100%)",
            borderRadius: 34,
            padding: "46px 38px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 18,
            color: "#FFFFFF",
          },
          h("span", { fontSize: 24, fontWeight: 700, color: "rgba(255,255,255,0.9)" }, "кодовое слово"),
          h("div", { fontFamily: "Inter", fontWeight: 800, fontSize: keyword.length > 6 ? 98 : 158, lineHeight: 1, letterSpacing: "0.04em" }, keyword),
          h("div", { fontSize: 27, lineHeight: 1.35, textAlign: "center", fontWeight: 600 }, instruction),
        ),
        h(
          "div",
          { alignSelf: "flex-start", backgroundColor: "#FFFFFF", border: "2px solid #E5E1F0", padding: "18px 28px", borderRadius: 26, fontSize: 26, fontWeight: 600, color: "#1E1B2E" },
          "Жду твоё «" + keyword + "» в комментариях!",
        ),
      ],
      keyword + "|",
    );
  }

  if (kind === "cover") {
    return chatFrame(
      ctx,
      "xReels.",
      "в сети",
      photo,
      [
        h("div", { alignSelf: "center", backgroundColor: "#E5E0F5", padding: "8px 22px", borderRadius: 999, fontSize: 20, color: "#5E5675", fontWeight: 600 }, "Сегодня"),
        h(
          "div",
          {
            alignSelf: "flex-start",
            maxWidth: "78%",
            backgroundColor: "#FFFFFF",
            border: "2px solid #E5E1F0",
            borderRadius: 28,
            padding: "26px 30px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          },
          h("div", { fontSize: 28, lineHeight: 1.38, color: "#1E1B2E", fontWeight: 600 }, "Привет! Разбираем главную ошибку, из-за которой карусели пролистывают."),
          h("span", { fontSize: 18, color: "#8E87A3", alignSelf: "flex-end" }, "12:40"),
        ),
        h(
          "div",
          {
            alignSelf: "flex-end",
            width: "84%",
            backgroundColor: "#7B42F6",
            borderRadius: 32,
            padding: "36px 36px",
            display: "flex",
            flexDirection: "column",
            gap: 18,
            color: "#FFFFFF",
          },
          h("span", { fontSize: 20, fontWeight: 800, letterSpacing: "0.08em", color: "rgba(255,255,255,0.8)" }, label),
          accentWords(
            title,
            { fontFamily: "Inter", fontWeight: 800, fontSize: titleSize(title, 54, 38), lineHeight: 1.14, color: "#FFFFFF" },
            { color: "#FFE24A" },
          ),
          sub ? h("div", { fontSize: 25, lineHeight: 1.38, color: "rgba(255,255,255,0.9)" }, sub) : null,
          h("span", { fontSize: 18, color: "rgba(255,255,255,0.75)", alignSelf: "flex-end" }, "12:41 ✓✓"),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
          h("span", { backgroundColor: "#FFE24A", color: "#1E1B2E", padding: "10px 24px", borderRadius: 999, fontWeight: 800, fontSize: 24, transform: "rotate(-3deg)" }, "листай ->"),
          h("span", { backgroundColor: "#FFFFFF", border: "2px solid #E5E1F0", padding: "8px 20px", borderRadius: 999, fontWeight: 700, fontSize: 22, color: "#1E1B2E" }, "128 · 64 · 41"),
        ),
      ],
    );
  }

  const variant = resolveContentVariant(slide, index);
  const bullets = extractSlideBullets(slide, 3);

  if (variant === 0) {
    return chatFrame(
      ctx,
      "Клиент",
      "был(а) недавно",
      photo,
      [
        h("div", { alignSelf: "center", backgroundColor: "#E5E0F5", padding: "8px 22px", borderRadius: 999, fontSize: 20, color: "#5E5675", fontWeight: 600 }, "Диалог · " + pad2(index + 1) + "/" + pad2(total)),
        h(
          "div",
          { alignSelf: "flex-start", maxWidth: "82%", backgroundColor: "#FFFFFF", border: "2px solid #E5E1F0", borderRadius: 26, padding: "24px 28px", display: "flex", flexDirection: "column", gap: 8 },
          h("span", { fontSize: 19, fontWeight: 700, color: "#7B42F6" }, "Вопрос"),
          h("div", { fontSize: 29, fontWeight: 700, lineHeight: 1.32, color: "#1E1B2E" }, title),
        ),
        ...bullets.map((b, i) =>
          h(
            "div",
            {
              alignSelf: "flex-end",
              maxWidth: "84%",
              backgroundColor: i === 1 ? "#FFF4B2" : "#7B42F6",
              border: i === 1 ? "2px solid #E5C84B" : "none",
              color: i === 1 ? "#1E1B2E" : "#FFFFFF",
              borderRadius: 26,
              padding: "22px 28px",
              fontSize: 27,
              fontWeight: 700,
              lineHeight: 1.34,
            },
            (i + 1) + ". " + b,
          ),
        ),
      ],
    );
  }

  // Вариант 1: Голосовое с волной + жёлтая расшифровка + вывод
  return chatFrame(
    ctx,
    "xReels.",
    "голосовое сообщение",
    photo,
    [
      h("div", { alignSelf: "center", backgroundColor: "#E5E0F5", padding: "8px 22px", borderRadius: 999, fontSize: 20, color: "#5E5675", fontWeight: 600 }, "Сегодня · голосовое"),
      // Пузырь голосового сообщения с волной
      h(
        "div",
        {
          alignSelf: "flex-end",
          width: "86%",
          backgroundColor: "#7B42F6",
          borderRadius: 30,
          padding: "24px 28px",
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          gap: 18,
          color: "#FFFFFF",
        },
        h("div", { width: 58, height: 58, borderRadius: 29, backgroundColor: "#FFFFFF", color: "#7B42F6", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 26, flexShrink: 0 }, "▶"),
        h(
          "div",
          { flex: 1, display: "flex", flexDirection: "row", alignItems: "center", gap: 6, height: 50 },
          ...[16, 30, 44, 24, 48, 36, 20, 42, 32, 46, 26, 38, 22, 40, 28, 18].map((bh) =>
            h("div", { flex: 1, height: bh, borderRadius: 4, backgroundColor: "#FFFFFF" }),
          ),
        ),
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 22, fontWeight: 700 }, "0:42"),
      ),
      // Жёлтая расшифровка
      h(
        "div",
        {
          alignSelf: "flex-start",
          width: "88%",
          backgroundColor: "#FFF5B8",
          border: "3px dashed #D4B43B",
          borderRadius: 26,
          padding: "26px 30px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        },
        h("span", { fontSize: 19, fontWeight: 700, color: "#8C6F00" }, "расшифровка"),
        h("div", { fontSize: 31, fontWeight: 800, lineHeight: 1.28, color: "#1E1B2E" }, title),
        sub ? h("div", { fontSize: 25, lineHeight: 1.38, color: "#3A331C" }, sub) : null,
      ),
      // Ответный пузырь с результатом
      h(
        "div",
        {
          alignSelf: "flex-end",
          width: "84%",
          backgroundColor: "#7B42F6",
          borderRadius: 28,
          padding: "26px 30px",
          color: "#FFFFFF",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        },
        h("div", { fontSize: 26, lineHeight: 1.35, fontWeight: 600 }, bullets[0] ?? "После смены ритма сохранения выросли, а в комментариях появились заявки."),
        h(
          "div",
          { display: "flex", flexDirection: "row", gap: 14 },
          h("span", { backgroundColor: "rgba(255,255,255,0.2)", padding: "8px 18px", borderRadius: 14, fontWeight: 800, fontSize: 24 }, "x2 сохранений"),
          h("span", { backgroundColor: "rgba(255,255,255,0.2)", padding: "8px 18px", borderRadius: 14, fontWeight: 800, fontSize: 24 }, "+37 комментов"),
        ),
      ),
    ],
  );
}

// ============================================================================
// 16. RPG-HERO - Карточка героя (RPG, уровень, шкалы, квест, награда OKI)
// ============================================================================
export function renderRpgHero(ctx: PresetRenderContext): VNode {
  const { slide, index, total, kind } = ctx;
  const page = pad2(index + 1);
  const title = cleanText(slide.title, "Прокачай карусель до легендарной");
  const sub = cleanText(slide.subtitle);
  const label = cleanText(ctx.label, "КВЕСТ · XREELS").toUpperCase();
  const photo = resolvePhoto(ctx, 0);

  if (kind === "cta") {
    const { keyword, instruction } = extractCtaKeyword(slide);
    return rootFrame(
      ctx,
      "#180A36",
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "68px 64px", justifyContent: "space-between", alignItems: "center" },
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "center", gap: 16 },
          h("span", { fontFamily: "IBM Plex Mono", fontSize: 21, letterSpacing: "0.14em", color: "#B89EF0" }, "НАГРАДА КВЕСТА · XREELS."),
          h(
            "div",
            {
              backgroundImage: "linear-gradient(90deg, #F59E0B 0%, #FDE047 100%)",
              color: "#1B0D38",
              padding: "10px 34px",
              borderRadius: 14,
              fontFamily: "Russo One",
              fontSize: 30,
              letterSpacing: "0.08em",
            },
            "LEGENDARY",
          ),
        ),
        // Золотой сундук / рамка награды с кодовым словом
        h(
          "div",
          {
            width: "86%",
            border: "5px solid #F2B830",
            borderRadius: 34,
            backgroundImage: "linear-gradient(180deg, rgba(242,184,48,0.22) 0%, rgba(44,18,92,0.92) 100%)",
            padding: "64px 40px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 24,
          },
          h("span", { fontFamily: "IBM Plex Mono", fontSize: 22, color: "#FDE047", letterSpacing: "0.12em" }, "ЛУТ ОТКРЫТ · +500 XP"),
          h(
            "div",
            {
              fontFamily: "Russo One",
              fontSize: keyword.length > 6 ? 96 : 158,
              lineHeight: 1,
              color: "#FFFFFF",
              letterSpacing: "0.08em",
            },
            keyword,
          ),
          h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 30, color: "#E8DCFF", textAlign: "center" }, instruction),
        ),
        // Шкала опыта MAX
        h(
          "div",
          { width: "100%", display: "flex", flexDirection: "column", gap: 12 },
          h(
            "div",
            { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20, color: "#F2B830" },
            h("span", {}, "ОПЫТ"),
            h("span", {}, "MAX"),
          ),
          h(
            "div",
            { width: "100%", height: 22, borderRadius: 11, backgroundColor: "#2C1856", border: "2px solid #F2B830", overflow: "hidden", display: "flex" },
            h("div", { width: "100%", height: "100%", backgroundImage: "linear-gradient(90deg, #F59E0B 0%, #FDE047 100%)" }),
          ),
          h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, color: "#9C84D6", textAlign: "center", marginTop: 8 }, handleText(ctx)),
        ),
      ),
    );
  }

  if (kind === "cover") {
    return rootFrame(
      ctx,
      "#180A36",
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "54px 52px", justifyContent: "space-between" },
        h(
          "div",
          { display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" },
          h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, letterSpacing: "0.14em", color: "#B89EF0" }, label),
          accentWords(
            title,
            {
              fontFamily: "Russo One",
              fontSize: titleSize(title, 56, 38),
              lineHeight: 1.15,
              color: "#FFFFFF",
              justifyContent: "center",
            },
            { color: "#C084FC" },
          ),
        ),
        // Золотая RPG-карточка героя
        h(
          "div",
          {
            border: "4px solid #F2B830",
            borderRadius: 30,
            backgroundColor: "#23114A",
            padding: "32px 32px",
            display: "flex",
            flexDirection: "column",
            gap: 26,
          },
          h(
            "div",
            { display: "flex", flexDirection: "row", gap: 28, alignItems: "center" },
            h(
              "div",
              { width: 290, height: 360, borderRadius: 20, border: "3px solid #F2B830", overflow: "hidden", display: "flex", flexShrink: 0, backgroundColor: "#14082C" },
              photo ? imgEl(photo, { width: 290, height: 360, objectFit: "cover" }) : null,
            ),
            h(
              "div",
              { flex: 1, display: "flex", flexDirection: "column", gap: 16 },
              h(
                "div",
                { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
                h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: "#B89EF0" }, "КАРТОЧКА ГЕРОЯ"),
                h("span", { backgroundColor: "#F2B830", color: "#180A36", padding: "4px 14px", borderRadius: 8, fontWeight: 800, fontSize: 18 }, "EPIC"),
              ),
              h("div", { fontFamily: "Russo One", fontSize: 38, color: "#FFFFFF" }, handleText(ctx)),
              h("span", { fontSize: 20, color: "#C4B5FD" }, "класс: эксперт · карусели · LVL 7"),
              ...[
                { name: "Опыт", val: "1840 / 2200", pct: "84%", col: "#F59E0B" },
                { name: "Хук", val: "72", pct: "72%", col: "#A855F7" },
                { name: "Ритм", val: "84", pct: "84%", col: "#34D399" },
              ].map((st) =>
                h(
                  "div",
                  { display: "flex", flexDirection: "column", gap: 6 },
                  h(
                    "div",
                    { display: "flex", flexDirection: "row", justifyContent: "space-between", fontSize: 19, color: "#E9D5FF", fontWeight: 600 },
                    h("span", {}, st.name),
                    h("span", {}, st.val),
                  ),
                  h(
                    "div",
                    { width: "100%", height: 14, borderRadius: 7, backgroundColor: "#14082C", overflow: "hidden", display: "flex" },
                    h("div", { width: st.pct, height: "100%", backgroundColor: st.col }),
                  ),
                ),
              ),
            ),
          ),
          sub ? h("div", { fontSize: 24, lineHeight: 1.4, color: "#D8CCF5" }, sub) : null,
          h(
            "div",
            { display: "flex", flexDirection: "row", gap: 14 },
            ...["хук", "фото", "ритм", "финал"].map((slot) =>
              h(
                "div",
                {
                  flex: 1,
                  border: "2px solid rgba(242,184,48,0.5)",
                  borderRadius: 16,
                  backgroundColor: "#180A36",
                  padding: "16px 10px",
                  textAlign: "center",
                  fontFamily: "IBM Plex Mono",
                  fontSize: 20,
                  color: "#FDE047",
                  fontWeight: 700,
                },
                slot,
              ),
            ),
          ),
        ),
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 22, color: "#F2B830", textAlign: "center" }, "начать квест ->"),
      ),
    );
  }

  const variant = resolveContentVariant(slide, index);
  const bullets = extractSlideBullets(slide, 4);

  if (variant === 0) {
    // Характеристики и шкалы навыков
    const scores = [88, 76, 82, 94];
    const barCols = ["#F59E0B", "#A855F7", "#34D399", "#F43F5E"];
    return rootFrame(
      ctx,
      "#180A36",
      h(
        "div",
        { display: "flex", flexDirection: "column", flex: 1, padding: "56px 54px", justifyContent: "space-between" },
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
          h(
            "div",
            { display: "flex", flexDirection: "column", gap: 10, maxWidth: "78%" },
            h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, color: "#F2B830" }, "ХАРАКТЕРИСТИКИ · LVL " + (index + 6)),
            h("div", { fontFamily: "Russo One", fontSize: titleSize(title, 50, 36), lineHeight: 1.15, color: "#FFFFFF" }, title),
          ),
          h("span", { backgroundColor: "#F2B830", color: "#180A36", padding: "8px 18px", borderRadius: 10, fontWeight: 800, fontSize: 20 }, "RARE"),
        ),
        h(
          "div",
          {
            border: "3px solid #F2B830",
            borderRadius: 28,
            backgroundColor: "#23114A",
            padding: "32px 32px",
            display: "flex",
            flexDirection: "column",
            gap: 24,
          },
          ...bullets.map((b, i) => {
            const sc = scores[i % scores.length]!;
            const col = barCols[i % barCols.length]!;
            return h(
              "div",
              { display: "flex", flexDirection: "column", gap: 10 },
              h(
                "div",
                { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 16 },
                h("div", { fontSize: 27, fontWeight: 700, color: "#FFFFFF", flex: 1 }, pad2(i + 1) + " · " + b),
                h("span", { fontFamily: "Russo One", fontSize: 30, color: col }, String(sc)),
              ),
              h(
                "div",
                { width: "100%", height: 18, borderRadius: 9, backgroundColor: "#14082C", overflow: "hidden", display: "flex" },
                h("div", { width: sc + "%", height: "100%", backgroundColor: col }),
              ),
            );
          }),
        ),
        h(
          "div",
          { display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: "IBM Plex Mono", fontSize: 20, color: "#B89EF0" },
          h("span", {}, "xReels. · " + page + "/" + pad2(total)),
          h("span", { color: "#F2B830" }, "+18 XP ->"),
        ),
      ),
    );
  }

  // Вариант 1: Карта квеста (этапы)
  const stages = bullets.slice(0, 3);
  const stageLabels = ["ЭТАП 01 · ПРОЙДЕН", "ЭТАП 02 · СЕЙЧАС", "ЭТАП 03 · ВПЕРЕДИ"];
  const stageCols = ["#34D399", "#A855F7", "#F2B830"];
  return rootFrame(
    ctx,
    "#180A36",
    h(
      "div",
      { display: "flex", flexDirection: "column", flex: 1, padding: "56px 54px", justifyContent: "space-between" },
      h(
        "div",
        { display: "flex", flexDirection: "column", gap: 10 },
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, color: "#F2B830" }, "КАРТА КВЕСТА · " + stages.length + " ЭТАПА"),
        h("div", { fontFamily: "Russo One", fontSize: titleSize(title, 52, 38), lineHeight: 1.14, color: "#FFFFFF" }, title),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column", gap: 24 },
        ...stages.map((st, i) => {
          const col = stageCols[i % stageCols.length]!;
          return h(
            "div",
            {
              border: "3px solid " + col,
              borderRadius: 24,
              backgroundColor: "#23114A",
              padding: "28px 30px",
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 24,
            },
            h(
              "div",
              {
                width: 72,
                height: 72,
                borderRadius: 36,
                border: "3px solid " + col,
                backgroundColor: "#14082C",
                color: col,
                fontFamily: "Russo One",
                fontSize: 30,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              },
              pad2(i + 1),
            ),
            h(
              "div",
              { display: "flex", flexDirection: "column", gap: 8, flex: 1 },
              h("span", { fontFamily: "IBM Plex Mono", fontSize: 18, color: col }, stageLabels[i % stageLabels.length]),
              h("div", { fontSize: 29, fontWeight: 700, lineHeight: 1.3, color: "#FFFFFF" }, st),
            ),
          );
        }),
      ),
      h(
        "div",
        {
          border: "3px solid #F2B830",
          borderRadius: 20,
          backgroundColor: "#23114A",
          padding: "20px 28px",
          display: "flex",
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        },
        h("span", { fontFamily: "IBM Plex Mono", fontSize: 20, color: "#FDE047" }, "ЛУТ КВЕСТА · ФИНАЛ"),
        h("span", { backgroundColor: "#F2B830", color: "#180A36", padding: "8px 20px", borderRadius: 12, fontFamily: "Russo One", fontSize: 24 }, "+500 XP"),
      ),
    ),
  );
}
