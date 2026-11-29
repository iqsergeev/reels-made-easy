/**
 * Меряет окно «Куда опубликовать» в настоящем браузере: нет ли горизонтального выхода за экран.
 * Использование (стенд должен быть запущен: bunx vite --config e2e/publish-dialog/vite.config.ts --port 5199):
 *   node e2e/publish-dialog/measure.mjs [http://localhost:5199] [--shots=dir]
 * Нужен playwright и Chrome (CHROME_PATH, по умолчанию /usr/bin/google-chrome).
 */
export const WIDTHS = [
  [320, 640],
  [375, 812],
  [390, 844],
  [430, 932],
  [1280, 800],
];
export const SCENARIOS = [
  "accounts=multi",
  "accounts=single",
  "accounts=multi&children=1",
  "accounts=multi&lang=en",
];

/** Открывает окно, разворачивает музыку и возвращает всё, что выходит за видимую ширину. */
export async function measure(page, base, query, [width, height], shotPath) {
  await page.setViewportSize({ width, height });
  await page.goto(`${base}/?${query}`, { waitUntil: "networkidle" });
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  // Музыка: раскрыть список трендов и показать поле поиска.
  await dialog.locator("section button").first().click();
  await dialog.getByRole("list").first().waitFor();
  await page.waitForTimeout(400);
  if (shotPath) await page.screenshot({ path: shotPath });
  // Вертикально окно прокручивается само: кнопка «Опубликовать» достижима и целиком на экране.
  const cta = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    const scrolls = d.scrollHeight > d.clientHeight;
    d.scrollTop = d.scrollHeight;
    // Главная кнопка - последняя на всю ширину (после неё в разметке идёт только крестик).
    const buttons = [...d.querySelectorAll("button.w-full")];
    const last = buttons[buttons.length - 1].getBoundingClientRect();
    return {
      scrolls,
      ctaVisible:
        last.top >= 0 &&
        last.bottom <= window.innerHeight &&
        last.right <= document.documentElement.clientWidth,
      dialogFitsHeight: d.getBoundingClientRect().height <= window.innerHeight,
    };
  });
  const m = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const d = document.querySelector('[role="dialog"]');
    const r = d.getBoundingClientRect();
    const out = [];
    for (const el of d.querySelectorAll("*")) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.right > vw + 0.5 || b.left < -0.5)
        out.push({
          tag: el.tagName,
          cls: String(el.className).slice(0, 60),
          text: (el.textContent || "").slice(0, 30),
          left: Math.round(b.left),
          right: Math.round(b.right),
        });
    }
    return {
      vw,
      dialogLeft: Math.round(r.left),
      dialogRight: Math.round(r.right),
      dialogScrollW: d.scrollWidth,
      dialogClientW: d.clientWidth,
      docScrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body.scrollWidth,
      overflowing: out.slice(0, 8),
    };
  });
  return { ...m, ...cta };
}

export function isOk(m) {
  return (
    m.dialogLeft >= 0 &&
    m.dialogRight <= m.vw &&
    m.dialogScrollW <= m.dialogClientW &&
    m.docScrollW <= m.vw &&
    m.overflowing.length === 0 &&
    m.ctaVisible &&
    m.dialogFitsHeight
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { chromium } = await import("playwright");
  const base = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:5199";
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  });
  let bad = 0;
  for (const size of WIDTHS) {
    for (const q of SCENARIOS) {
      const ctx = await browser.newContext({
        viewport: { width: size[0], height: size[1] },
        deviceScaleFactor: 2,
        isMobile: size[0] < 700,
        hasTouch: size[0] < 700,
      });
      const page = await ctx.newPage();
      const file = shots
        ? `${shots}/publish-${size[0]}x${size[1]}-${q.replace(/[^a-z0-9]+/gi, "_")}.png`
        : undefined;
      const m = await measure(page, base, q, size, file);
      const ok = isOk(m);
      if (!ok) bad++;
      console.log(ok ? "OK  " : "FAIL", `${size[0]}x${size[1]}`, q, ok ? "" : JSON.stringify(m));
      await ctx.close();
    }
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
}
