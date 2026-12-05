/**
 * Скриншоты карточек хуков: десктоп 1280 и мобилка 390.
 * Стенд: bunx vite --config /workspace/hooks-shots/vite.config.ts --port 5299
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const base = process.argv.find((a) => a.startsWith("http")) ?? "http://127.0.0.1:5299";
const outDir = process.argv.find((a) => a.startsWith("--shots="))?.slice(8) ?? "/workspace/hooks-shots";

const sizes = [
  { name: "desktop-1280", width: 1280, height: 800, mobile: false },
  { name: "mobile-390", width: 390, height: 844, mobile: true },
];

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
});

let bad = 0;
for (const size of sizes) {
  const ctx = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: 2,
    isMobile: size.mobile,
    hasTouch: size.mobile,
  });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByTestId("hook-cards-page").waitFor();
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const overflowing = [...document.querySelectorAll("[data-testid=hook-card], [data-testid=hook-row], [data-testid=hook-stat]")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.right > doc.clientWidth + 1;
    }).length;
    return {
      scrollW: doc.scrollWidth,
      vw: doc.clientWidth,
      overflowing,
    };
  });
  const ok = metrics.scrollW <= metrics.vw && metrics.overflowing === 0;
  if (!ok) bad += 1;
  const file = path.join(outDir, `${size.name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log(ok ? "OK  " : "FAIL", size.name, file, metrics);
  await ctx.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
