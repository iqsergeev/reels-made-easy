/**
 * Рендер слоя графики, выезжающих титров и пословных субтитров на heygen-com/hyperframes (Apache-2.0).
 *
 * Генерирует самодостаточный HTML/CSS/JS без внешних CDN-запросов и рендерит прозрачный WebM (VP9 + alpha)
 * для последующего композитинга в FFmpeg поверх аватара/подложки клиента.
 */

import { execFile } from "node:child_process";
import { access, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatCaptionWord(word, textCase) {
  if (textCase === "upper") return word.toUpperCase();
  if (textCase === "lower") return word.toLowerCase();
  return word;
}

/** Ищет установленный бинарник hyperframes. */
export async function resolveHyperframesBin() {
  const candidates = [
    process.env.HYPERFRAMES_BIN,
    "hyperframes",
    join(homedir(), ".local", "bin", "hyperframes"),
    "/usr/local/bin/hyperframes",
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      if (bin.includes("/")) {
        await access(bin);
      }
      const { stdout } = await execute(bin, ["--version"], { timeout: 10_000 });
      return { available: true, bin, version: stdout.trim() };
    } catch {
      // пробуем следующий путь
    }
  }
  return { available: false, bin: null, version: null };
}

/**
 * Генерирует детерминированный HTML-проект HyperFrames с прозрачным фоном:
 * - выезжающие заголовки/плашки (overlays)
 * - пословные субтитры с подсветкой активного слова и защитой safe zone / лица (captionY)
 */
