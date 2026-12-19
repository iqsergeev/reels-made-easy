/**
 * 8 курируемых пресетов серверного рендера каруселей (1080x1350 и 1080x1080).
 * Строго без фиолетового и жёлтого. Только локальные кириллические шрифты:
 * Inter (400/600/700/800), PT Serif (400/700), Roboto Condensed (700).
 */
import type { CarouselPresetId, CarouselSlide } from "./carousel";
import { sanitizeDashes } from "./hook-text";

export type PresetAspect = "4:5" | "1:1";
export type PresetSlideKind = "cover" | "content" | "cta";

export type VNode = {
  type: string;
  props: Record<string, unknown>;
};

function h(
  type: string,
  style: Record<string, unknown>,
  ...children: (VNode | string | null | undefined | false)[]
): VNode {
  const flat = children.filter((c): c is VNode | string => c !== null && c !== undefined && c !== false);
  const finalStyle = type === "div" ? { boxSizing: "border-box", ...style } : style;
  return {
    type,
    props: {
      style: finalStyle,
      children: flat.length === 0 ? undefined : flat.length === 1 ? flat[0] : flat,
    },
  };
}

export type PresetRenderContext = {
  preset: CarouselPresetId;
  slide: CarouselSlide;
  index: number;
  total: number;
  label: string;
  aspect: PresetAspect;
  kind: PresetSlideKind;
  width: number;
  height: number;
  resolvedBg: string | null;
};

type BodyBlock = { kind: "bullet"; marker: string; text: string } | { kind: "paragraph"; text: string };

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseBlocks(raw: string): BodyBlock[] {
  const clean = sanitizeDashes(raw).trim();
  if (!clean) return [];
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: BodyBlock[] = [];
  for (const line of lines) {
    const m = line.match(/^(?:[-•*]|(\d+)[.)])\s+(.+)$/);
    if (m) {
      out.push({ kind: "bullet", marker: m[1] ? m[1] + "." : "•", text: m[2]!.trim() });
    } else {
      out.push({ kind: "paragraph", text: line });
    }
  }
  return out;
}

function titleSize(text: string, baseCover: number, baseContent: number, kind: PresetSlideKind, aspect: PresetAspect): number {
  const scale = aspect === "1:1" ? 0.86 : 1;
  const base = kind === "cover" ? baseCover : baseContent;
  const len = text.length;
  let factor = 1;
  if (len > 75) factor = 0.72;
  else if (len > 52) factor = 0.82;
  else if (len > 34) factor = 0.92;
  return Math.round(base * factor * scale);
}

function bodySize(text: string, count: number, aspect: PresetAspect): number {
  const scale = aspect === "1:1" ? 0.9 : 1;
  let base = 32;
  if (text.length > 220 || count >= 5) base = 26;
  else if (text.length > 140 || count >= 4) base = 28;
  else if (text.length > 90) base = 30;
  return Math.round(base * scale);
}

function cleanText(ctx: PresetRenderContext) {
  const title = sanitizeDashes(ctx.slide.title).trim();
  const label = sanitizeDashes(ctx.label).trim().toUpperCase() || "XREELS";
  const cta = sanitizeDashes(ctx.slide.cta).trim();
  const rawUser = sanitizeDashes(ctx.slide.username).trim();
  const username = rawUser ? (rawUser.startsWith("@") ? rawUser : "@" + rawUser) : "";
  const blocks = parseBlocks(ctx.slide.subtitle);
  const slideNum = pad2(ctx.index + 1);
  const totalNum = pad2(Math.max(ctx.total, ctx.index + 1));
  return { title, label, cta, username, blocks, slideNum, totalNum };
}

function photoImg(src: string, width: number, height: number): VNode {
  return {
    type: "img",
    props: {
      src,
      width,
      height,
      style: {
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        objectFit: "cover",
      },
    },
  };
}

