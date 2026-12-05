/**
 * Скриншоты и проверка, что сетка «Библиотеки» не вылезает по горизонтали.
 *   bunx vite --config e2e/library-day-groups/vite.config.ts --port 5207
 *   node e2e/library-day-groups/shots.mjs [http://localhost:5207] [--shots=dir]
 */
export const SIZES = [
  [1280, 800],
  [390, 844],
];
export const LANGS = ["ru", "en"];

export async function measure(page, base, lang, [width, height], shotPath) {
  await page.setViewportSize({ width, height });
  await page.goto(`${base}/?lang=${lang}`, { waitUntil: "networkidle" });
  await page.getByTestId("library-grid").waitFor();
  await page.waitForTimeout(300);
  if (shotPath) await page.screenshot({ path: shotPath, fullPage: true });
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out = [];
    const inScrollX = (el) => {
      let n = el;
      while (n && n !== document.body) {
        const s = getComputedStyle(n);
        if ((s.overflowX === "auto" || s.overflowX === "scroll") && n.scrollWidth > n.clientWidth + 0.5)
          return true;
        n = n.parentElement;
      }
      return false;
    };
    for (const el of document.querySelectorAll("body *")) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.right > vw + 0.5 || b.left < -0.5) {
        if (inScrollX(el)) continue;
        out.push({
          tag: el.tagName,
          cls: String(el.className).slice(0, 80),
          text: (el.textContent || "").trim().slice(0, 40),
          left: Math.round(b.left),
          right: Math.round(b.right),
        });
      }
    }
    const headings = [...document.querySelectorAll('[data-testid="library-day-group"] h2')].map(
      (h) => h.textContent,
    );
    return {
      vw,
      docScrollW: document.documentElement.scrollWidth,
      bodyScrollW: document.body.scrollWidth,
      overflowing: out.slice(0, 10),
      headings,
    };
  });
}

export function isOk(m, lang) {
  const expected =
    lang === "en"
      ? ["Today", "Yesterday", "December 3", "December 1", "December 4, 2025"]
      : ["Сегодня", "Вчера", "3 декабря", "1 декабря", "4 декабря 2025"];
  const headingsOk = JSON.stringify(m.headings) === JSON.stringify(expected);
  return (
    headingsOk &&
    m.docScrollW <= m.vw &&
    m.bodyScrollW <= m.vw &&
    m.overflowing.length === 0
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { createRequire } = await import("node:module");
  const require = createRequire("/workspace/e2e/package.json");
  const { chromium } = require("playwright");
  const base = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:5207";
  const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  });
  let bad = 0;
  for (const size of SIZES) {
    for (const lang of LANGS) {
      const ctx = await browser.newContext({
        viewport: { width: size[0], height: size[1] },
        deviceScaleFactor: 2,
        isMobile: size[0] < 700,
        hasTouch: size[0] < 700,
        locale: lang === "en" ? "en-US" : "ru-RU",
        timezoneId: "Europe/Moscow",
      });
      const page = await ctx.newPage();
      const file = shots ? `${shots}/library-${lang}-${size[0]}.png` : undefined;
      const m = await measure(page, base, lang, size, file);
      const ok = isOk(m, lang);
      if (!ok) bad++;
      console.log(ok ? "OK  " : "FAIL", `${size[0]}x${size[1]}`, lang, ok ? m.headings.join(" | ") : JSON.stringify(m));
      await ctx.close();
    }
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
}