export function buildHyperframesHtml({ template, timeline, captionY }) {
  const { w, h, fps } = template.canvas;
  const duration = Math.max(0.5, Number(timeline.durationSec) || 1);
  const cap = template.captions;
  const safeLeftPx = Math.round((cap.safe_zone.left_pct / 100) * w);
  const safeRightPx = Math.round((cap.safe_zone.right_pct / 100) * w);
  const safeTopPx = Math.round((cap.safe_zone.top_pct / 100) * h);
  const safeBottomPx = Math.round((cap.safe_zone.bottom_pct / 100) * h);
  const maxCaptionWidth = Math.max(320, w - safeLeftPx - safeRightPx);

  const clampedCaptionY = Math.max(
    safeTopPx + 80,
    Math.min(h - safeBottomPx - 140, Math.round(captionY ?? (cap.position.y_pct / 100) * h)),
  );

  const strokePx = Math.max(0, Number(cap.colors.stroke_px ?? 6));
  const strokeColor = cap.colors.stroke ?? "#000000";
  const textShadow = strokePx > 0
    ? [
        `0 0 ${strokePx * 1.4}px ${strokeColor}`,
        `${strokePx}px 0 0 ${strokeColor}`,
        `-${strokePx}px 0 0 ${strokeColor}`,
        `0 ${strokePx}px 0 ${strokeColor}`,
        `0 -${strokePx}px 0 ${strokeColor}`,
        `0 ${Math.round(strokePx * 1.5)}px ${Math.round(strokePx * 2.5)}px rgba(0,0,0,0.65)`,
      ].join(", ")
    : "0 6px 18px rgba(0,0,0,0.65)";

  const overlayDom = timeline.overlays
    .filter((o) => o.text || o.type === "progress_bar")
    .map((o, idx) => {
      const leftPx = Math.round((o.x_pct / 100) * w);
      const topPx = Math.max(safeTopPx, Math.round((o.y_pct / 100) * h));
      if (o.type === "progress_bar") {
        return `<div id="ov-${idx}" class="clip overlay-progress" data-start="${o.start}" data-duration="${Math.max(0.2, o.end - o.start).toFixed(3)}" data-track-index="1" style="left:${safeLeftPx}px;top:${safeTopPx}px;width:${maxCaptionWidth}px;"><div class="overlay-progress-fill" id="ov-fill-${idx}"></div></div>`;
      }
      return `<div id="ov-${idx}" class="clip overlay-card" data-start="${o.start}" data-duration="${Math.max(0.2, o.end - o.start).toFixed(3)}" data-track-index="1" style="left:${leftPx}px;top:${topPx}px;max-width:${maxCaptionWidth}px;background:${o.bg_color};color:${o.text_color};font-size:${o.font_size_px}px;">${escapeHtml(o.text)}</div>`;
    })
    .join("\n      ");

  const captionGroupsData = timeline.captionGroups.map((g) => ({
    start: g.start,
    end: g.end,
    words: g.words.map((wordObj) => ({
      text: formatCaptionWord(wordObj.word, cap.font.case),
      start: wordObj.start,
      end: wordObj.end,
    })),
  }));

  const overlaysData = timeline.overlays
    .filter((o) => o.text || o.type === "progress_bar")
    .map((o, idx) => ({
      id: `ov-${idx}`,
      fillId: `ov-fill-${idx}`,
      type: o.type,
      start: o.start,
      end: o.end,
      animation: o.animation,
    }));

  const inMs = Math.max(60, Number(cap.animation.in_ms ?? 140));

  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${w}, height=${h}" />
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body {
        width: ${w}px;
        height: ${h}px;
        overflow: hidden;
        background: transparent;
      }
      #root {
        width: ${w}px;
        height: ${h}px;
        position: relative;
        background: transparent;
        font-family: "${escapeHtml(cap.font.family)}", "Noto Sans", "DejaVu Sans", sans-serif;
      }
      .overlay-card {
        position: absolute;
        padding: 20px 34px;
        border-radius: 20px;
        font-weight: 800;
        line-height: 1.15;
        letter-spacing: -0.01em;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
        border: 2px solid rgba(255, 255, 255, 0.14);
        opacity: 0;
        will-change: transform, opacity;
      }
      .overlay-progress {
        position: absolute;
        height: 10px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.22);
        overflow: hidden;
      }
      .overlay-progress-fill {
        height: 100%;
        width: 0%;
        background: ${cap.colors.active};
      }
      #caption-wrap {
        position: absolute;
        left: ${safeLeftPx}px;
        width: ${maxCaptionWidth}px;
        top: ${clampedCaptionY}px;
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        align-items: center;
        gap: 14px 18px;
        text-align: center;
        opacity: 0;
        will-change: transform, opacity;
      }
      .cap-word {
        display: inline-block;
        font-size: ${cap.font.size_px}px;
        font-weight: ${cap.font.weight};
        line-height: 1.08;
        color: ${cap.colors.base};
        text-shadow: ${textShadow};
        padding: 4px 10px;
        border-radius: 14px;
        transition: none;
      }
      .cap-word.active {
        color: ${cap.colors.active};
        transform: scale(1.09);
      }
    </style>
  </head>
  <body>
    <div
      id="root"
      data-composition-id="main"
      data-start="0"
      data-duration="${duration.toFixed(3)}"
      data-width="${w}"
      data-height="${h}"
      data-fps="${fps}"
    >
      ${overlayDom}
      <div id="caption-wrap" class="clip" data-start="0" data-duration="${duration.toFixed(3)}" data-track-index="2"></div>
    </div>
    <script>
      const OVERLAYS = ${JSON.stringify(overlaysData)};
      const CAPTION_GROUPS = ${JSON.stringify(captionGroupsData)};
      const CAP_IN_SEC = ${(inMs / 1000).toFixed(3)};
      const CAP_ANIM = ${JSON.stringify(cap.animation.in)};
      const CAP_HIGHLIGHT = ${JSON.stringify(cap.animation.highlight)};
      const TOTAL_DURATION = ${duration.toFixed(3)};

      const capWrap = document.getElementById("caption-wrap");
      let renderedGroupIdx = -1;

      function easeOutCubic(x) {
        const c = Math.max(0, Math.min(1, x));
        return 1 - Math.pow(1 - c, 3);
      }

      function applyOverlay(ov, t) {
        const el = document.getElementById(ov.id);
        if (!el) return;
        if (ov.type === "progress_bar") {
          const fill = document.getElementById(ov.fillId);
          const pct = Math.max(0, Math.min(1, (t - ov.start) / Math.max(0.05, ov.end - ov.start)));
          el.style.opacity = t >= ov.start && t <= ov.end ? "1" : "0";
          if (fill) fill.style.width = (pct * 100).toFixed(2) + "%";
          return;
        }
        if (t < ov.start || t > ov.end) {
          el.style.opacity = "0";
          return;
        }
        const enterP = easeOutCubic((t - ov.start) / 0.24);
        const exitP = ov.end - t < 0.18 ? easeOutCubic((ov.end - t) / 0.18) : 1;
        const alpha = Math.min(enterP, exitP);
        el.style.opacity = alpha.toFixed(3);
        if (ov.animation === "slide_in_left") {
          el.style.transform = "translateX(" + (-120 * (1 - enterP)).toFixed(2) + "px)";
        } else if (ov.animation === "slide_in_right") {
          el.style.transform = "translateX(" + (120 * (1 - enterP)).toFixed(2) + "px)";
        } else if (ov.animation === "slide_up_pop") {
          const y = 36 * (1 - enterP);
          const sc = 0.92 + 0.08 * enterP;
          el.style.transform = "translateY(" + y.toFixed(2) + "px) scale(" + sc.toFixed(3) + ")";
        } else if (ov.animation === "pop") {
          const sc = 0.84 + 0.16 * enterP;
          el.style.transform = "scale(" + sc.toFixed(3) + ")";
        } else {
          el.style.transform = "none";
        }
      }

      function applyCaptions(t) {
        let activeIdx = -1;
        for (let i = 0; i < CAPTION_GROUPS.length; i++) {
          const g = CAPTION_GROUPS[i];
          if (t >= g.start - 0.03 && t <= g.end + 0.06) {
            activeIdx = i;
            break;
          }
        }
        if (activeIdx === -1) {
          capWrap.style.opacity = "0";
          return;
        }
        const group = CAPTION_GROUPS[activeIdx];
        if (renderedGroupIdx !== activeIdx) {
          capWrap.innerHTML = "";
          group.words.forEach((w, idx) => {
            const span = document.createElement("span");
            span.className = "cap-word";
            span.dataset.widx = String(idx);
            span.textContent = w.text;
            capWrap.appendChild(span);
          });
          renderedGroupIdx = activeIdx;
        }
        const enterP = easeOutCubic((t - group.start) / CAP_IN_SEC);
        capWrap.style.opacity = enterP.toFixed(3);
        if (CAP_ANIM === "slide_up_pop") {
          const y = 26 * (1 - enterP);
          const sc = 0.92 + 0.08 * enterP;
          capWrap.style.transform = "translateY(" + y.toFixed(2) + "px) scale(" + sc.toFixed(3) + ")";
        } else if (CAP_ANIM === "pop") {
          const sc = 0.86 + 0.14 * enterP;
          capWrap.style.transform = "scale(" + sc.toFixed(3) + ")";
        } else {
          capWrap.style.transform = "none";
        }
        const spans = capWrap.querySelectorAll(".cap-word");
        spans.forEach((span, idx) => {
          const w = group.words[idx];
          const isActive = CAP_HIGHLIGHT !== "none" && t >= w.start && t <= w.end + 0.04;
          span.classList.toggle("active", isActive);
        });
      }

      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = {
        seek(t) {
          const sec = Math.max(0, Math.min(TOTAL_DURATION, Number(t) || 0));
          for (const ov of OVERLAYS) applyOverlay(ov, sec);
          applyCaptions(sec);
        },
        duration() {
          return TOTAL_DURATION;
        },
      };
      window.__timelines["main"].seek(0);
    </script>
  </body>