/* 1. ЖУРНАЛ (editorial) */
function renderEditorial(ctx: PresetRenderContext): VNode {
  const { width, height, kind, aspect } = ctx;
  const { title, label, cta, username, blocks, slideNum, totalNum } = cleanText(ctx);
  const paper = "#F6F1E9";
  const paper2 = "#EDE5D8";
  const ink = "#171412";
  const muted = "#5C534A";
  const accent = "#B83B28";
  const rule = "rgba(23, 20, 18, 0.18)";
  const padX = 76;
  const padY = aspect === "1:1" ? 56 : 68;
  const tSize = titleSize(title, 86, 68, kind, aspect);
  const bSize = bodySize(ctx.slide.subtitle, blocks.length, aspect);

  const header = h(
    "div",
    { display: "flex", flexDirection: "column", width: "100%", gap: 16 },
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" },
      h(
        "div",
        { display: "flex", flexDirection: "row", alignItems: "center", gap: 12 },
        h("div", { width: 10, height: 10, borderRadius: 99, backgroundColor: accent, display: "flex" }),
        h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 700, letterSpacing: "0.14em", color: ink, display: "flex" }, label),
      ),
      ctx.slide.showNumber
        ? h("div", { fontFamily: "PT Serif", fontSize: 26, fontWeight: 700, color: muted, display: "flex" }, slideNum + " / " + totalNum)
        : null,
    ),
    h("div", { width: "100%", height: 1.5, backgroundColor: rule, display: "flex" }),
  );

  const footer = h(
    "div",
    { display: "flex", flexDirection: "column", width: "100%", gap: 18 },
    h("div", { width: "100%", height: 1.5, backgroundColor: rule, display: "flex" }),
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" },
      h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 600, color: muted, display: "flex" }, username || "xReels."),
      h("div", { fontFamily: "Inter", fontSize: 21, fontWeight: 600, letterSpacing: "0.08em", color: accent, display: "flex" }, kind === "cta" ? "СОХРАНИТЬ" : "ЛИСТАЙ ->"),
    ),
  );

  const renderBody = () =>
    blocks.length > 0
      ? h(
          "div",
          { display: "flex", flexDirection: "column", gap: 16, marginTop: 28, width: "100%" },
          ...blocks.map((b, idx) =>
            b.kind === "bullet"
              ? h(
                  "div",
                  {
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 16,
                    paddingTop: idx > 0 ? 14 : 0,
                    borderTop: idx > 0 ? "1px solid " + rule : "none",
                  },
                  h("div", { fontFamily: "PT Serif", fontSize: bSize, fontWeight: 700, color: accent, flexShrink: 0, display: "flex" }, b.marker === "•" ? "-" : b.marker),
                  h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.44, color: muted, display: "flex", flex: 1 }, b.text),
                )
              : h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.48, color: muted, display: "flex" }, b.text),
          ),
        )
      : null;

  const main =
    kind === "cta"
      ? h(
          "div",
          {
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            flex: 1,
            width: "100%",
            padding: "48px 44px",
            border: "2px solid " + ink,
            borderRadius: 6,
            backgroundColor: "rgba(255,255,255,0.45)",
            marginTop: 28,
            marginBottom: 28,
          },
          h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 700, letterSpacing: "0.18em", color: accent, marginBottom: 24, display: "flex" }, "ИТОГ ВЫПУСКА"),
          h("div", { fontFamily: "PT Serif", fontSize: tSize, fontWeight: 700, lineHeight: 1.12, color: ink, textAlign: "center", display: "flex" }, title),
          blocks.length > 0
            ? h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.45, color: muted, textAlign: "center", marginTop: 24, display: "flex" }, blocks.map((b) => b.text).join(" "))
            : null,
          cta
            ? h("div", { marginTop: 40, backgroundColor: ink, color: paper, fontFamily: "Inter", fontSize: 26, fontWeight: 700, padding: "20px 44px", borderRadius: 999, display: "flex" }, cta)
            : null,
        )
      : h(
          "div",
          {
            display: "flex",
            flexDirection: "column",
            justifyContent: kind === "cover" ? "center" : "flex-start",
            flex: 1,
            width: "100%",
            paddingTop: kind === "cover" ? 24 : 44,
            paddingBottom: 24,
          },
          kind === "cover" ? h("div", { width: 72, height: 5, backgroundColor: accent, marginBottom: 32, display: "flex" }) : null,
          h("div", { fontFamily: "PT Serif", fontSize: tSize, fontWeight: 700, lineHeight: 1.08, letterSpacing: "-0.015em", color: ink, display: "flex" }, title),
          renderBody(),
          kind === "cover" && cta
            ? h("div", { display: "flex", marginTop: 40 }, h("div", { backgroundColor: accent, color: "#FFFFFF", fontFamily: "Inter", fontSize: 24, fontWeight: 700, padding: "16px 32px", borderRadius: 4, display: "flex" }, cta))
            : null,
        );

  return h(
    "div",
    {
      width,
      height,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: padY + "px " + padX + "px",
      backgroundImage: "linear-gradient(160deg, " + paper + " 0%, " + paper2 + " 100%)",
      color: ink,
      position: "relative",
      overflow: "hidden",
    },
    header,
    main,
    footer,
  );
}

