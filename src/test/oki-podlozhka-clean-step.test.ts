import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/components/cabinet/OkiPodlozhkaFlow.tsx", "utf8");
const flow = src.slice(src.indexOf("export function OkiPodlozhkaFlow("));

describe("чистый шаг сценарного комплекта в OKI", () => {
  it("не показывает старые блоки ручного варианта и дубль кнопки", () => {
    expect(flow).not.toContain("Примеры текста для ручного варианта");
    expect(flow).not.toContain("Так будет выглядеть");
    expect(flow).not.toContain("HookModeSwitch");
    expect(flow).not.toContain('data-testid="oki-podlozhka-build"');
    expect(flow).not.toContain("oki-podlozhka-prepare");
    expect(flow).toContain("Сценарный комплект прямо в чате");
    expect(flow).toContain("Создать видео");
  });
  it("не висит вечно на «Сохраняю подложку...»: есть таймаут и повтор", () => {
    expect(flow).toContain("oki-podlozhka-retry");
    expect(flow).toContain("45000");
  });
});
