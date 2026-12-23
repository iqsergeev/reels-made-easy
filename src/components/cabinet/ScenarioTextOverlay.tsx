import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  SCENARIO_BOX_PADDING,
  SCENARIO_LINE_HEIGHT_RATIO,
  layoutScenarioPreview,
} from "@/lib/scenario-overlay-layout";
import {
  plateColor,
  plateTextColor,
  plateX,
  resolveTextStyle,
  textGlow,
  type TextAlign,
  type TextStyle,
} from "@/lib/text-style";

/**
 * Текстовый оверлей сценарных роликов в «Цехе».
 * Координаты в долях кадра 1080×1920 - те же, что у рендера воркера.
 */
export function ScenarioTextOverlay({
  paragraphs,
  textStyle,
}: {
  paragraphs: string[];
  /** Фон и выравнивание из «Цеха»; нет - прежний вид (плотная плашка у левого края колонки). */
  textStyle?: Partial<TextStyle> | null | undefined;
}) {
  const style = resolveTextStyle(textStyle, "scenario");
  const align: TextAlign = style.align;
  // Перенос и высота считаются как у воркера; по горизонтали плашки ставим сами (по центру воркер пока не умеет).
  const placed = layoutScenarioPreview(paragraphs.filter(Boolean), {
    align: align === "right" ? "right" : "left",
  });
  if (!placed) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ containerType: "size" }}
      data-testid="workshop-scenario-overlay"
      data-overlay-align={align}
      data-text-bg={style.background}
    >
      {placed.blocks.map((block, i) => (
        <div
          key={i}
          className="absolute box-border font-semibold"
          style={{
            top: `${(block.y / FRAME_HEIGHT) * 100}%`,
            left: `${((align === "center" ? plateX(block.w, "center") : block.x) / FRAME_WIDTH) * 100}%`,
            color: plateTextColor(style.background),
            backgroundColor: plateColor(style.background),
            width: `${(block.w / FRAME_WIDTH) * 100}%`,
            // Высота - не меньше расчётной, но текст не обрезаем (1.305): строки переносятся по словам.
            minHeight: `${(block.h / FRAME_HEIGHT) * 100}%`,
            padding: `${(SCENARIO_BOX_PADDING / FRAME_WIDTH) * 100}cqw`,
            fontSize: `${(placed.fontsize / FRAME_WIDTH) * 100}cqw`,
            lineHeight: SCENARIO_LINE_HEIGHT_RATIO,
            textAlign: align,
            // Белая обводка букв, как в рендере (borderw 3 на 1080 px).
            textShadow: textGlow(style.background, "scenario"),
          }}
        >
          {block.lines.map((line, j) => (
            <div key={j} className="min-w-0">
              {line}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