/* 2. ШВЕЙЦАРСКАЯ СЕТКА (swiss) */
function renderSwiss(ctx: PresetRenderContext): VNode {
  const { width, height, kind, aspect } = ctx;
  const { title, label, cta, username, blocks, slideNum, totalNum } = cleanText(ctx);
  const bg = "#F5F5F3";
  const ink = "#0B0B0C";
  const muted = "#4B4B52";
  const red = "#DC2626";
  const line = "rgba(11, 11, 12, 0.16)";
  const padX = 68;
  const padY = aspect === "1:1" ? 52 : 62;
  const tSize = titleSize(title, 86, 68, kind, aspect);
  const bSize = bodySize(ctx.slide.subtitle, blocks.length, aspect);

  const topGrid = h(
    "div",
    { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", paddingBottom: 22, borderBottom: "2px solid " + ink },
    h(
      "div",
      { display: "flex", flexDirection: "row", alignItems: "center", gap: 14 },
      h("div", { width: 18, height: 18, backgroundColor: red, display: "flex" }),
      h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 800, letterSpacing: "0.08em", color: ink, display: "flex" }, label),
    ),
    ctx.slide.showNumber
      ? h("div", { fontFamily: "Inter", fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em", color: red, display: "flex" }, slideNum + "/" + totalNum)
      : null,
  );

  const middle =
    kind === "cta"
      ? h(
          "div",
          { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, width: "100%", gap: 28, paddingTop: 24, paddingBottom: 24 },
          h("div", { width: 96, height: 12, backgroundColor: red, display: "flex" }),
          h("div", { fontFamily: "Inter", fontSize: tSize, fontWeight: 800, lineHeight: 1.04, letterSpacing: "-0.03em", color: ink, display: "flex" }, title),
          blocks.length > 0
            ? h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 600, lineHeight: 1.4, color: muted, display: "flex" }, blocks.map((b) => b.text).join(" "))
            : null,
          cta
            ? h("div", { display: "flex", marginTop: 12 }, h("div", { backgroundColor: ink, color: "#FFFFFF", fontFamily: "Inter", fontSize: 28, fontWeight: 800, padding: "22px 44px", display: "flex" }, cta.toUpperCase()))
            : null,
        )
      : h(
          "div",
          { display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, width: "100%", paddingTop: 34, paddingBottom: 28 },
          h(
            "div",
            { display: "flex", flexDirection: "column", width: "100%", gap: 20 },
            kind === "cover"
              ? h("div", { fontFamily: "Inter", fontSize: aspect === "1:1" ? 96 : 120, fontWeight: 800, lineHeight: 0.9, letterSpacing: "-0.05em", color: red, display: "flex" }, slideNum)
              : null,
            h("div", { fontFamily: "Inter", fontSize: tSize, fontWeight: 800, lineHeight: 1.04, letterSpacing: "-0.03em", color: ink, display: "flex" }, title),
          ),
          blocks.length > 0
            ? h(
                "div",
                { display: "flex", flexDirection: "column", width: "100%", borderTop: "1.5px solid " + line, paddingTop: 26, gap: 16 },
                ...blocks.map((b, idx) =>
                  h(
                    "div",
                    { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 20 },
                    h("div", { width: 44, fontFamily: "Inter", fontSize: 22, fontWeight: 800, color: red, paddingTop: 4, flexShrink: 0, display: "flex" }, b.kind === "bullet" ? pad2(idx + 1) : "->"),
                    h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 600, lineHeight: 1.38, color: muted, display: "flex", flex: 1 }, b.text),
                  ),
                ),
              )
            : null,
        );

  const bottomGrid = h(
    "div",
    { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", paddingTop: 20, borderTop: "2px solid " + ink },
    h("div", { fontFamily: "Inter", fontSize: 21, fontWeight: 700, color: ink, display: "flex" }, username || "xReels."),
    h(
      "div",
      { display: "flex", flexDirection: "row", alignItems: "center", gap: 10 },
      h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 800, letterSpacing: "0.06em", color: ink, display: "flex" }, kind === "cta" ? "ГОТОВО" : "СЛЕДУЮЩИЙ СЛАЙД"),
      h("div", { width: 14, height: 14, backgroundColor: red, display: "flex" }),
    ),
  );

  return h(
    "div",
    {
      width,
      height,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: padY + "px " + padX + "px",
      backgroundColor: bg,
      color: ink,
      position: "relative",
      overflow: "hidden",
    },
    topGrid,
    middle,
    bottomGrid,
  );
}

