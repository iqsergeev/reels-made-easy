// Run from project root: node e2e/teleprompter/measure.mjs
// Optional: CHROME_PATH for local Chromium; SHOTS_DIR for an existing screenshot directory.
import assert from "node:assert/strict";
import path from "node:path";
import { createServer } from "vite";
import { chromium } from "playwright";

const server = await createServer({
  configFile: path.resolve("e2e/teleprompter/vite.config.ts"),
  server: { host: "127.0.0.1", port: 5198 },
});
let browser;
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    ...(process.env["CHROME_PATH"] ? { executablePath: process.env["CHROME_PATH"] } : {}),
    args: ["--disable-gpu", "--no-zygote"],
  });
  for (const [width, height, theme, lang] of [
    [390, 844, "dark", "ru"],
    [1280, 800, "dark", "ru"],
    [1024, 800, "light", "ru"],
    [390, 844, "light", "ru"],
    [320, 740, "light", "en"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      locale: lang,
      hasTouch: width < 600,
      isMobile: width < 600,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await context.route("**/*", (route) => {
      const req = route.request();
      if (!req.url().startsWith(url) || req.method() !== "GET") {
        requests.push(req.method() + " " + req.url());
        return route.abort();
      }
      return route.continue();
    });
    let cameraRequested = 0;
    await page.exposeFunction("fixtureCameraRequested", () => {
      cameraRequested += 1;
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", {
        value: {
          getUserMedia: async () => {
            await window.fixtureCameraRequested();
            throw new DOMException("fixture denies camera", "NotAllowedError");
          },
        },
      });
    });
    const ru = lang === "ru";
    const shoot = async (name) => {
      if (process.env["SHOTS_DIR"])
        await page.screenshot({
          path: path.resolve(process.env["SHOTS_DIR"], name + "-" + width + "-" + theme + ".png"),
          animations: "disabled",
        });
    };
    const checkWidth = async () => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const overflow = await page
        .locator("button,[role=dialog],textarea")
        .evaluateAll((els) =>
          els
            .filter((e) => e.scrollWidth > e.clientWidth + 1)
            .map((e) => [e.tagName, e.textContent?.slice(0, 20), e.scrollWidth, e.clientWidth]),
        );
      assert.deepEqual(overflow, []);
    };
    const button = (name) => page.getByRole("button", { name, exact: true });
    const base = url + "?lang=" + lang + "&theme=" + theme;
    await page.goto(base);
    await page.getByTestId("production-kind-teleprompter").waitFor();
    assert.equal(
      await page
        .getByTestId("production-kinds-grid")
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length),
      width >= 1280 ? 6 : width >= 1024 ? 3 : 2,
    );
    assert.equal(
      await page.getByTestId("production-kind-expert").getAttribute("data-locked"),
      "true",
    );
    await checkWidth();
    await shoot("production");
    await page.getByTestId("production-kind-teleprompter").click();
    const text = ru
      ? "Почему твои ролики закрывают через секунду?\nТы начинаешь с приветствия.\nА попробуй сразу показать результат.\nВместо «Привет, я фотограф» покажи два кадра.\nОдин снят у окна, второй под лампой.\nИ спроси, какой кадр выбрал бы зритель."
      : "Do viewers skip your first sentence?\nStart with the result.\nThen show how you got there.";
    const field = page.getByRole("textbox");
    await field.fill(text);
    await field.press("Control+Home");
    await field.blur();
    await checkWidth();
    await shoot("editor");
    await page.getByTestId("open-teleprompter").click();
    await page.getByTestId("speech-current").waitFor();
    assert.equal(await page.getByTestId("speech-current").innerText(), text.split("\n")[0]);
    assert.equal(cameraRequested, 0);
    await checkWidth();
    await shoot("reader");
    await button(ru ? "Начать чтение" : "Start reading").click();
    await button(ru ? "Пауза" : "Pause").click();
    await button(ru ? "Дальше" : "Next").click();
    assert.equal(await page.getByTestId("speech-current").innerText(), text.split("\n")[1]);
    await button(ru ? "Зеркало" : "Mirror").click();
    assert.equal(
      await page.getByTestId("speech-text").evaluate((el) => getComputedStyle(el).scale),
      "-1 1",
    );
    await page.getByRole("slider").last().press("End");
    await checkWidth();
    await button(ru ? "Показать себя" : "Show camera preview").click();
    await page
      .getByText(
        ru
          ? "Камера недоступна. Продолжай читать без неё."
          : "Camera unavailable. You can still read the script.",
      )
      .waitFor();
    assert.equal(cameraRequested, 1);
    await button(ru ? "Закрыть" : "Close").click();
    assert.equal(await field.inputValue(), text);
    await page.getByTestId("production-flow-back").click();
    await page.getByTestId("production-kind-teleprompter").click();
    assert.equal(await field.inputValue(), "");
    await page.goto(base + "&script=fixture");
    await page.getByTestId("open-teleprompter").click();
    await page.getByTestId("speech-current").waitFor();
    assert.equal(await page.getByTestId("speech-current").innerText(), "Кружка опять треснула?");
    assert.equal(cameraRequested, 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log(
      "OK",
      width,
      lang,
      theme,
      "Production, script, controls, explicit camera and denial, navigation, no external calls.",
    );
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