</html>
`;
}

/**
 * Рендерит HTML-композицию в прозрачный видеослой (.webm с альфа-каналом VP9) через HyperFrames CLI.
 */
export async function renderHyperframesOverlay({
  template,
  timeline,
  captionY,
  workDir,
  format = "webm",
  workers = 1,
}) {
  const hf = await resolveHyperframesBin();
  if (!hf.available) {
    throw new Error("HyperFrames CLI is not installed in this worker environment.");
  }

  const projectDir = join(workDir, "hf-overlay");
  await mkdir(projectDir, { recursive: true });
  const html = buildHyperframesHtml({ template, timeline, captionY });
  await writeFile(join(projectDir, "index.html"), html, "utf8");

  const ext = format === "mov" ? "mov" : "webm";
  const overlayPath = join(workDir, `overlay.${ext}`);
  const started = Date.now();

  await execute(
    hf.bin,
    [
      "render",
      projectDir,
      "--format", format,
      "--fps", String(template.canvas.fps),
      "--workers", String(workers),
      "--no-browser-gpu",
      "--quiet",
      "-o", overlayPath,
    ],
    {
      timeout: 5 * 60_000,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, HYPERFRAMES_RENDER_LOCK: "off" },
    },
  );

  return {
    overlayPath,
    format,
    version: hf.version,
    renderMs: Date.now() - started,
    frames: Math.ceil(timeline.durationSec * template.canvas.fps),
  };
}