/* 3. СВЕТЛЫЙ МИНИМАЛИЗМ (minimal-light) */
function renderMinimalLight(ctx: PresetRenderContext): VNode {
  const { width, height, kind, aspect } = ctx;
  const { title, label, cta, username, blocks, slideNum, totalNum } = cleanText(ctx);
  const bg = "#FAFAFA";
  const card = "#FFFFFF";
  const border = "#E5E7EB";
  const ink = "#111827";
  const muted = "#6B7280";
  const teal = "#0D9488";
  const pad = aspect === "1:1" ? 48 : 56;
  const tSize = titleSize(title, 80, 64, kind, aspect);
  const bSize = bodySize(ctx.slide.subtitle, blocks.length, aspect);
  const dotsCount = Math.min(Math.max(ctx.total, 3), 8);

  return h(
    "div",
    { width, height, display: "flex", flexDirection: "column", padding: pad, backgroundColor: bg, color: ink },
    h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        flex: 1,
        width: "100%",
        backgroundColor: card,
        border: "1.5px solid " + border,
        borderRadius: 36,
        padding: aspect === "1:1" ? "48px 54px" : "60px 62px",
      },
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" },
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center", gap: 10, padding: "10px 20px", borderRadius: 999, border: "1px solid " + border, backgroundColor: bg },
          h("div", { width: 9, height: 9, borderRadius: 99, backgroundColor: teal, display: "flex" }),
          h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 600, letterSpacing: "0.08em", color: ink, display: "flex" }, label),
        ),
        ctx.slide.showNumber
          ? h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 600, color: muted, display: "flex" }, slideNum + " / " + totalNum)
          : null,
      ),
      h(
        "div",
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: kind === "cta" ? "center" : "flex-start",
          textAlign: kind === "cta" ? "center" : "left",
          flex: 1,
          width: "100%",
          gap: 28,
        },
        h("div", { fontFamily: "Inter", fontSize: tSize, fontWeight: 700, lineHeight: 1.12, letterSpacing: "-0.025em", color: ink, textAlign: kind === "cta" ? "center" : "left", display: "flex" }, title),
        h("div", { width: 64, height: 4, borderRadius: 99, backgroundColor: teal, display: "flex" }),
        blocks.length > 0
          ? h(
              "div",
              { display: "flex", flexDirection: "column", gap: 16, width: "100%" },
              ...blocks.map((b) =>
                b.kind === "bullet"
                  ? h(
                      "div",
                      { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 16, padding: "16px 20px", borderRadius: 18, backgroundColor: bg, border: "1px solid " + border },
                      h("div", { fontFamily: "Inter", fontSize: 24, fontWeight: 700, color: teal, flexShrink: 0, display: "flex" }, b.marker),
                      h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.42, color: muted, display: "flex", flex: 1 }, b.text),
                    )
                  : h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.5, color: muted, textAlign: kind === "cta" ? "center" : "left", display: "flex" }, b.text),
              ),
            )
          : null,
        cta
          ? h("div", { marginTop: 12, backgroundColor: ink, color: "#FFFFFF", fontFamily: "Inter", fontSize: 24, fontWeight: 600, padding: "18px 38px", borderRadius: 999, display: "flex" }, cta)
          : null,
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", paddingTop: 24, borderTop: "1px solid " + border },
        h("div", { fontFamily: "Inter", fontSize: 21, fontWeight: 600, color: muted, display: "flex" }, username || "xReels."),
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center", gap: 8 },
          ...Array.from({ length: dotsCount }, (_, idx) =>
            h("div", {
              width: idx === Math.min(ctx.index, dotsCount - 1) ? 28 : 9,
              height: 9,
              borderRadius: 99,
              backgroundColor: idx === Math.min(ctx.index, dotsCount - 1) ? teal : "#D1D5DB",
              display: "flex",
            }),
          ),
        ),
      ),
    ),
  );
}

/* 4. НУАР (noir) */
function renderNoir(ctx: PresetRenderContext): VNode {
  const { width, height, kind, aspect } = ctx;
  const { title, label, cta, username, blocks, slideNum, totalNum } = cleanText(ctx);
  const bg = "#0E0E10";
  const ink = "#FFFFFF";
  const muted = "#A1A1AA";
  const crimson = "#E11D48";
  const line = "rgba(255, 255, 255, 0.12)";
  const padX = 76;
  const padY = aspect === "1:1" ? 56 : 68;
  const tSize = titleSize(title, 86, 68, kind, aspect);
  const bSize = bodySize(ctx.slide.subtitle, blocks.length, aspect);

  return h(
    "div",
    {
      width,
      height,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: padY + "px " + padX + "px",
      backgroundColor: bg,
      backgroundImage:
        "radial-gradient(circle at 86% 12%, rgba(225, 29, 72, 0.22) 0%, rgba(14, 14, 16, 0) 48%), linear-gradient(180deg, #0E0E10 0%, #16161A 100%)",
      color: ink,
      position: "relative",
      overflow: "hidden",
    },
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" },
      h(
        "div",
        { display: "flex", flexDirection: "row", alignItems: "center", gap: 12, padding: "10px 20px", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.06)", border: "1px solid " + line },
        h("div", { width: 10, height: 10, borderRadius: 99, backgroundColor: crimson, display: "flex" }),
        h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 700, letterSpacing: "0.14em", color: ink, display: "flex" }, label),
      ),
      ctx.slide.showNumber
        ? h("div", { fontFamily: "Inter", fontSize: 24, fontWeight: 700, color: muted, display: "flex" }, slideNum + " / " + totalNum)
        : null,
    ),
    h(
      "div",
      { display: "flex", flexDirection: "column", justifyContent: "center", alignItems: kind === "cta" ? "center" : "flex-start", flex: 1, width: "100%", gap: 28 },
      h("div", { width: 84, height: 6, borderRadius: 99, backgroundColor: crimson, display: "flex" }),
      h("div", { fontFamily: "Inter", fontSize: tSize, fontWeight: 800, lineHeight: 1.06, letterSpacing: "-0.03em", color: ink, textAlign: kind === "cta" ? "center" : "left", display: "flex" }, title),
      blocks.length > 0
        ? h(
            "div",
            { display: "flex", flexDirection: "column", gap: 16, width: "100%", marginTop: 6 },
            ...blocks.map((b) =>
              b.kind === "bullet"
                ? h(
                    "div",
                    { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 18, padding: "18px 24px", borderRadius: 20, backgroundColor: "rgba(255,255,255,0.045)", border: "1px solid " + line },
                    h("div", { fontFamily: "Inter", fontSize: 24, fontWeight: 800, color: crimson, flexShrink: 0, display: "flex" }, b.marker),
                    h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.42, color: "#E4E4E7", display: "flex", flex: 1 }, b.text),
                  )
                : h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.48, color: muted, textAlign: kind === "cta" ? "center" : "left", display: "flex" }, b.text),
            ),
          )
        : null,
      cta
        ? h("div", { marginTop: 14, backgroundColor: crimson, color: "#FFFFFF", fontFamily: "Inter", fontSize: 26, fontWeight: 700, padding: "20px 42px", borderRadius: 999, display: "flex" }, cta)
        : null,
    ),
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", paddingTop: 22, borderTop: "1px solid " + line },
      h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 600, color: muted, display: "flex" }, username || "xReels."),
      h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 700, letterSpacing: "0.1em", color: "#FFFFFF", display: "flex" }, kind === "cta" ? "СОХРАНИ" : "ЛИСТАЙ ->"),
    ),
  );
}

