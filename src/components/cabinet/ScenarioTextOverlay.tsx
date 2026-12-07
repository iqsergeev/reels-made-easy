import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  SCENARIO_BOX_PADDING,
  SCENARIO_LINE_HEIGHT_RATIO,
  SCENARIO_OVERLAY_ALIGN,
  layoutScenarioPreview,
} from "@/lib/scenario-overlay-layout";

type Align = "left" | "right";

/**
 * Текстовый оверлей сценарных роликов в «Цехе».
 * Координаты в долях кадра 1080×1920 - те же, что у рендера воркера.
 */
export function ScenarioTextOverlay({
  paragraphs,
  align = SCENARIO_OVERLAY_ALIGN,
}: {
  paragraphs: string[];
  align?: Align;
}) {
  const placed = layoutScenarioPreview(paragraphs.filter(Boolean), { align });
  if (!placed) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ containerType: "size" }}
      data-testid="workshop-scenario-overlay"
      data-overlay-align={placed.align}
    >
      {placed.blocks.map((block, i) => (
        <div
          key={i}
          className="absolute box-border bg-white font-semibold text-black"
          style={{
            top: `${(block.y / FRAME_HEIGHT) * 100}%`,
            left: `${(block.x / FRAME_WIDTH) * 100}%`,
            width: `${(block.w / FRAME_WIDTH) * 100}%`,
            // Высота - не меньше расчётной, но текст не обрезаем (1.305): строки переносятся по словам.
            minHeight: `${(block.h / FRAME_HEIGHT) * 100}%`,
            padding: `${(SCENARIO_BOX_PADDING / FRAME_WIDTH) * 100}cqw`,
            fontSize: `${(placed.fontsize / FRAME_WIDTH) * 100}cqw`,
            lineHeight: SCENARIO_LINE_HEIGHT_RATIO,
            textAlign: placed.align,
            // Белая обводка букв, как в рендере (borderw 3 на 1080 px).
            textShadow: "0 0 0.12em #fff, 0 0 0.06em #fff",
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
