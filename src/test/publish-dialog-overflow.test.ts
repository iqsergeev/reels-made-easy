import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Окно «Куда опубликовать» не должно выходить за экран телефона (баг: «Пробный», «Найти» и «Выбрать»
 * уезжали за правый край). Настоящую вёрстку меряет Chrome на стенде e2e/publish-dialog.
 * Без playwright и Chrome (например, в CI) браузерная часть пропускается, статическая работает всегда.
 */
const root = path.resolve(__dirname, "../..");
const chromePath = process.env["CHROME_PATH"] || "/usr/bin/google-chrome";
const playwrightModule = process.env["PLAYWRIGHT_MODULE"] || "playwright";

describe("«Куда опубликовать»: защита от выхода за экран (статически)", () => {
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");

  it("колонка окна не раздувается длинным содержимым (minmax(0,1fr))", () => {
    expect(read("src/components/ui/dialog.tsx")).toContain("grid-cols-[minmax(0,1fr)]");
  });

  it("ширина окна считается от экрана, а прокрутка внутри окна только вертикальная", () => {
    const src = read("src/components/cabinet/PublishTargetsDialog.tsx");
    expect(src).toContain("w-[min(calc(100vw-1.5rem),420px)]");
    expect(src).toContain("overflow-x-hidden");
    expect(src).toContain("overflow-y-auto");
    expect(src).toContain("max-h-[calc(100dvh-1.5rem)]");
  });

  it("карточки режима: одна колонка на узком экране, строка поиска сжимается", () => {
    expect(read("src/components/cabinet/InstagramReelsModePicker.tsx")).toContain(
      "auto-fit,minmax(min(100%,10.5rem),1fr)",
    );
    const music = read("src/components/cabinet/InstagramMusicPicker.tsx");
    expect(music).toContain("min-w-0 flex-1 text-[14px]");
    expect(music).toContain("truncate");
  });

  it("зум отключён в meta viewport", () => {
    const root_ = read("src/routes/__root.tsx");
    expect(root_).toContain("maximum-scale=1");
    expect(root_).toContain("user-scalable=no");
  });
});

type Browser = {
  newContext: (
    o: object,
  ) => Promise<{ newPage: () => Promise<unknown>; close: () => Promise<void> }>;
  close: () => Promise<void>;
};

let browser: Browser | null = null;
let server: { close: () => Promise<void>; resolvedUrls: { local: string[] } | null } | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let lib: any = null;

const canRun = existsSync(chromePath);

describe.skipIf(!canRun)(
  "«Куда опубликовать»: нет горизонтального выхода за экран (Chrome)",
  () => {
    beforeAll(async () => {
      try {
        const pw = await import(/* @vite-ignore */ playwrightModule);
        const { createServer } = await import("vite");
        lib = await import(/* @vite-ignore */ path.join(root, "e2e/publish-dialog/measure.mjs"));
        server = await createServer({
          configFile: path.join(root, "e2e/publish-dialog/vite.config.ts"),
          server: { port: 0 },
          logLevel: "silent",
        });
        await (server as unknown as { listen: () => Promise<unknown> }).listen();
        browser = await pw.chromium.launch({ executablePath: chromePath });
      } catch {
        browser = null; // нет playwright - браузерные проверки пропускаются
      }
    }, 60_000);

    afterAll(async () => {
      await browser?.close();
      await server?.close();
    });

    for (const size of [
      [375, 812],
      [430, 932],
    ] as const) {
      it(`${size[0]}x${size[1]}: окно целиком на экране во всех вариантах`, async (ctx) => {
        if (!browser) return ctx.skip();
        const base = (server?.resolvedUrls?.local[0] ?? "").replace(/\/$/, "");
        for (const query of lib.SCENARIOS as string[]) {
          const context = await browser.newContext({
            viewport: { width: size[0], height: size[1] },
            isMobile: true,
            hasTouch: true,
          });
          const page = await context.newPage();
          const m = await lib.measure(page, base, query, size);
          await context.close();
          expect(lib.isOk(m), `${query}: ${JSON.stringify(m)}`).toBe(true);
        }
      }, 60_000);
    }
  },
);