/* 5. ОКЕАН-ГРАДИЕНТ (mesh-gradient) */
function renderMeshGradient(ctx: PresetRenderContext): VNode {
  const { width, height, kind, aspect } = ctx;
  const { title, label, cta, username, blocks, slideNum, totalNum } = cleanText(ctx);
  const ink = "#FFFFFF";
  const muted = "rgba(224, 242, 254, 0.86)";
  const cyan = "#38BDF8";
  const teal = "#2DD4BF";
  const glassBg = "rgba(255, 255, 255, 0.095)";
  const glassBorder = "rgba(186, 230, 253, 0.28)";
  const pad = aspect === "1:1" ? 50 : 58;
  const tSize = titleSize(title, 80, 64, kind, aspect);
  const bSize = bodySize(ctx.slide.subtitle, blocks.length, aspect);

  return h(
    "div",
    {
      width,
      height,
      display: "flex",
      flexDirection: "column",
      padding: pad,
      backgroundColor: "#06182B",
      backgroundImage:
        "radial-gradient(circle at 18% 16%, rgba(14, 165, 233, 0.55) 0%, rgba(6, 24, 43, 0) 52%), radial-gradient(circle at 86% 82%, rgba(20, 184, 166, 0.52) 0%, rgba(6, 24, 43, 0) 55%), radial-gradient(circle at 78% 18%, rgba(2, 132, 199, 0.35) 0%, rgba(6, 24, 43, 0) 44%), linear-gradient(145deg, #051526 0%, #0A2E4D 52%, #0A4652 100%)",
      color: ink,
      position: "relative",
      overflow: "hidden",
    },
    h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        flex: 1,
        width: "100%",
        borderRadius: 40,
        backgroundColor: glassBg,
        border: "1.5px solid " + glassBorder,
        padding: aspect === "1:1" ? "46px 52px" : "58px 60px",
      },
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" },
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center", gap: 10, padding: "10px 22px", borderRadius: 999, backgroundColor: "rgba(56, 189, 248, 0.18)", border: "1px solid rgba(125, 211, 252, 0.4)" },
          h("div", { width: 9, height: 9, borderRadius: 99, backgroundColor: teal, display: "flex" }),
          h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 700, letterSpacing: "0.12em", color: "#E0F2FE", display: "flex" }, label),
        ),
        ctx.slide.showNumber
          ? h("div", { fontFamily: "Inter", fontSize: 24, fontWeight: 700, color: muted, display: "flex" }, slideNum + " / " + totalNum)
          : null,
      ),
      h(
        "div",
        { display: "flex", flexDirection: "column", justifyContent: "center", alignItems: kind === "cta" ? "center" : "flex-start", flex: 1, width: "100%", gap: 26 },
        h("div", { fontFamily: "Inter", fontSize: tSize, fontWeight: 800, lineHeight: 1.08, letterSpacing: "-0.025em", color: ink, textAlign: kind === "cta" ? "center" : "left", display: "flex" }, title),
        h("div", { width: 96, height: 5, borderRadius: 99, backgroundImage: "linear-gradient(90deg, " + cyan + " 0%, " + teal + " 100%)", display: "flex" }),
        blocks.length > 0
          ? h(
              "div",
              { display: "flex", flexDirection: "column", gap: 14, width: "100%" },
              ...blocks.map((b) =>
                b.kind === "bullet"
                  ? h(
                      "div",
                      { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 16, padding: "16px 22px", borderRadius: 20, backgroundColor: "rgba(6, 24, 43, 0.36)", border: "1px solid rgba(186, 230, 253, 0.18)" },
                      h("div", { fontFamily: "Inter", fontSize: 24, fontWeight: 800, color: teal, flexShrink: 0, display: "flex" }, b.marker),
                      h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.42, color: "#F0F9FF", display: "flex", flex: 1 }, b.text),
                    )
                  : h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.48, color: muted, textAlign: kind === "cta" ? "center" : "left", display: "flex" }, b.text),
              ),
            )
          : null,
        cta
          ? h("div", { marginTop: 10, backgroundColor: "#FFFFFF", color: "#062038", fontFamily: "Inter", fontSize: 25, fontWeight: 800, padding: "18px 40px", borderRadius: 999, display: "flex" }, cta)
          : null,
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", paddingTop: 22, borderTop: "1px solid rgba(186, 230, 253, 0.22)" },
        h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 600, color: muted, display: "flex" }, username || "xReels."),
        h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 700, color: teal, display: "flex" }, kind === "cta" ? "СОХРАНИТЬ" : "СВАЙП ->"),
      ),
    ),
  );
}

