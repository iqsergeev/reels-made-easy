import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const base = process.argv[2] || "http://127.0.0.1:5211";
const out = "/opt/cursor/artifacts";
mkdirSync(out, { recursive: true });

const shots = [
  { file: "formats-buttons-light-desktop.png", url: `${base}/?view=formats&theme=light`, width: 1280, height: 900 },
  { file: "formats-buttons-dark-desktop.png", url: `${base}/?view=formats&theme=dark`, width: 1280, height: 900 },
  { file: "formats-buttons-mobile.png", url: `${base}/?view=formats&theme=light`, width: 390, height: 844 },
  { file: "expert-video-light-desktop.png", url: `${base}/?view=expert&theme=light`, width: 1280, height: 1100 },
  { file: "expert-video-dark-desktop.png", url: `${base}/?view=expert&theme=dark`, width: 1280, height: 1100 },
  { file: "expert-video-mobile.png", url: `${base}/?view=expert&theme=light`, width: 390, height: 844 },
];

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--disable-gpu"],
});

for (const shot of shots) {
  const page = await browser.newPage({ viewport: { width: shot.width, height: shot.height }, deviceScaleFactor: 2 });
  await page.goto(shot.url, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${shot.file}`, fullPage: true });
  await page.close();
}

await browser.close();
console.log("saved", shots.map((s) => s.file).join(", "));
