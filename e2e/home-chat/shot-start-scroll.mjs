import path from "node:path";
import { createServer } from "vite";
import { chromium } from "/workspace/xreels-fun/node_modules/playwright/index.mjs";
const server = await createServer({ configFile: path.resolve("e2e/home-chat/vite.config.ts"), server: { host: "127.0.0.1", port: 5232 } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--disable-gpu", "--no-zygote"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "ru" });
  const page = await ctx.newPage();
  await page.goto(base + "?scene=start&theme=light&lang=ru");
  await page.waitForSelector('[data-testid="assistant-focused-start"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/shots/start.png" });
  const feed = page.locator('[data-testid="assistant-feed"]');
  const m = await feed.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, hasTpl: !!document.querySelector('[data-testid="hub-gallery-neural"]') }));
  console.log("metrics", JSON.stringify(m));
  const steps = [];
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(60); steps.push(await feed.evaluate((el) => Math.round(el.scrollTop))); }
  console.log("down", steps.join(","));
  await feed.evaluate((el) => { el.scrollTop = 0; });
  await page.waitForTimeout(300);
  const neural = await page.locator('[data-testid="hub-gallery-neural"]').count();
  if (neural) { await feed.evaluate((el) => { const t = document.querySelector('[data-testid="hub-gallery-neural"]'); el.scrollTop = t.offsetTop - 140; }); }
  else await feed.evaluate((el) => { el.scrollTop = el.clientHeight * 0.8; });
  await page.waitForTimeout(800);
  await page.screenshot({ path: "/tmp/shots/scrolled.png" });
  console.log("compact", await page.locator('[data-testid="oki-compact-header-face"]').count());
} finally { await browser.close(); await server.close(); }