/* 6. ФОТО-ИСТОРИЯ (photo-story) */
function renderPhotoStory(ctx: PresetRenderContext): VNode {
  const { width, height, kind, aspect, resolvedBg } = ctx;
  const { title, label, cta, username, blocks, slideNum, totalNum } = cleanText(ctx);
  const ink = "#FFFFFF";
  const muted = "rgba(241, 245, 249, 0.86)";
  const copper = "#D47A52";
  const padX = 72;
  const padY = aspect === "1:1" ? 50 : 60;
  const tSize = titleSize(title, 84, 66, kind, aspect);
  const bSize = bodySize(ctx.slide.subtitle, blocks.length, aspect);
  const bars = Math.min(Math.max(ctx.total, 3), 8);

  const atmosphericBg =
    "radial-gradient(circle at 74% 22%, rgba(212, 122, 82, 0.42) 0%, rgba(15, 31, 46, 0) 44%), radial-gradient(circle at 22% 36%, rgba(45, 136, 152, 0.36) 0%, rgba(15, 31, 46, 0) 52%), linear-gradient(180deg, #132A3A 0%, #1C3B4A 38%, #0E1D28 72%, #070B10 100%)";

  return h(
    "div",
    {
      width,
      height,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: padY + "px " + padX + "px",
      backgroundColor: "#091017",
      backgroundImage: resolvedBg ? undefined : atmosphericBg,
      color: ink,
      position: "relative",
      overflow: "hidden",
    },
    resolvedBg ? photoImg(resolvedBg, width, height) : null,
    h("div", {
      position: "absolute",
      top: 0,
      left: 0,
      width,
      height,
      display: "flex",
      backgroundImage:
        "linear-gradient(180deg, rgba(6, 10, 14, 0.45) 0%, rgba(6, 10, 14, 0.08) 32%, rgba(6, 10, 14, 0.72) 64%, rgba(6, 10, 14, 0.96) 100%)",
    }),
    h(
      "div",
      { display: "flex", flexDirection: "column", width: "100%", gap: 22, position: "relative" },
      h(
        "div",
        { display: "flex", flexDirection: "row", width: "100%", gap: 10 },
        ...Array.from({ length: bars }, (_, idx) =>
          h("div", {
            flex: 1,
            height: 5,
            borderRadius: 99,
            backgroundColor: idx <= ctx.index ? "#FFFFFF" : "rgba(255, 255, 255, 0.28)",
            display: "flex",
          }),
        ),
      ),
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" },
        h(
          "div",
          { display: "flex", flexDirection: "row", alignItems: "center", gap: 12 },
          h("div", { width: 36, height: 36, borderRadius: 99, backgroundColor: copper, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Inter", fontSize: 17, fontWeight: 800, color: "#FFFFFF" }, "xR"),
          h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 600, color: "#FFFFFF", display: "flex" }, username || "xReels."),
        ),
        h(
          "div",
          { fontFamily: "Inter", fontSize: 20, fontWeight: 700, letterSpacing: "0.12em", color: "rgba(255,255,255,0.86)", padding: "8px 18px", borderRadius: 999, backgroundColor: "rgba(6, 10, 14, 0.45)", border: "1px solid rgba(255,255,255,0.2)", display: "flex" },
          ctx.slide.showNumber ? label + " · " + slideNum + "/" + totalNum : label,
        ),
      ),
    ),
    h(
      "div",
      { display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: kind === "cta" ? "center" : "flex-start", width: "100%", gap: 24, position: "relative", paddingBottom: 18 },
      h("div", { width: 64, height: 5, borderRadius: 99, backgroundColor: copper, display: "flex" }),
      h("div", { fontFamily: "PT Serif", fontSize: tSize, fontWeight: 700, lineHeight: 1.08, letterSpacing: "-0.015em", color: ink, textAlign: kind === "cta" ? "center" : "left", display: "flex" }, title),
      blocks.length > 0
        ? h(
            "div",
            { display: "flex", flexDirection: "column", gap: 14, width: "100%" },
            ...blocks.map((b) =>
              b.kind === "bullet"
                ? h(
                    "div",
                    { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: 14 },
                    h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 700, color: copper, flexShrink: 0, display: "flex" }, b.marker),
                    h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.44, color: muted, display: "flex", flex: 1 }, b.text),
                  )
                : h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 400, lineHeight: 1.46, color: muted, textAlign: kind === "cta" ? "center" : "left", display: "flex" }, b.text),
            ),
          )
        : null,
      cta
        ? h("div", { marginTop: 10, backgroundColor: "#FFFFFF", color: "#091017", fontFamily: "Inter", fontSize: 25, fontWeight: 700, padding: "18px 38px", borderRadius: 999, display: "flex" }, cta)
        : null,
    ),
  );
}

/* 7. КРУПНЫЙ ПЛАКАТ (bold-poster) */
function renderBoldPoster(ctx: PresetRenderContext): VNode {
  const { width, height, kind, aspect } = ctx;
  const { title, label, cta, username, blocks, slideNum, totalNum } = cleanText(ctx);
  const bg = "#0B0D10";
  const ink = "#FFFFFF";
  const muted = "#D4D4D8";
  const coral = "#E11D48";
  const padX = 68;
  const padY = aspect === "1:1" ? 50 : 60;
  const tSize = titleSize(title, 92, 74, kind, aspect);
  const bSize = bodySize(ctx.slide.subtitle, blocks.length, aspect);

  return h(
    "div",
    {
      width,
      height,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: padY + "px " + padX + "px",
      backgroundColor: bg,
      color: ink,
      position: "relative",
      overflow: "hidden",
    },
    h(
      "div",
      {
        position: "absolute",
        right: -12,
        top: aspect === "1:1" ? -28 : -16,
        fontFamily: "Roboto Condensed",
        fontSize: aspect === "1:1" ? 310 : 380,
        fontWeight: 700,
        lineHeight: 0.85,
        color: "rgba(255, 255, 255, 0.06)",
        display: "flex",
      },
      slideNum,
    ),
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", position: "relative" },
      h("div", { backgroundColor: coral, color: "#FFFFFF", fontFamily: "Roboto Condensed", fontSize: 28, fontWeight: 700, letterSpacing: "0.1em", padding: "10px 24px", display: "flex" }, label),
      ctx.slide.showNumber
        ? h("div", { fontFamily: "Roboto Condensed", fontSize: 34, fontWeight: 700, color: "#FFFFFF", display: "flex" }, slideNum + " / " + totalNum)
        : null,
    ),
    h(
      "div",
      { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, width: "100%", gap: 28, position: "relative" },
      h("div", { fontFamily: "Roboto Condensed", fontSize: tSize, fontWeight: 700, lineHeight: 1.0, letterSpacing: "-0.01em", color: ink, display: "flex" }, title.toUpperCase()),
      blocks.length > 0
        ? h(
            "div",
            { display: "flex", flexDirection: "column", gap: 16, width: "100%", paddingLeft: 24, borderLeft: "6px solid " + coral },
            ...blocks.map((b) =>
              h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 600, lineHeight: 1.38, color: muted, display: "flex" }, b.kind === "bullet" ? b.marker + " " + b.text : b.text),
            ),
          )
        : null,
      cta
        ? h("div", { display: "flex", marginTop: 12 }, h("div", { backgroundColor: "#FFFFFF", color: bg, fontFamily: "Inter", fontSize: 28, fontWeight: 800, padding: "20px 42px", display: "flex" }, cta.toUpperCase()))
        : null,
    ),
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", paddingTop: 22, borderTop: "4px solid " + coral, position: "relative" },
      h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 700, color: "#FFFFFF", display: "flex" }, username || "xReels."),
      h("div", { fontFamily: "Roboto Condensed", fontSize: 28, fontWeight: 700, letterSpacing: "0.08em", color: coral, display: "flex" }, kind === "cta" ? "СОХРАНИ" : "СВАЙПАЙ ->"),
    ),
  );
}

/* 8. БЕНТО-РАЗБОР (bento) */
function renderBento(ctx: PresetRenderContext): VNode {
  const { width, height, kind, aspect } = ctx;
  const { title, label, cta, username, blocks, slideNum, totalNum } = cleanText(ctx);
  const bg = "#F2F4F7";
  const card = "#FFFFFF";
  const dark = "#0F172A";
  const border = "#E2E8F0";
  const muted = "#475569";
  const emerald = "#059669";
  const emeraldSoft = "#ECFDF5";
  const red = "#DC2626";
  const redSoft = "#FEF2F2";
  const pad = aspect === "1:1" ? 40 : 48;
  const tSize = titleSize(title, 66, 56, kind, aspect);
  const bSize = bodySize(ctx.slide.subtitle, blocks.length, aspect);

  const beforeBlock = blocks.find((b) => /^до[:\s-]/i.test(b.text));
  const afterBlock = blocks.find((b) => /^после[:\s-]/i.test(b.text));
  const hasCompare = Boolean(beforeBlock && afterBlock);

  const bentoTiles: VNode =
    kind === "cta"
      ? h(
          "div",
          { display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, width: "100%", gap: 20 },
          h(
            "div",
            { display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, backgroundColor: card, border: "1.5px solid " + border, borderRadius: 28, padding: "36px 40px", gap: 18 },
            h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 700, color: emerald, letterSpacing: "0.08em", display: "flex" }, "ГЛАВНЫЙ ВЫВОД"),
            h("div", { fontFamily: "Inter", fontSize: bSize, fontWeight: 600, lineHeight: 1.45, color: dark, display: "flex" }, blocks.length > 0 ? blocks.map((b) => b.text).join(" ") : "Сохрани эту схему и примени в следующем ролике."),
          ),
          cta
            ? h(
                "div",
                { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: emerald, color: "#FFFFFF", borderRadius: 28, padding: "30px 40px" },
                h("div", { fontFamily: "Inter", fontSize: 32, fontWeight: 800, color: "#FFFFFF", display: "flex" }, cta),
                h("div", { fontFamily: "Inter", fontSize: 32, fontWeight: 800, color: "#FFFFFF", display: "flex" }, "->"),
              )
            : null,
        )
      : hasCompare && beforeBlock && afterBlock
        ? h(
            "div",
            { display: "flex", flexDirection: "row", flex: 1, width: "100%", gap: 20 },
            h(
              "div",
              { display: "flex", flexDirection: "column", justifyContent: "flex-start", gap: 28, flex: 1, backgroundColor: card, border: "1.5px solid #FECACA", borderRadius: 28, padding: "34px 32px" },
              h("div", { display: "flex", alignSelf: "flex-start", padding: "8px 18px", borderRadius: 999, backgroundColor: redSoft, color: red, fontFamily: "Inter", fontSize: 20, fontWeight: 800, letterSpacing: "0.08em" }, "ДО"),
              h("div", { fontFamily: "Inter", fontSize: Math.min(bSize, 30), fontWeight: 600, lineHeight: 1.4, color: dark, display: "flex" }, beforeBlock.text.replace(/^до[:\s-]+/i, "")),
            ),
            h(
              "div",
              { display: "flex", flexDirection: "column", justifyContent: "flex-start", gap: 28, flex: 1, backgroundColor: card, border: "1.5px solid #A7F3D0", borderRadius: 28, padding: "34px 32px" },
              h("div", { display: "flex", alignSelf: "flex-start", padding: "8px 18px", borderRadius: 999, backgroundColor: emeraldSoft, color: emerald, fontFamily: "Inter", fontSize: 20, fontWeight: 800, letterSpacing: "0.08em" }, "ПОСЛЕ"),
              h("div", { fontFamily: "Inter", fontSize: Math.min(bSize, 30), fontWeight: 600, lineHeight: 1.4, color: dark, display: "flex" }, afterBlock.text.replace(/^после[:\s-]+/i, "")),
            ),
          )
        : h(
            "div",
            { display: "flex", flexDirection: "column", flex: 1, width: "100%", gap: 16 },
            ...(blocks.length > 0
              ? blocks.slice(0, 4).map((b, idx) =>
                  h(
                    "div",
                    { display: "flex", flexDirection: "row", alignItems: "center", flex: 1, gap: 20, backgroundColor: card, border: "1.5px solid " + border, borderRadius: 24, padding: "22px 28px" },
                    h("div", { width: 48, height: 48, borderRadius: 14, backgroundColor: emeraldSoft, color: emerald, fontFamily: "Inter", fontSize: 22, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }, pad2(idx + 1)),
                    h("div", { fontFamily: "Inter", fontSize: Math.min(bSize, 29), fontWeight: 600, lineHeight: 1.38, color: dark, display: "flex", flex: 1 }, b.text),
                  ),
                )
              : [
                  h("div", { display: "flex", flex: 1, backgroundColor: card, border: "1.5px solid " + border, borderRadius: 28, padding: "32px 36px", alignItems: "center", fontFamily: "Inter", fontSize: 28, fontWeight: 600, color: muted }, "Листай дальше, чтобы увидеть все шаги разбора."),
                ]),
          );

  return h(
    "div",
    { width, height, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: pad, gap: 20, backgroundColor: bg, color: dark },
    h(
      "div",
      {
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        minHeight: aspect === "1:1" ? 370 : 460,
        backgroundColor: dark,
        color: "#FFFFFF",
        borderRadius: 32,
        padding: aspect === "1:1" ? "36px 40px" : "46px 48px",
      },
      h(
        "div",
        { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" },
        h("div", { padding: "8px 18px", borderRadius: 999, backgroundColor: "rgba(5, 150, 105, 0.22)", border: "1px solid rgba(52, 211, 153, 0.4)", color: "#6EE7B7", fontFamily: "Inter", fontSize: 20, fontWeight: 700, letterSpacing: "0.1em", display: "flex" }, label),
        ctx.slide.showNumber
          ? h("div", { fontFamily: "Inter", fontSize: 22, fontWeight: 700, color: "#94A3B8", display: "flex" }, slideNum + " / " + totalNum)
          : null,
      ),
      h("div", { fontFamily: "Inter", fontSize: tSize, fontWeight: 800, lineHeight: 1.08, letterSpacing: "-0.025em", color: "#FFFFFF", marginTop: 28, display: "flex" }, title),
    ),
    bentoTiles,
    h(
      "div",
      { display: "flex", flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%", backgroundColor: card, border: "1.5px solid " + border, borderRadius: 20, padding: "18px 28px" },
      h("div", { fontFamily: "Inter", fontSize: 21, fontWeight: 700, color: dark, display: "flex" }, username || "xReels."),
      h("div", { fontFamily: "Inter", fontSize: 20, fontWeight: 700, color: emerald, display: "flex" }, kind === "cta" ? "СОХРАНИТЬ" : "ЛИСТАЙ ->"),
    ),
  );
}

export function buildPresetSlideTree(ctx: PresetRenderContext): VNode {
  switch (ctx.preset) {
    case "editorial":
      return renderEditorial(ctx);
    case "swiss":
      return renderSwiss(ctx);
    case "minimal-light":
      return renderMinimalLight(ctx);
    case "noir":
      return renderNoir(ctx);
    case "mesh-gradient":
      return renderMeshGradient(ctx);
    case "photo-story":
      return renderPhotoStory(ctx);
    case "bold-poster":
      return renderBoldPoster(ctx);
    case "bento":
      return renderBento(ctx);
  }
}
